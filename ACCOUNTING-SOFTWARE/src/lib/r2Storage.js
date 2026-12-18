import crypto from 'crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';

const endpoint =
  process.env.R2_S3_ENDPOINT ||
  process.env.R2_ENDPOINT ||
  (process.env.R2_ACCOUNT_ID
    ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    : 'https://e8b26c99596c31f389173a28c7f375e9.r2.cloudflarestorage.com');

const accessKeyId =
  process.env.AWS_ACCESS_KEY_ID ||
  process.env.R2_ACCESS_KEY_ID ||
  '74ff9e7ca585bb7390919b1b291469fd';

const secretAccessKey =
  process.env.AWS_SECRET_ACCESS_KEY ||
  process.env.R2_SECRET_ACCESS_KEY ||
  '98ef37b77434a3a2eec0d41d588f4d995d3b486cced89cb4a59bea472d4baa90';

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
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }
  return cachedClient;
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
  const extMatch = (originalName || '').toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const ext = extMatch ? extMatch[1] : (MIME_TO_EXT[(mimeType || '').toLowerCase()] || 'bin');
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
    })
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
    })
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
    })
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
    })
  );
  return { deleted: true, key };
}
