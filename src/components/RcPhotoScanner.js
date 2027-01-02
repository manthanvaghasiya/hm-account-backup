'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Camera,
  FolderOpen,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RotateCw,
  Trash2,
  RefreshCw,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { processDocumentImage } from '@/lib/documentImage';
import { parseRcText, rcOcrScore } from '@/lib/rcParser';
import { uploadDocumentToCloud } from '@/lib/uploadClient';

const TESSERACT_CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const OCR_TIMEOUT_MS = 35_000;
const OCR_MAX_SIDE = 1150;

function dataUrlToJpegFile(dataUrl, baseName = 'rc-photo') {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], `${baseName}.jpg`, { type: 'image/jpeg' });
}

function loadTesseract() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') return reject(new Error('Browser only'));
    if (window.Tesseract) return resolve(window.Tesseract);
    const existing = document.querySelector(`script[src="${TESSERACT_CDN_URL}"]`);
    if (existing) {
      const onLoad = () =>
        window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR library failed to load'));
      const onErr = () => reject(new Error('Could not download OCR engine'));
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', onErr, { once: true });
      return;
    }
    const el = document.createElement('script');
    el.src = TESSERACT_CDN_URL;
    el.async = true;
    el.crossOrigin = 'anonymous';
    el.onload = () =>
      window.Tesseract
        ? resolve(window.Tesseract)
        : reject(new Error('Tesseract loaded but global missing'));
    el.onerror = () => {
      el.remove();
      reject(new Error('Could not download OCR engine (internet needed the first time).'));
    };
    document.head.appendChild(el);
  });
}

