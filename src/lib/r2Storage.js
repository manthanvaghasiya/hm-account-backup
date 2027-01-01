import crypto from 'crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

// Zero-bill hard safety cap below Cloudflare R2's 10 GB permanent Free Tier.
// Blocks ALL new uploads automatically at 8.5 GB (1.5 GB safety cushion) so no R2 storage bill is ever generated.
const R2_LIMIT_GB_RAW = Number(process.env.R2_MAX_STORAGE_GB || 8.5);
export const R2_SAFE_STORAGE_LIMIT_BYTES =
  Number.isFinite(R2_LIMIT_GB_RAW) && R2_LIMIT_GB_RAW > 0
    ? Math.floor(R2_LIMIT_GB_RAW * 1024 * 1024 * 1024)
    : Math.floor(8.5 * 1024 * 1024 * 1024);

const USAGE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 min cache (keeps R2 LIST ops well under free quota)
let usageCache = { bucket: '', bytes: 0, checkedAt: 0 };

/**
 * Measures total bucket bytes across all objects (cached 10 min) and enforces the zero-bill safety cap.
 * Increments the cached counter locally on each accepted upload to prevent burst overruns.
 */
export async function assertR2UnderFreeTierLimit(incomingBytes = 0, { forceRefresh = false } = {}) {
  const client = getR2Client();
  const bucket = getDocsBucketName();
  const safeIncoming = Math.max(0, Number(incomingBytes) || 0);
  const now = Date.now();
  const cacheFresh =
    !forceRefresh &&
    usageCache.bucket === bucket &&
    usageCache.checkedAt > 0 &&
    now - usageCache.checkedAt < USAGE_CACHE_TTL_MS;

  let totalBytes = usageCache.bytes;
  if (!cacheFresh) {
    let sum = 0;
    let continuationToken;
    for (let page = 0; page < 25; page++) {
      const res = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          MaxKeys: 1000,
          ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
        }),
        { abortSignal: AbortSignal.timeout(R2_OP_TIMEOUT_MS) }
      );
      for (const obj of res?.Contents || []) {
        sum += Number(obj?.Size || 0);
      }
      if (!res?.IsTruncated || !res?.NextContinuationToken) break;
      continuationToken = res.NextContinuationToken;
    }
    totalBytes = sum;
    usageCache = { bucket, bytes: totalBytes, checkedAt: now };
  }

  if (totalBytes + safeIncoming > R2_SAFE_STORAGE_LIMIT_BYTES) {
    const usedGB = (totalBytes / (1024 * 1024 * 1024)).toFixed(2);
    const limitGB = (R2_SAFE_STORAGE_LIMIT_BYTES / (1024 * 1024 * 1024)).toFixed(2);
    const err = new Error(
      `R2 Zero-Bill Stop: Storage (${usedGB} GB) reached the ${limitGB} GB safety cap below Cloudflare's 10 GB free tier. Upload blocked so no bill is generated.`
    );
    err.code = 'R2_FREE_TIER_LIMIT';
    err.status = 507;
    throw err;
  }

  usageCache.bytes = totalBytes + safeIncoming;
  return { totalBytes: usageCache.bytes, limitBytes: R2_SAFE_STORAGE_LIMIT_BYTES };
}

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
  'application/pdf',
]);

const rawEndpoint =
  process.env.R2_S3_ENDPOINT ||
  process.env.R2_ENDPOINT ||
  (process.env.R2_ACCOUNT_ID
    ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    : '');
const endpoint = rawEndpoint.replace(/\/+$/, '');

const accessKeyId =
  process.env.AWS_ACCESS_KEY_ID ||
  process.env.R2_ACCESS_KEY_ID ||
  '';

const secretAccessKey =
  process.env.AWS_SECRET_ACCESS_KEY ||
  process.env.R2_SECRET_ACCESS_KEY ||
  '';

const R2_OP_TIMEOUT_MS = 15_000;

let cachedClient = null;

/**
 * Returns a singleton S3-compatible client configured for Cloudflare R2.
 */
export function getR2Client() {
  if (!accessKeyId || !secretAccessKey || !endpoint) {
    throw new Error('Cloudflare R2 storage credentials are not properly configured.');
  }
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint,
      maxAttempts: 2,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }
  return cachedClient;
}

