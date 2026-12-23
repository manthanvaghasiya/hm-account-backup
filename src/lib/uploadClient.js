'use client';

import { compressDocumentImage } from '@/lib/imageCompress';

const RETRY_DELAYS_MS = [600, 1500];

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new DOMException('Upload cancelled', 'AbortError');
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function xhrRequest({ method, url, body, headers = {}, onProgress, signal }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {}
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    if (xhr.upload && typeof onProgress === 'function') {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
    }

    xhr.onload = () => {
      cleanup();
      resolve({ status: xhr.status, responseText: xhr.responseText || '' });
    };

    xhr.onerror = () => {
      cleanup();
      const err = new Error('Network or CORS error during upload');
      err.isNetworkOrCors = true;
      err.status = xhr.status || 0;
      reject(err);
    };

    xhr.onabort = () => {
      cleanup();
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };

    xhr.send(body);
  });
}

function isAbortError(err) {
  return err?.name === 'AbortError';
}

function buildSanitizedFileName(originalName, extension) {
  const base = String(originalName || 'document')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w.-]+/g, '-')
    .slice(0, 64) || 'document';
  return extension ? `${base}.${extension}` : base;
}

/**
 * Uploads a document file using:
 *  1) Client-side compression (Fast 1280px WebP or HD 1600px)
 *  2) Direct-to-R2 presigned PUT (eliminates Render double-hop, real-time % progress)
 *  3) Automatic one-time fallback to multipart POST /api/uploads on CORS / status-0 block
 *  4) Automatic 1-2 retries with short backoff (600ms, 1500ms) for transient 4G drops
 *  5) Full AbortSignal cancellation support
 */
export async function uploadDocumentToCloud({
  file,
  docType = 'Document',
  vehicleId = '',
  preset = 'fast',
  stage = 'GENERAL',
  onProgress,
  onPhase,
  signal,
}) {
  // Step 1: Compress image client-side (PDFs pass straight through)
  onPhase?.('compress');
  const compressed = await compressDocumentImage(file, { preset });
  if (signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError');

  const uploadFileName = buildSanitizedFileName(file?.name, compressed.extension);
  const uploadBlob = compressed.blob;
  const contentType = compressed.contentType || 'application/octet-stream';
  const sizeBytes = uploadBlob.size;

  const isDev = process.env.NODE_ENV !== 'production';

  // Step 2: Request presigned PUT URL
  let presignData = null;
  let presignMs = 0;
  let shouldFallback = false;

  onPhase?.('presign');
  const presignStart = performance.now();
  try {
    const res = await fetch('/api/uploads/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docType,
        contentType,
        sizeBytes,
        vehicleId: vehicleId || '',
        fileName: uploadFileName,
      }),
      signal,
    });
    presignMs = Math.max(0, Math.round(performance.now() - presignStart));
    if (res.ok) {
      presignData = await res.json();
    } else if (res.status >= 400 && res.status < 500) {
      const errJson = await res.json().catch(() => ({}));
      const err = new Error(errJson?.error || `Upload rejected (${res.status})`);
      err.status = res.status;
      throw err;
    } else {
      shouldFallback = true;
    }
  } catch (err) {
    if (isAbortError(err) || (err?.status >= 400 && err?.status < 500)) throw err;
    presignMs = Math.max(0, Math.round(performance.now() - presignStart));
    shouldFallback = true;
  }

  // Step 3: Direct PUT to Cloudflare R2 (with transient retry, CORS fallback)
  let uploadMs = 0;
  let uploadMode = 'presigned';

  if (!shouldFallback && presignData?.uploadUrl && presignData?.key) {
    onPhase?.('upload');
    const uploadStart = performance.now();
    try {
      const putRes = await xhrRequest({
        method: 'PUT',
        url: presignData.uploadUrl,
        body: uploadBlob,
        headers: { 'Content-Type': contentType },
        onProgress,
        signal,
      });
      uploadMs = Math.max(0, Math.round(performance.now() - uploadStart));

      if (putRes.status >= 200 && putRes.status < 300) {
        onProgress?.(100);
        const stats = {
          originalBytes: compressed.originalBytes,
          compressedBytes: sizeBytes,
          compressMs: compressed.compressMs,
          presignMs,
          uploadMs,
          mode: uploadMode,
          width: compressed.width,
          height: compressed.height,
        };
        if (isDev) {
          console.debug('[upload] benchmark', stats);
        }
        return {
          document: {
            docType,
            fileKey: presignData.key,
            fileName: uploadFileName,
            mimeType: contentType,
            size: sizeBytes,
            uploadedAt: new Date().toISOString(),
            viewUrl: `/api/uploads/file?key=${encodeURIComponent(presignData.key)}`,
            stage,
          },
          stats,
        };
      }

      if (putRes.status >= 400 && putRes.status < 500) {
        throw new Error(`Storage rejected upload (${putRes.status})`);
      }
      shouldFallback = true;
    } catch (err) {
      if (isAbortError(err)) throw err;
      uploadMs = Math.max(0, Math.round(performance.now() - uploadStart));
      if (err?.isNetworkOrCors || err?.status === 0) {
        if (isDev) {
          console.info(
            '[upload] Direct R2 PUT was blocked (likely CORS not configured in Cloudflare R2 dashboard). Falling back to /api/uploads.'
          );
        }
        shouldFallback = true;
      } else if (err?.status >= 400 && err?.status < 500) {
        throw err;
      } else {
        shouldFallback = true;
      }
    }
  }

  // Step 4: Automatic fallback to multipart POST /api/uploads (with up to 2 retries on transient errors)
  uploadMode = 'fallback';
  onPhase?.('fallback');
  onProgress?.(0);

  let lastErr = null;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) {
      await delay(RETRY_DELAYS_MS[attempt - 1], signal);
      onProgress?.(0);
    }

    const fbStart = performance.now();
    try {
      const formData = new FormData();
      const wrapped =
        uploadBlob instanceof File
          ? uploadBlob
          : new File([uploadBlob], uploadFileName, { type: contentType, lastModified: Date.now() });
      formData.append('file', wrapped);
      formData.append('docType', docType);
      if (vehicleId) formData.append('vehicleId', vehicleId);

      const fbRes = await xhrRequest({
        method: 'POST',
        url: '/api/uploads',
        body: formData,
        onProgress,
        signal,
      });
      uploadMs = Math.max(0, Math.round(performance.now() - fbStart));

      let parsed = {};
      try {
        parsed = JSON.parse(fbRes.responseText || '{}');
      } catch {}

      if (fbRes.status >= 200 && fbRes.status < 300 && parsed?.success && parsed?.document) {
        onProgress?.(100);
        const stats = {
          originalBytes: compressed.originalBytes,
          compressedBytes: sizeBytes,
          compressMs: compressed.compressMs,
          presignMs,
          uploadMs,
          mode: uploadMode,
          width: compressed.width,
          height: compressed.height,
        };
        if (isDev) {
          console.debug('[upload] benchmark', stats);
        }
        return {
          document: {
            ...parsed.document,
            stage,
          },
          stats,
        };
      }

      if (fbRes.status >= 400 && fbRes.status < 500) {
        throw Object.assign(new Error(parsed?.error || `Upload failed (${fbRes.status})`), {
          noRetry: true,
        });
      }

      lastErr = new Error(parsed?.error || `Upload failed (${fbRes.status})`);
    } catch (err) {
      if (isAbortError(err) || err?.noRetry) throw err;
      lastErr = err;
    }
  }

  throw lastErr || new Error('Upload failed. Please check your connection.');
}