function rotateDataUrl(dataUrl, deg) {
  return new Promise((resolve) => {
    if (!deg) return resolve(dataUrl);
    const img = new Image();
    img.onload = () => {
      const swap = Math.abs(deg) === 90 || Math.abs(deg) === 270;
      const c = document.createElement('canvas');
      c.width = swap ? img.naturalHeight : img.naturalWidth;
      c.height = swap ? img.naturalWidth : img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      resolve(c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Produces a lightweight grayscale high-contrast copy specifically for OCR.
 * ~4x faster than passing a 2000px colour image into Tesseract WASM on mobile,
 * while the full crisp enhanced image is still saved to Cloudflare R2.
 */
function makeOcrDataUrl(dataUrl, deg = 0) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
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

      // Convert to grayscale + mild linear contrast stretch for crisp card text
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
          const boosted = g < 110 ? Math.max(0, g - 18) : Math.min(255, g + 16);
          d[i] = boosted;
          d[i + 1] = boosted;
          d[i + 2] = boosted;
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {}

      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function imageIsPortrait(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalHeight > img.naturalWidth);
    img.onerror = () => resolve(false);
    img.src = dataUrl;
  });
}

/**
 * RC-First Smart Photo Scanner for Add Vehicle (Buy Form):
 * - Quality-checks & safely auto-crops RC Front + RC Back via `processDocumentImage`
 * - Uploads upright xerox-ready RC photos straight to Cloudflare R2 IMMEDIATELY
 *   in parallel (1-3s) so the form UNLOCKS right away — never blocked by OCR!
 * - Runs fast non-blocking on-device Tesseract.js v5.1.1 OCR in the background
 *   using a lightweight 1150px grayscale copy, 35s hard timeout & 1-tap Skip button.
 * - Includes manual 1-tap Rotate 90° and Retry Upload per card.
 */
export default function RcPhotoScanner({
  onParsed,
  onDocUploaded,
  onDocRemoved,
  uploadedDocs = [],
  disabled = false,
  rcLocked = false,
  hardAdd = false,
  rcUploaded = false,
  onEnableHardAdd,
  onDisableHardAdd,
}) {
  const [confirmHardAdd, setConfirmHardAdd] = useState(false);
  const [previews, setPreviews] = useState({}); // { 'RC Front': dataUrl, 'RC Back': dataUrl }
  const [docErrors, setDocErrors] = useState({});
  const [docUploadErrors, setDocUploadErrors] = useState({});
  const [docBusy, setDocBusy] = useState({}); // { 'RC Front': 'quality' | 'uploading' | '' }
  const [ocrStatus, setOcrStatus] = useState({ state: 'idle', message: '', filled: [] });
  const [autoStraightened, setAutoStraightened] = useState({});

  const ocrWorkerRef = useRef(null);
  const ocrQueueRef = useRef(Promise.resolve());
  const ocrRunIdRef = useRef(0);
  const rcTextRef = useRef({ 'RC Front': '', 'RC Back': '' });
  const previewsRef = useRef({});
  const seqRef = useRef({});
  const cameraRefs = useRef({});
  const galleryRefs = useRef({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      ocrRunIdRef.current += 1;
      try {
        ocrWorkerRef.current?.terminate?.();
      } catch {}
      ocrWorkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    previewsRef.current = previews;
  }, [previews]);

  const terminateWorker = async () => {
    const w = ocrWorkerRef.current;
    ocrWorkerRef.current = null;
    if (!w) return;
    try {
      await w.terminate?.();
    } catch {}
  };

  const getWorker = async () => {
    if (ocrWorkerRef.current) return ocrWorkerRef.current;
    const T = await loadTesseract();
    const worker = await T.createWorker('eng', 1, {
      cacheMethod: 'write',
    });
    if (!mountedRef.current) {
      try {
        await worker.terminate?.();
      } catch {}
      throw new Error('Cancelled');
    }
    ocrWorkerRef.current = worker;
    return worker;
  };

  const recognize = async (worker, url, psm) => {
    await worker.setParameters({ tessedit_pageseg_mode: psm });
    const { data } = await worker.recognize(url);
    return data?.text || '';
  };

  const uploadRcToCloud = async (docType, dataUrl, expectedSeq) => {
    if (mountedRef.current) {
      setDocBusy((p) => ({ ...p, [docType]: 'uploading' }));
      setDocUploadErrors((p) => {
        const next = { ...p };
        delete next[docType];
        return next;
      });
    }
    try {
      const slug = docType === 'RC Front' ? 'rc-front' : 'rc-back';
      const file = dataUrlToJpegFile(dataUrl, `${slug}-${Date.now()}`);
      const res = await uploadDocumentToCloud({
        file,
        docType,
        preset: 'hd',
      });
      if (expectedSeq && seqRef.current[docType] !== expectedSeq) return false;

      // IMPORTANT: uploadDocumentToCloud returns `{ document: { fileKey, ... }, stats }`
      const docObj = res?.document || (res?.fileKey ? res : null);
      if (docObj?.fileKey) {
        onDocUploaded?.({
          ...docObj,
          docType,
          fileName: docObj.fileName || file.name,
          mimeType: docObj.mimeType || 'image/jpeg',
          size: docObj.size || file.size,
          uploadedAt: docObj.uploadedAt || new Date().toISOString(),
          viewUrl: docObj.viewUrl || `/api/uploads/file?key=${encodeURIComponent(docObj.fileKey)}`,
        });
        return true;
      }
      throw new Error('Upload succeeded but storage key missing.');
    } catch (err) {
      if (expectedSeq && seqRef.current[docType] !== expectedSeq) return false;
      const msg = err?.message || 'Cloud upload failed — tap Retry.';
      if (mountedRef.current) {
        setDocUploadErrors((p) => ({ ...p, [docType]: msg }));
      }
      toast.error(`${docType}: ${msg}`);
      return false;
    } finally {
      if (mountedRef.current && (!expectedSeq || seqRef.current[docType] === expectedSeq)) {
        setDocBusy((p) => ({ ...p, [docType]: '' }));
      }
    }
  };

  const handleSkipOcr = async () => {
    ocrRunIdRef.current += 1;
    await terminateWorker();
    if (mountedRef.current) {
      setOcrStatus({
        state: 'empty',
        filled: [],
        message: 'Auto-read skipped — fill details manually below (photos stay saved).',
      });
    }
  };

  const runOcrNow = async (docType, dataUrl, myRunId) => {
    if (!mountedRef.current || myRunId !== ocrRunIdRef.current) return;
    setOcrStatus({
      state: 'reading',
      filled: [],
      message: `Reading ${docType} in background… (you can fill fields right away or tap Skip)`,
    });

    let timedOut = false;
    let timerId = null;

    try {
      const work = (async () => {
        const worker = await getWorker();
        if (myRunId !== ocrRunIdRef.current || !mountedRef.current) return null;

        const portrait = await imageIsPortrait(dataUrl);
        // Smart fast order: RC smart cards are landscape — check 0° first, then 180°/sides only if needed
        const rotations = portrait ? [-90, 90, 0, 180] : [0, 180, -90, 90];
        let best = { text: '', score: -1, deg: 0 };

        for (const deg of rotations) {
          if (myRunId !== ocrRunIdRef.current || timedOut || !mountedRef.current) return null;
          const ocrUrl = await makeOcrDataUrl(dataUrl, deg);
          const text = await recognize(worker, ocrUrl, '6');
          const score = rcOcrScore(text);
          if (score > best.score) best = { text, score, deg };
          // Stop early on first clear read (usually 1 pass!)
          if (best.score >= 38) break;
        }

        // Only run a quick PSM-3 second pass if first pass was partial
        if (best.score > 0 && best.score < 55 && myRunId === ocrRunIdRef.current && !timedOut) {
          try {
            const ocrUrl = await makeOcrDataUrl(dataUrl, best.deg);
            const text3 = await recognize(worker, ocrUrl, '3');
            if (text3.trim()) best = { ...best, text: `${best.text}\n${text3}` };
          } catch {}
        }

        return best;
      })();

      const best = await Promise.race([
        work,
        new Promise((_, reject) => {
          timerId = setTimeout(() => {
            timedOut = true;
            reject(new Error('timed out (slow network)'));
          }, OCR_TIMEOUT_MS);
        }),
      ]);

      if (!best || !mountedRef.current || myRunId !== ocrRunIdRef.current) return;

      rcTextRef.current[docType] = best.text;

      // Auto-straighten preview if sideways card was read much better rotated
      if (best.deg !== 0 && best.score >= 25) {
        const rotatedFull = await rotateDataUrl(dataUrl, best.deg);
        if (mountedRef.current && previewsRef.current[docType] === dataUrl) {
          setPreviews((prev) => ({ ...prev, [docType]: rotatedFull }));
          setAutoStraightened((prev) => ({ ...prev, [docType]: best.deg }));
          // Bump seqRef so the sideways upload can never overwrite the upright rotated file!
          const uprightSeq = (seqRef.current[docType] || 0) + 1;
          seqRef.current[docType] = uprightSeq;
          uploadRcToCloud(docType, rotatedFull, uprightSeq);
        }
      }

      const parsed = parseRcText(
        rcTextRef.current['RC Front'] || '',
        rcTextRef.current['RC Back'] || ''
      );
      const filled = onParsed?.(parsed) || [];

      if (mountedRef.current && myRunId === ocrRunIdRef.current) {
        setOcrStatus({
          state: filled.length ? 'done' : 'empty',
          filled,
          message: filled.length
            ? 'Auto-filled from RC photo — review each field before saving.'
            : 'Could not read details clearly — photo is saved, fill fields manually below.',
        });
      }

      if (filled.length) {
        toast.success(`RC scanned — ${filled.length} field${filled.length > 1 ? 's' : ''} auto-filled!`);
      }
    } catch (e) {
      await terminateWorker();
      if (!mountedRef.current || myRunId !== ocrRunIdRef.current) return;
      const detail = String(e?.message || '').slice(0, 80);
      setOcrStatus({
        state: 'error',
        filled: [],
        message: `Auto-read skipped${detail ? ` (${detail})` : ''}. Photo is safe — fill fields manually below.`,
      });
    } finally {
      if (timerId) clearTimeout(timerId);
    }
  };

  const handleFile = async (docType, file) => {
    if (!file || disabled) return;
    const mySeq = (seqRef.current[docType] || 0) + 1;
    seqRef.current[docType] = mySeq;

    setDocBusy((p) => ({ ...p, [docType]: 'quality' }));
    setDocErrors((p) => {
      const next = { ...p };
      delete next[docType];
      return next;
    });
    setDocUploadErrors((p) => {
      const next = { ...p };
      delete next[docType];
      return next;
    });

    try {
      const { dataUrl, cropped } = await processDocumentImage(file, docType);
      if (seqRef.current[docType] !== mySeq) return;

      const otherDoc = docType === 'RC Front' ? 'RC Back' : 'RC Front';
      if (previewsRef.current[otherDoc] && previewsRef.current[otherDoc] === dataUrl) {
        toast.error(`Same photo already attached as ${otherDoc} — please upload the other side.`);
        setDocBusy((p) => ({ ...p, [docType]: '' }));
        return;
      }

      setPreviews((p) => ({ ...p, [docType]: dataUrl }));

      // 1) IMMEDIATELY upload to Cloudflare R2 in parallel — UNLOCKS Add Vehicle in ~1–3s!
      const uploadPromise = uploadRcToCloud(docType, dataUrl, mySeq);

      // 2) Simultaneously queue fast non-blocking OCR in the background (never blocks unlock!)
      const myRunId = ++ocrRunIdRef.current;
      ocrQueueRef.current = ocrQueueRef.current
        .catch(() => {})
        .then(() => runOcrNow(docType, dataUrl, myRunId));

      const ok = await uploadPromise;
      if (ok) {
        toast.success(
          `${docType} saved ✅${cropped ? ' Auto-cropped & enhanced.' : ' Ready for xerox.'}`
        );
      }
    } catch (e) {
      if (seqRef.current[docType] !== mySeq) return;
      const msg = e?.message || 'Photo is not clear. Please retake in good light.';
      setDocErrors((p) => ({ ...p, [docType]: msg }));
      toast.error(msg, { duration: 6000 });
      setDocBusy((p) => ({ ...p, [docType]: '' }));
    }
  };

  const handleManualRotate = async (docType) => {
    const cur = previews[docType];
    if (!cur || docBusy[docType]) return;
    const mySeq = (seqRef.current[docType] || 0) + 1;
    seqRef.current[docType] = mySeq;
    const rotated = await rotateDataUrl(cur, 90);
    setPreviews((p) => ({ ...p, [docType]: rotated }));
    setAutoStraightened((p) => ({ ...p, [docType]: ((p[docType] || 0) + 90) % 360 }));
    await uploadRcToCloud(docType, rotated, mySeq);
  };

  const handleRetryUpload = async (docType) => {
    const cur = previews[docType];
    if (!cur || docBusy[docType]) return;
    const mySeq = (seqRef.current[docType] || 0) + 1;
    seqRef.current[docType] = mySeq;
    const ok = await uploadRcToCloud(docType, cur, mySeq);
    if (ok) toast.success(`${docType} saved to Cloud ✅`);
  };

  const handleRemove = (docType) => {
    seqRef.current[docType] = (seqRef.current[docType] || 0) + 1;
    rcTextRef.current[docType] = '';
    setPreviews((p) => {
      const next = { ...p };
      delete next[docType];
      return next;
    });
    setAutoStraightened((p) => {
      const next = { ...p };
      delete next[docType];
      return next;
    });
    setDocErrors((p) => {
      const next = { ...p };
      delete next[docType];
      return next;
    });
    setDocUploadErrors((p) => {
      const next = { ...p };
      delete next[docType];
      return next;
    });
    setDocBusy((p) => ({ ...p, [docType]: '' }));
    onDocRemoved?.(docType);
  };

  const isSavedInCloud = (docType) => uploadedDocs.some((d) => d.docType === docType);
  const savedCount = ['RC Front', 'RC Back'].filter(isSavedInCloud).length;
  const anyPreview = Boolean(previews['RC Front'] || previews['RC Back']);

  return (
    <div className="shrink-0 w-full max-w-full min-w-0 overflow-x-clip rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-gradient-to-br from-indigo-50/80 via-white to-violet-50/60 dark:from-[#161e34] dark:via-[#111827] dark:to-[#1d1633] p-3.5 sm:p-4 space-y-3 box-border">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-950 dark:text-indigo-200">
            <Sparkles size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Step 1 · Scan RC Front &amp; Back (Auto-Fill)</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
            Photos save straight to Cloud Vault in 1–3s to unlock fields immediately; auto-fill runs in background.
          </p>
        </div>
        {(anyPreview || savedCount > 0) && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
              savedCount === 2
                ? 'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-200 dark:border-emerald-400/35 text-emerald-800 dark:text-emerald-300'
                : 'bg-amber-100 dark:bg-amber-500/20 border-amber-200 dark:border-amber-400/35 text-amber-800 dark:text-amber-300'
            }`}
          >
            {savedCount === 2 ? <CheckCircle2 size={11} /> : <Loader2 size={11} className={Object.values(docBusy).some(Boolean) ? 'animate-spin' : 'hidden'} />}
            {savedCount}/2 Saved
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {['RC Front', 'RC Back'].map((docType) => {
          const preview = previews[docType];
          const busy = docBusy[docType];
          const err = docErrors[docType];
          const uploadErr = docUploadErrors[docType];
          const saved = isSavedInCloud(docType);

          return (
            <div
              key={docType}
              className={`rounded-xl border p-2.5 flex flex-col gap-2 bg-white dark:bg-[#0d1322] transition-colors ${
                err || uploadErr
                  ? 'border-rose-300 dark:border-rose-500/50 bg-rose-50/40 dark:bg-rose-950/25'
                  : saved
                    ? 'border-emerald-300 dark:border-emerald-500/45'
                    : 'border-dashed border-indigo-200 dark:border-indigo-400/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  {docType}
                </span>
                <div className="flex items-center gap-1">
                  {saved ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 size={9} /> Saved
                    </span>
                  ) : null}
                  {preview && !busy && (
                    <button
                      type="button"
                      onClick={() => handleManualRotate(docType)}
                      aria-label={`Rotate ${docType}`}
                      title="Rotate 90°"
                      className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/20 cursor-pointer"
                    >
                      <RotateCw size={12} />
                    </button>
                  )}
                  {preview && (
                    <button
                      type="button"
                      onClick={() => handleRemove(docType)}
                      aria-label={`Remove ${docType}`}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              {preview && (
                <div className="relative h-24 w-full rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt={docType} className="w-full h-full object-contain" />
                  {busy && (
                    <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center gap-1.5 text-white text-[11px] font-bold">
                      <Loader2 size={14} className="animate-spin" />
                      {busy === 'uploading' ? 'Saving to Cloud…' : 'Enhancing…'}
                    </div>
                  )}
                </div>
              )}

              {/* Hidden Inputs */}
              <input
                ref={(el) => {
                  cameraRefs.current[docType] = el;
                }}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  handleFile(docType, f);
                }}
              />
              <input
                ref={(el) => {
                  galleryRefs.current[docType] = el;
                }}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  handleFile(docType, f);
                }}
              />

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={disabled || Boolean(busy)}
                  onClick={() => cameraRefs.current[docType]?.click()}
                  className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Camera size={13} />
                  <span>{preview ? 'Retake' : 'Camera'}</span>
                </button>
                <button
                  type="button"
                  disabled={disabled || Boolean(busy)}
                  onClick={() => galleryRefs.current[docType]?.click()}
                  className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <FolderOpen size={13} />
                  <span>Gallery</span>
                </button>
              </div>

              {err && (
                <p className="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/35 rounded-lg px-2 py-1 leading-snug break-words">
                  {err}
                </p>
              )}

              {uploadErr && !err && (
                <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/35 rounded-lg px-2 py-1.5">
                  <span className="truncate">{uploadErr}</span>
                  <button
                    type="button"
                    onClick={() => handleRetryUpload(docType)}
                    disabled={Boolean(busy)}
                    className="inline-flex items-center gap-1 shrink-0 rounded-md bg-rose-600 text-white px-2 py-0.5 text-[10px] font-bold cursor-pointer hover:bg-rose-700"
                  >
                    <RefreshCw size={10} /> Retry
                  </button>
                </div>
              )}

              {autoStraightened[docType] ? (
                <span className="text-[9.5px] font-bold text-indigo-600 dark:text-indigo-300 inline-flex items-center gap-1">
                  <RotateCw size={9} /> Upright ({autoStraightened[docType]}°)
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* RC-First Lock + Hard Add (Manual) Mode Control */}
      {rcLocked ? (
        <div className="rounded-xl border border-amber-300 dark:border-amber-500/45 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-[11px] font-bold text-amber-900 dark:text-amber-200 leading-snug">
            🔒 Upload RC Front &amp; Back first to unlock car fields — or tap <strong>Hard Add</strong> to enter manually.
          </p>
          {confirmHardAdd ? (
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setConfirmHardAdd(false);
                  onEnableHardAdd?.();
                }}
                className="text-[11px] font-black text-white bg-amber-600 hover:bg-amber-700 rounded-lg px-2.5 py-1.5 cursor-pointer"
              >
                Yes, Unlock Manual
              </button>
              <button
                type="button"
                onClick={() => setConfirmHardAdd(false)}
                className="text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0d1322] border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1.5 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmHardAdd(true)}
              className="shrink-0 text-[11px] font-black text-white bg-amber-600 hover:bg-amber-700 active:scale-[0.98] rounded-lg px-3 py-2 cursor-pointer shadow-xs transition-all"
            >
              ✍️ Hard Add (Manual)
            </button>
          )}
        </div>
      ) : rcUploaded ? (
        <p className="m-0 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/35 rounded-xl px-3 py-2">
          ✅ RC Front &amp; Back saved to Cloud — fields unlocked! Fill/review details and continue.
        </p>
      ) : hardAdd ? (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50/80 dark:bg-emerald-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 leading-snug">
            ✍️ Hard Add mode active — fill car details manually. Upload RC later anytime to merge into the car PDF.
          </p>
          {onDisableHardAdd && (
            <button
              type="button"
              onClick={onDisableHardAdd}
              className="shrink-0 text-[10.5px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-[#0d1322] border border-slate-200 dark:border-white/15 rounded-lg px-2.5 py-1 cursor-pointer hover:border-amber-400"
            >
              Lock RC
            </button>
          )}
        </div>
      ) : null}

      {/* Non-blocking Live OCR Status Banner with 1-tap Skip */}
      {ocrStatus.state !== 'idle' && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] leading-snug flex flex-col gap-1.5 ${
            ocrStatus.state === 'reading'
              ? 'border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-950/35 text-indigo-900 dark:text-indigo-200'
              : ocrStatus.state === 'done'
                ? 'border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2 font-bold">
            <div className="flex items-start gap-2 min-w-0">
              {ocrStatus.state === 'reading' ? (
                <Loader2 size={13} className="animate-spin shrink-0 mt-0.5" />
              ) : ocrStatus.state === 'done' ? (
                <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={13} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <span className="break-words">{ocrStatus.message}</span>
            </div>
            {ocrStatus.state === 'reading' && (
              <button
                type="button"
                onClick={handleSkipOcr}
                className="inline-flex items-center gap-0.5 shrink-0 rounded-md border border-indigo-300 dark:border-indigo-400/40 bg-white dark:bg-[#0d1322] px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer hover:bg-indigo-100"
              >
                <X size={10} /> Skip
              </button>
            )}
          </div>
          {ocrStatus.filled.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {ocrStatus.filled.map((item) => (
                <span
                  key={item}
                  className="rounded-md bg-white dark:bg-[#0d1322] border border-emerald-200 dark:border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 dark:text-emerald-300"
                >
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