/**
 * Generates a short-lived presigned PUT URL for direct browser-to-R2 document uploads.
 * Strictly enforces `vehicles/` key prefix, MIME allowlist, and 10 MB max size.
 */
export async function getPresignedUploadUrl({
  key,
  contentType,
  contentLength,
  expiresInSeconds = 180,
}) {
  if (!isSafeDocumentKey(key)) {
    throw new Error('Invalid document storage key.');
  }
  const normalizedMime = String(contentType || '').toLowerCase() === 'image/jpg'
    ? 'image/jpeg'
    : String(contentType || '').toLowerCase().trim();
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    throw new Error('Unsupported file type. Upload WebP, JPEG, PNG, or PDF.');
  }
  const size = Number(contentLength || 0);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
    throw new Error('File size must be between 1 byte and 10 MB.');
  }
  // Enforce zero-bill free-tier storage cap before issuing a direct upload URL
  await assertR2UnderFreeTierLimit(size);
  const ttl = Math.min(300, Math.max(60, Number(expiresInSeconds) || 180));
  const client = getR2Client();
  const bucket = getDocsBucketName();

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: normalizedMime,
    ContentLength: Math.round(size),
    CacheControl: 'private, max-age=31536000',
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: ttl });
  return {
    uploadUrl,
    key,
    contentType: normalizedMime,
    expiresIn: ttl,
  };
}

/**
 * Generates a short-lived presigned GET URL for fast private document viewing.
 */
export async function getPresignedDownloadUrl({
  key,
  expiresInSeconds = 300,
  contentDisposition = '',
  contentType = '',
}) {
  if (!isSafeDocumentKey(key)) {
    throw new Error('Invalid document storage key.');
  }
  const ttl = Math.min(600, Math.max(60, Number(expiresInSeconds) || 300));
  const client = getR2Client();
  const bucket = getDocsBucketName();

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ...(contentDisposition ? { ResponseContentDisposition: contentDisposition } : {}),
    ...(contentType ? { ResponseContentType: contentType } : {}),
  });

  return getSignedUrl(client, command, { expiresIn: ttl });
}

/**
 * Returns the bucket used for vehicle KYC documents and signed PDF agreements.
 */
export function getDocsBucketName() {
  return (
    process.env.R2_DOCS_BUCKET_NAME ||
    process.env.R2_BUCKET_NAME ||
    'hariram-motor-backups'
  );
}

/**
 * Guards against path traversal or reading non-document objects (like DB backups).
 * Strictly enforces the `vehicles/` object key prefix.
 */
export function isSafeDocumentKey(key) {
  if (typeof key !== 'string' || !key.trim()) return false;
  if (
    key.includes('..') ||
    key.includes('\\') ||
    key.includes('%') ||
    key.includes('\0') ||
    key.startsWith('/') ||
    key.includes('//')
  ) {
    return false;
  }
  return /^vehicles\/[a-zA-Z0-9/_.-]+$/.test(key);
}

function sanitizeSegment(value, fallback = 'file') {
  const cleaned = (value || fallback)
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

/**
 * Builds a deterministic, collision-free R2 object key for vehicle KYC/RC uploads.
 */
export function buildVehicleDocKey({ vehicleId, docType, originalName, mimeType }) {
  const scope = vehicleId ? `vehicles/${sanitizeSegment(vehicleId)}` : 'vehicles/pending';
  const safeDoc = sanitizeSegment(docType, 'document');
  // Derive extension strictly from validated MIME allowlist (never trust raw filename extension)
  const normalizedMime = String(mimeType || '').toLowerCase().trim();
  const ext = MIME_TO_EXT[normalizedMime] || 'bin';
  const rand = crypto.randomBytes(4).toString('hex');
  return `${scope}/docs/${safeDoc}-${Date.now()}-${rand}.${ext}`;
}

/**
 * Builds an R2 object key for generated unsigned or Aadhaar-signed agreement PDFs.
 */
export function buildAgreementPdfKey({ vehicleId, agreementId, signed = false }) {
  const safeVehicle = sanitizeSegment(vehicleId, 'unknown');
  const safeAgreement = sanitizeSegment(agreementId, 'agreement');
  const suffix = signed ? 'signed' : 'unsigned';
  return `vehicles/${safeVehicle}/agreements/${safeAgreement}-${suffix}.pdf`;
}

/**
 * Uploads a Buffer or Uint8Array to Cloudflare R2.
 */
export async function uploadFileToR2({
  buffer,
  key,
  contentType = 'application/octet-stream',
  metadata = {},
}) {
  if (!isSafeDocumentKey(key)) {
    throw new Error('Invalid document storage key.');
  }
  // Enforce zero-bill free-tier storage cap before writing to R2
  const incomingBytes = buffer?.byteLength ?? buffer?.length ?? 0;
  await assertR2UnderFreeTierLimit(incomingBytes);
  const client = getR2Client();
  const bucket = getDocsBucketName();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'private, max-age=31536000',
      Metadata: metadata,
    }),
    { abortSignal: AbortSignal.timeout(R2_OP_TIMEOUT_MS) }
  );

  return {
    bucket,
    key,
    contentType,
  };
}

