/**
 * Fast, non-blocking client-side document image compression helper.
 * - Passes PDFs through untouched.
 * - Skips already-small WebP/JPEG images (<= 250 KB within max dimension).
 * - Uses createImageBitmap (with objectURL Image fallback — never FileReader.readAsDataURL).
 * - Always closes bitmaps & revokes object URLs to avoid mobile RAM spikes.
 * - Fills #FFFFFF background before JPEG fallback so transparent PNGs never turn black.
 */

export const COMPRESSION_PRESETS = {
  fast: {
    id: 'fast',
    label: 'Fast',
    maxDim: 1280,
    webpQuality: 0.72,
    jpegQuality: 0.75,
    skipThresholdBytes: 250 * 1024,
  },
  hd: {
    id: 'hd',
    label: 'HD',
    maxDim: 1600,
    webpQuality: 0.82,
    jpegQuality: 0.84,
    skipThresholdBytes: 350 * 1024,
  },
};

const SKIP_REENCODE_MIMES = new Set(['image/webp', 'image/jpeg', 'image/jpg']);

export function formatFileSize(bytes) {
  const num = Number(bytes || 0);
  if (!num || num < 0) return '0 B';
  if (num < 1024) return `${Math.round(num)} B`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function getExtFromMime(mime) {
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/png') return 'png';
  return 'jpg';
}

function canvasToBlob(canvas, mime, quality) {
  if (typeof canvas.convertToBlob === 'function') {
    return canvas.convertToBlob({ type: mime, quality }).catch(() => null);
  }
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

function createWorkingCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const off = new OffscreenCanvas(width, height);
      const ctx = off.getContext('2d');
      if (ctx) return { canvas: off, ctx };
    } catch {
      // Fallback to HTMLCanvasElement below
    }
  }
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  const ctx = el.getContext('2d');
  return { canvas: el, ctx };
}

async function decodeImageSource(file) {
  // Primary path: createImageBitmap with EXIF orientation support (off-main-thread decode)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {}
        },
      };
    } catch {
      // Retry without options for older browsers
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => {
            try {
              bitmap.close();
            } catch {}
          },
        };
      } catch {
        // Fall through to Image() + objectURL fallback
      }
    }
  }

  // Fallback path (older iOS Safari): objectURL + Image (avoids FileReader.readAsDataURL RAM spike)
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {}
      },
    };
  } catch (err) {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {}
    throw err;
  }
}

/**
 * Compresses a document image (or passes PDFs/small images straight through).
 * Returns: { blob, contentType, extension, width, height, originalBytes, compressedBytes, compressMs, skipped }
 */
export async function compressDocumentImage(file, { preset = 'fast' } = {}) {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cfg = COMPRESSION_PRESETS[preset] || COMPRESSION_PRESETS.fast;
  const originalBytes = Number(file?.size || 0);
  const rawMime = String(file?.type || '').toLowerCase();
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

  const done = (result) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      ...result,
      originalBytes,
      compressMs: Math.max(0, Math.round(now - startedAt)),
    };
  };

  // 1. Pass PDFs straight through untouched
  const isPdf = normalizedMime === 'application/pdf' || /\.pdf$/i.test(file?.name || '');
  if (isPdf) {
    return done({
      blob: file,
      contentType: 'application/pdf',
      extension: 'pdf',
      width: 0,
      height: 0,
      compressedBytes: originalBytes,
      skipped: true,
    });
  }

  // Only compress images in browser context
  if (typeof window === 'undefined' || !normalizedMime.startsWith('image/')) {
    return done({
      blob: file,
      contentType: normalizedMime || 'application/octet-stream',
      extension: getExtFromMime(normalizedMime),
      width: 0,
      height: 0,
      compressedBytes: originalBytes,
      skipped: true,
    });
  }

  let decoded = null;
  try {
    decoded = await decodeImageSource(file);
    const { source, width: origW, height: origH } = decoded;
    if (!origW || !origH) {
      return done({
        blob: file,
        contentType: normalizedMime,
        extension: getExtFromMime(normalizedMime),
        width: 0,
        height: 0,
        compressedBytes: originalBytes,
        skipped: true,
      });
    }

    const maxEdge = Math.max(origW, origH);

    // 2. Skip re-encoding already-small WebP/JPEG within max dimension
    if (
      originalBytes <= cfg.skipThresholdBytes &&
      SKIP_REENCODE_MIMES.has(normalizedMime) &&
      maxEdge <= cfg.maxDim
    ) {
      return done({
        blob: file,
        contentType: normalizedMime,
        extension: getExtFromMime(normalizedMime),
        width: origW,
        height: origH,
        compressedBytes: originalBytes,
        skipped: true,
      });
    }

    const scale = Math.min(1, cfg.maxDim / maxEdge);
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const { canvas, ctx } = createWorkingCanvas(targetW, targetH);
    if (!ctx) {
      return done({
        blob: file,
        contentType: normalizedMime,
        extension: getExtFromMime(normalizedMime),
        width: origW,
        height: origH,
        compressedBytes: originalBytes,
        skipped: true,
      });
    }

    // White-paper safety: never flatten PNG transparency to black
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(source, 0, 0, targetW, targetH);

    // Encode WebP first; fallback to JPEG if browser lacks WebP canvas encoding
    let outBlob = await canvasToBlob(canvas, 'image/webp', cfg.webpQuality);
    let outMime = 'image/webp';
    if (!outBlob || outBlob.type !== 'image/webp') {
      outBlob = await canvasToBlob(canvas, 'image/jpeg', cfg.jpegQuality);
      outMime = 'image/jpeg';
    }

    // Release bitmap immediately before returning
    decoded.cleanup();
    decoded = null;

    if (!outBlob || (SKIP_REENCODE_MIMES.has(normalizedMime) && outBlob.size >= originalBytes)) {
      return done({
        blob: file,
        contentType: normalizedMime,
        extension: getExtFromMime(normalizedMime),
        width: origW,
        height: origH,
        compressedBytes: originalBytes,
        skipped: true,
      });
    }

    return done({
      blob: outBlob,
      contentType: outMime,
      extension: getExtFromMime(outMime),
      width: targetW,
      height: targetH,
      compressedBytes: outBlob.size,
      skipped: false,
    });
  } catch {
    return done({
      blob: file,
      contentType: normalizedMime,
      extension: getExtFromMime(normalizedMime),
      width: 0,
      height: 0,
      compressedBytes: originalBytes,
      skipped: true,
    });
  } finally {
    if (decoded) decoded.cleanup();
  }
}
