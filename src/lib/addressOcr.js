'use client';

// Fast on-device Tesseract.js v5.1.1 OCR helper specifically for capturing
// customer postal address from Aadhaar Back / Aadhaar Front / RC Back photos.
// Runs 100% locally in the browser — NO photo or ID number is sent to any server.

import { parseAddressFromOcrText } from '@/lib/addressParser';

const TESSERACT_CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const OCR_MAX_SIDE = 1150;
const OCR_TIMEOUT_MS = 35_000;

function loadTesseract() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') return reject(new Error('Browser only'));
    if (window.Tesseract) return resolve(window.Tesseract);
    const existing = document.querySelector(`script[src="${TESSERACT_CDN_URL}"]`);
    if (existing) {
      if (existing.dataset.loadFailed === '1') {
        existing.remove();
      } else {
        const onLoad = () =>
          window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR engine failed to load'));
        const onErr = () => {
          existing.dataset.loadFailed = '1';
          existing.remove();
          reject(new Error('Could not download OCR engine'));
        };
        existing.addEventListener('load', onLoad, { once: true });
        existing.addEventListener('error', onErr, { once: true });
        return;
      }
    }
    const el = document.createElement('script');
    el.src = TESSERACT_CDN_URL;
    el.async = true;
    el.crossOrigin = 'anonymous';
    el.onload = () =>
      window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR library missing'));
    el.onerror = () => {
      el.dataset.loadFailed = '1';
      el.remove();
      reject(new Error('Internet connection is required the first time to load the address scanner.'));
    };
    document.head.appendChild(el);
  });
}

function sourceToObjectUrl(source) {
  if (typeof source === 'string') return { url: source, revoke: false };
  return { url: URL.createObjectURL(source), revoke: true };
}

function makeEnhancedGrayscaleDataUrl(srcUrl, deg = 0) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:/i.test(srcUrl)) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w0 = img.naturalWidth || img.width;
        const h0 = img.naturalHeight || img.height;
        const scale = Math.min(1, OCR_MAX_SIDE / Math.max(w0, h0));
        const dw = Math.max(2, Math.round(w0 * scale));
        const dh = Math.max(2, Math.round(h0 * scale));
        const swap = Math.abs(deg) === 90 || Math.abs(deg) === 270;
        const c = document.createElement('canvas');
        c.width = swap ? dh : dw;
        c.height = swap ? dw : dh;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.save();
        ctx.translate(c.width / 2, c.height / 2);
        if (deg) ctx.rotate((deg * Math.PI) / 180);
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();

        try {
          const imgData = ctx.getImageData(0, 0, c.width, c.height);
          const d = imgData.data;
          let minG = 255;
          let maxG = 0;
          for (let i = 0; i < d.length; i += 4) {
            const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i] = g;
            if (g < minG) minG = g;
            if (g > maxG) maxG = g;
          }
          const span = Math.max(1, maxG - minG);
          for (let i = 0; i < d.length; i += 4) {
            const g = Math.max(0, Math.min(255, Math.round(((d[i] - minG) * 255) / span)));
            const boosted = g < 115 ? Math.max(0, g - 18) : Math.min(255, g + 16);
            d[i] = boosted;
            d[i + 1] = boosted;
            d[i + 2] = boosted;
          }
          ctx.putImageData(imgData, 0, 0);
        } catch {}

        resolve(c.toDataURL('image/jpeg', 0.86));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Could not process document image.'));
      }
    };
    img.onerror = () => reject(new Error('Could not read document image for address scan.'));
    img.src = srcUrl;
  });
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out — please try a clearer photo.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Extracts postal address from a local File/Blob or same-origin image URL.
 * Automatically tries 0° first, then 90°/270° if confidence is weak (sideways photos).
 */
export async function extractAddressFromDocument(source) {
  const { url, revoke } = sourceToObjectUrl(source);
  const deadline = Date.now() + OCR_TIMEOUT_MS;
  const remainingMs = () => Math.max(1, deadline - Date.now());
  let worker = null;
  try {
    const T = await withTimeout(loadTesseract(), remainingMs(), 'Address scanner load');
    worker = await withTimeout(
      T.createWorker('eng', 1, { cacheMethod: 'write' }),
      remainingMs(),
      'Address scanner init'
    );
    await withTimeout(worker.setParameters({ tessedit_pageseg_mode: '6' }), remainingMs(), 'Address scanner setup');

    const runPass = async (deg) => {
      const dataUrl = await makeEnhancedGrayscaleDataUrl(url, deg);
      const { data } = await withTimeout(
        worker.recognize(dataUrl),
        remainingMs(),
        'Address scan'
      );
      return parseAddressFromOcrText(data?.text || '');
    };

    let best = await runPass(0);
    if (best.score < 45 && remainingMs() > 3_000) {
      for (const deg of [90, 270, 180]) {
        if (remainingMs() <= 2_500) break;
        const candidate = await runPass(deg);
        if (candidate.score > best.score) best = candidate;
        if (best.score >= 55) break;
      }
    }

    return best;
  } finally {
    if (worker) {
      try {
        await worker.terminate?.();
      } catch {}
    }
    if (revoke) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }
}