/**
 * Fetches an object from Cloudflare R2 and returns both its web stream and metadata.
 */
export async function getFileStreamFromR2(key) {
  if (!isSafeDocumentKey(key)) {
    throw new Error('Invalid document storage key.');
  }
  const client = getR2Client();
  const bucket = getDocsBucketName();

  const response = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
    { abortSignal: AbortSignal.timeout(R2_OP_TIMEOUT_MS) }
  );

  return {
    stream: response.Body.transformToWebStream(),
    contentType: response.ContentType || 'application/octet-stream',
    contentLength: response.ContentLength,
    etag: response.ETag || '',
  };
}

/**
 * Fetches an object from Cloudflare R2 as a Node Buffer (used for PDF signing / attachments).
 */
export async function getFileBufferFromR2(key) {
  if (!isSafeDocumentKey(key)) {
    throw new Error('Invalid document storage key.');
  }
  const client = getR2Client();
  const bucket = getDocsBucketName();

  const response = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
    { abortSignal: AbortSignal.timeout(R2_OP_TIMEOUT_MS) }
  );

  const bytes = await response.Body.transformToByteArray();
  return {
    buffer: Buffer.from(bytes),
    contentType: response.ContentType || 'application/octet-stream',
  };
}

/**
 * Deletes a document object from Cloudflare R2.
 */
export async function deleteFileFromR2(key) {
  if (!isSafeDocumentKey(key)) {
    throw new Error('Invalid document storage key.');
  }
  const client = getR2Client();
  const bucket = getDocsBucketName();

  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
    { abortSignal: AbortSignal.timeout(R2_OP_TIMEOUT_MS) }
  );
  usageCache.checkedAt = 0; // Refresh free-tier storage cache on next upload
  return { deleted: true, key };
}

/**
 * Deletes unreferenced abandoned uploads under `vehicles/pending/` older than `maxAgeHours`.
 * Never touches any key outside `vehicles/pending/` or any key present in `referencedKeys`.
 */
export async function cleanupOrphanPendingUploads({
  maxAgeHours = 24,
  referencedKeys = new Set(),
  dryRun = false,
} = {}) {
  const client = getR2Client();
  const bucket = getDocsBucketName();
  const cutoffMs = Date.now() - maxAgeHours * 60 * 60 * 1000;

  let scanned = 0;
  let skippedReferenced = 0;
  let skippedRecent = 0;
  let deleted = 0;
  let failed = 0;
  let continuationToken;

  for (let page = 0; page < 5; page++) {
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: 'vehicles/pending/',
        ContinuationToken: continuationToken,
      }),
      { abortSignal: AbortSignal.timeout(R2_OP_TIMEOUT_MS) }
    );
    const contents = Array.isArray(res?.Contents) ? res.Contents : [];
    for (const obj of contents) {
      const key = obj?.Key;
      if (!key || !key.startsWith('vehicles/pending/') || !isSafeDocumentKey(key)) continue;
      scanned += 1;
      if (referencedKeys.has(key)) {
        skippedReferenced += 1;
        continue;
      }
      const modifiedMs = obj?.LastModified ? new Date(obj.LastModified).getTime() : Date.now();
      if (modifiedMs >= cutoffMs) {
        skippedRecent += 1;
        continue;
      }
      if (dryRun) {
        deleted += 1;
        continue;
      }
      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
        deleted += 1;
      } catch {
        failed += 1;
      }
    }
    if (!res?.IsTruncated || !res?.NextContinuationToken) break;
    continuationToken = res.NextContinuationToken;
  }

  return { scanned, deleted, skippedReferenced, skippedRecent, failed, dryRun };
}
