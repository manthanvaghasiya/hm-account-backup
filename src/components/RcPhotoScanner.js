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
} from 'lucide-react';
import toast from 'react-hot-toast';
import { processDocumentImage } from '@/lib/documentImage';
import { parseRcText, rcOcrScore } from '@/lib/rcParser';
import { uploadDocumentToCloud } from '@/lib/uploadClient';

const TESSERACT_CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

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
      existing.addEventListener('load', () =>
        window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR library failed to load'))
      );
      existing.addEventListener('error', () => reject(new Error('Could not download OCR engine')));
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
    el.onerror = () =>
      reject(new Error('Could not download OCR engine (internet needed the first time).'));
    document.head.appendChild(el);
  });
}

function rotateDataUrl(dataUrl, deg) {
  return new Promise((resolve) => {
    if (!deg) return resolve(dataUrl);
    const img = new Image();
    img.onload = () => {
      const swap = Math.abs(deg) === 90;
      const c = document.createElement('canvas');
      c.width = swap ? img.naturalHeight : img.naturalWidth;
      c.height = swap ? img.naturalWidth : img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      resolve(c.toDataURL('image/jpeg', 0.92));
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
 * - Rejects duplicate Front/Back photos
 * - Runs on-device Tesseract.js v5.1.1 OCR (1 reused worker, serialized queue,
 *   4-rotation auto-straighten, PSM 6 + PSM 3 merge, 120s timeout)
 * - Auto-fills Reg, Make, Model, Year, Owner, Colour, Chassis No & Engine No
 * - Uploads the upright xerox-ready RC photos straight to Cloudflare R2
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
  const [docBusy, setDocBusy] = useState({}); // { 'RC Front': 'quality' | 'uploading' | '' }
  const [ocrStatus, setOcrStatus] = useState({ state: 'idle', message: '', filled: [] });
  const [autoStraightened, setAutoStraightened] = useState({});

  const ocrWorkerRef = useRef(null);
  const ocrQueueRef = useRef(Promise.resolve());
  const rcTextRef = useRef({ 'RC Front': '', 'RC Back': '' });
  const previewsRef = useRef({});
  const seqRef = useRef({});
  const cameraRefs = useRef({});
  const galleryRefs = useRef({});

  useEffect(() => {
    previewsRef.current = previews;
  }, [previews]);

  // Terminate worker cleanly on unmount to free phone memory
  useEffect(() => {
    return () => {
      try {
        ocrWorkerRef.current?.terminate?.();
      } catch {}
      ocrWorkerRef.current = null;
    };
  }, []);

  const getWorker = async () => {
    if (ocrWorkerRef.current) return ocrWorkerRef.current;
    const T = await loadTesseract();
    const worker = await T.createWorker('eng');
    ocrWorkerRef.current = worker;
    return worker;
  };

  const recognize = async (worker, url, psm) => {
    await worker.setParameters({ tessedit_pageseg_mode: psm });
    const { data } = await worker.recognize(url);
    return data?.text || '';
  };

  const uploadRcToCloud = async (docType, dataUrl) => {
    setDocBusy((p) => ({ ...p, [docType]: 'uploading' }));
    try {
      const slug = docType === 'RC Front' ? 'rc-front' : 'rc-back';
      const file = dataUrlToJpegFile(dataUrl, `${slug}-${Date.now()}`);
      const res = await uploadDocumentToCloud({
        file,
        docType,
        quality: 'hd',
      });
      if (res?.fileKey) {
        onDocUploaded?.({
          docType,
          fileKey: res.fileKey,
          fileName: file.name,
          mimeType: res.mimeType || 'image/jpeg',
          size: res.size || file.size,
          uploadedAt: new Date().toISOString(),
          viewUrl: `/api/uploads/file?key=${encodeURIComponent(res.fileKey)}`,
        });
      }
    } catch {
      // Photo stays previewed locally; staff can still upload manually in Step 2
      toast.error(`${docType} read OK, but cloud upload failed — you can re-upload in Step 2.`);
    } finally {
      setDocBusy((p) => ({ ...p, [docType]: '' }));
    }
  };

  const runOcrNow = async (docType, dataUrl) => {
    setOcrStatus({
      state: 'reading',
      filled: [],
      message: `Reading ${docType} on-device… (first time may take ~20s; sideways photos auto-straighten).`,
    });
    try {
      const work = (async () => {
        const worker = await getWorker();
        const portrait = await imageIsPortrait(dataUrl);
        const rotations = portrait ? [-90, 90, 0, 180] : [0, 180, -90, 90];
        let best = { text: '', score: -1, deg: 0, url: dataUrl };

        for (const deg of rotations) {
          const url = await rotateDataUrl(dataUrl, deg);
          const text = await recognize(worker, url, '6');
          const score = rcOcrScore(text);
          if (score > best.score) best = { text, score, deg, url };
          if (best.score >= 55) break;
        }

        // Second pass (PSM 3) on winning angle for cleaner label/value rows
        try {
          const text3 = await recognize(worker, best.url, '3');
          if (text3.trim()) best = { ...best, text: `${best.text}\n${text3}` };
        } catch {}

        return best;
      })();

      const best = await Promise.race([
        work,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('OCR timed out after 120s')), 120_000)
        ),
      ]);

      rcTextRef.current[docType] = best.text;

      let finalUrl = dataUrl;
      if (best.deg !== 0 && best.score >= 25) {
        finalUrl = best.url;
        setPreviews((prev) => (prev[docType] ? { ...prev, [docType]: best.url } : prev));
        setAutoStraightened((prev) => ({ ...prev, [docType]: best.deg }));
      }

      // Upload upright photo directly to Cloudflare R2
      await uploadRcToCloud(docType, finalUrl);

      const parsed = parseRcText(
        rcTextRef.current['RC Front'] || '',
        rcTextRef.current['RC Back'] || ''
      );
      const filled = onParsed?.(parsed) || [];

      setOcrStatus({
        state: filled.length ? 'done' : 'empty',
        filled,
        message: filled.length
          ? 'Auto-filled from RC photo — please review each field before saving.'
          : 'Could not read details clearly. Try a brighter, straight photo or fill manually below.',
      });

      if (filled.length) {
        toast.success(`RC scanned — ${filled.length} field${filled.length > 1 ? 's' : ''} auto-filled!`);
      }
    } catch (e) {
      try {
        await ocrWorkerRef.current?.terminate?.();
      } catch {}
      ocrWorkerRef.current = null;
      // Still upload original clear photo to R2 even if OCR fails
      await uploadRcToCloud(docType, dataUrl);
      const detail = String(e?.message || '').slice(0, 120);
      setOcrStatus({
        state: 'error',
        filled: [],
        message: `RC auto-read failed${detail ? ` (${detail})` : ''}. Photo is saved — fill fields manually below.`,
      });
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
      toast.success(
        `${docType} ready ✅${cropped ? ' Auto-cropped & enhanced.' : ' Enhanced for xerox.'}`
      );

      // Queue OCR serially so Front & Back never fight for WASM memory on phones
      ocrQueueRef.current = ocrQueueRef.current
        .catch(() => {})
        .then(() => runOcrNow(docType, dataUrl));
    } catch (e) {
      if (seqRef.current[docType] !== mySeq) return;
      const msg = e?.message || 'Photo is not clear. Please retake in good light.';
      setDocErrors((p) => ({ ...p, [docType]: msg }));
      toast.error(msg, { duration: 6000 });
      setDocBusy((p) => ({ ...p, [docType]: '' }));
    }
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
    onDocRemoved?.(docType);
  };

  const isSavedInCloud = (docType) => uploadedDocs.some((d) => d.docType === docType);

  return (
    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-gradient-to-br from-indigo-50/80 via-white to-violet-50/60 dark:from-[#161e34] dark:via-[#111827] dark:to-[#1d1633] p-3.5 sm:p-4 space-y-3">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-950 dark:text-indigo-200">
            <Sparkles size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Step 1 · Scan RC Front &amp; Back (Auto-Fill)</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
            Upload RC photos from Camera or Gallery. Reads on-device (free &amp; private), straightens sideways cards, auto-fills fields &amp; saves to Cloud Vault.
          </p>
        </div>
        {(previews['RC Front'] || previews['RC Back']) && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 shrink-0">
            <CheckCircle2 size={11} />
            {[previews['RC Front'], previews['RC Back']].filter(Boolean).length}/2 RC
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {['RC Front', 'RC Back'].map((docType) => {
          const preview = previews[docType];
          const busy = docBusy[docType];
          const err = docErrors[docType];
          const saved = isSavedInCloud(docType);

          return (
            <div
              key={docType}
              className={`rounded-xl border p-2.5 flex flex-col gap-2 bg-white dark:bg-[#0d1322] transition-colors ${
                err
                  ? 'border-rose-300 dark:border-rose-500/50 bg-rose-50/40 dark:bg-rose-950/25'
                  : preview
                    ? 'border-emerald-200 dark:border-emerald-500/40'
                    : 'border-dashed border-indigo-200 dark:border-indigo-400/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  {docType}
                </span>
                <div className="flex items-center gap-1.5">
                  {autoStraightened[docType] ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700">
                      <RotateCw size={9} /> Rotated
                    </span>
                  ) : null}
                  {saved ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                      <CheckCircle2 size={9} /> Saved
                    </span>
                  ) : null}
                  {preview && (
                    <button
                      type="button"
                      onClick={() => handleRemove(docType)}
                      aria-label={`Remove ${docType}`}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              {preview && (
                <div className="relative h-24 w-full rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt={docType} className="w-full h-full object-contain" />
                  {busy && (
                    <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center gap-1.5 text-white text-[11px] font-bold">
                      <Loader2 size={14} className="animate-spin" />
                      {busy === 'uploading' ? 'Saving to Cloud…' : 'Checking…'}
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
                <p className="text-[10.5px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1 leading-snug break-words">
                  {err}
                </p>
              )}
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
          ✅ RC Front &amp; Back uploaded — fields unlocked, review details and continue.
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

      {/* Live OCR Status Banner */}
      {ocrStatus.state !== 'idle' && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] leading-snug flex flex-col gap-1.5 ${
            ocrStatus.state === 'reading'
              ? 'border-indigo-200 bg-indigo-50 text-indigo-900'
              : ocrStatus.state === 'done'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-2 font-bold">
            {ocrStatus.state === 'reading' ? (
              <Loader2 size={13} className="animate-spin shrink-0 mt-0.5" />
            ) : ocrStatus.state === 'done' ? (
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={13} className="text-amber-600 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{ocrStatus.message}</span>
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
