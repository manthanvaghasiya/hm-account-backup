#!/usr/bin/env node
/**
 * Cloudflare R2 Documents Manifest & Optional Cross-Bucket Mirror Tool.
 * Closes the R2 binary backup gap because `pg_dump` ONLY covers PostgreSQL tables,
 * NOT uploaded KYC photos, RC books, or signed agreement PDFs inside `vehicles/`.
 *
 * Usage (read-only manifest by default; NEVER prints credentials):
 *   node backup-job/r2-manifest.mjs
 *   node backup-job/r2-manifest.mjs --out ./r2-manifest.json
 *   node backup-job/r2-manifest.mjs --upload-manifest
 *   node backup-job/r2-manifest.mjs --mirror                  # dry-run only
 *   node backup-job/r2-manifest.mjs --mirror --confirm-mirror # copies missing/changed objects to R2_MIRROR_BUCKET_NAME
 */
import fs from 'node:fs';
import {
  S3Client,
  ListObjectsV2Command,
  CopyObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outFile = outIdx !== -1 ? args[outIdx + 1] : null;
const uploadManifest = args.includes('--upload-manifest');
const doMirror = args.includes('--mirror');
const confirmMirror = args.includes('--confirm-mirror');

const endpoint =
  process.env.R2_S3_ENDPOINT ||
  process.env.R2_ENDPOINT ||
  (process.env.R2_ACCOUNT_ID
    ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    : '');
const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || '';
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY || '';
const sourceBucket =
  process.env.R2_DOCS_BUCKET_NAME || process.env.R2_BUCKET_NAME || 'hariram-motor-backups';
const mirrorBucket = process.env.R2_MIRROR_BUCKET_NAME || '';

if (!endpoint || !accessKeyId || !secretAccessKey) {
  console.error('ERROR: R2 endpoint and access credentials are required in environment variables.');
  process.exit(1);
}

const client = new S3Client({
  region: 'auto',
  endpoint,
  maxAttempts: 2,
  credentials: { accessKeyId, secretAccessKey },
});

async function listAllVehicleObjects(bucket) {
  const objects = [];
  let continuationToken;
  do {
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: 'vehicles/',
        MaxKeys: 1000,
        ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
      }),
      { abortSignal: AbortSignal.timeout(20_000) }
    );
    for (const obj of res.Contents || []) {
      if (!obj.Key) continue;
      objects.push({
        key: obj.Key,
        size: Number(obj.Size || 0),
        eTag: obj.ETag ? String(obj.ETag).replace(/"/g, '') : null,
        lastModified: obj.LastModified ? new Date(obj.LastModified).toISOString() : null,
      });
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);
  return objects;
}

async function run() {
  const objects = await listAllVehicleObjects(sourceBucket);
  const totalBytes = objects.reduce((acc, o) => acc + o.size, 0);
  const manifest = {
    generatedAt: new Date().toISOString(),
    bucket: sourceBucket,
    prefix: 'vehicles/',
    totalObjects: objects.length,
    totalBytes,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    objects,
  };

  console.log(
    JSON.stringify({
      event: 'R2_MANIFEST_SUMMARY',
      bucket: sourceBucket,
      totalObjects: manifest.totalObjects,
      totalMB: manifest.totalMB,
      generatedAt: manifest.generatedAt,
    })
  );

  if (outFile) {
    fs.writeFileSync(outFile, JSON.stringify(manifest, null, 2), 'utf8');
    console.log(`Manifest written to ${outFile}`);
  }

  if (uploadManifest) {
    const day = manifest.generatedAt.slice(0, 10);
    const key = `manifests/r2-manifest-${day}.json`;
    await client.send(
      new PutObjectCommand({
        Bucket: sourceBucket,
        Key: key,
        Body: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
        ContentType: 'application/json',
        CacheControl: 'private, no-store',
      }),
      { abortSignal: AbortSignal.timeout(20_000) }
    );
    console.log(`Manifest uploaded to ${sourceBucket}/${key}`);
  }

  if (doMirror) {
    if (!mirrorBucket) {
      console.error('ERROR: Set R2_MIRROR_BUCKET_NAME to use --mirror.');
      process.exit(1);
    }
    if (mirrorBucket === sourceBucket) {
      console.error('ERROR: R2_MIRROR_BUCKET_NAME must differ from source bucket.');
      process.exit(1);
    }

    let copied = 0;
    let skipped = 0;
    let wouldCopy = 0;

    for (const obj of objects) {
      let needsCopy = true;
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: mirrorBucket, Key: obj.key }),
          { abortSignal: AbortSignal.timeout(10_000) }
        );
        const destTag = head?.ETag ? String(head.ETag).replace(/"/g, '') : null;
        if (destTag && obj.eTag && destTag === obj.eTag) {
          needsCopy = false;
        }
      } catch (err) {
        if (err?.$metadata?.httpStatusCode !== 404 && err?.name !== 'NotFound') {
          throw err;
        }
      }

      if (!needsCopy) {
        skipped += 1;
        continue;
      }

      if (!confirmMirror) {
        wouldCopy += 1;
        continue;
      }

      await client.send(
        new CopyObjectCommand({
          Bucket: mirrorBucket,
          Key: obj.key,
          CopySource: `${sourceBucket}/${encodeURIComponent(obj.key).replace(/%2F/g, '/')}`,
        }),
        { abortSignal: AbortSignal.timeout(30_000) }
      );
      copied += 1;
    }

    console.log(
      JSON.stringify({
        event: 'R2_MIRROR_SUMMARY',
        dryRun: !confirmMirror,
        sourceBucket,
        mirrorBucket,
        copied,
        wouldCopy,
        skipped,
      })
    );
  }
}

run().catch((err) => {
  console.error('R2 manifest/mirror failed:', err?.message || 'Unknown error');
  process.exit(1);
});
