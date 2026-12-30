'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  FileText,
  Image as ImageIcon,
  Trash2,
  Eye,
  Share2,
  Loader2,
  Camera,
  FolderOpen,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { shareDocumentWithFallback } from '@/lib/shareHelper';
import { formatFileSize } from '@/lib/imageCompress';
import { uploadDocumentToCloud } from '@/lib/uploadClient';
import { processDocumentImage } from '@/lib/documentImage';

const QUALITY_CHECK_DOCS = new Set([
  'RC Front',
  'RC Back',
  'RC Book',
  'Aadhaar Front',
  'Aadhaar Back',
  'Aadhar Card',
  'PAN Card',
  'Insurance',
  'NOC',
  'TTO',
]);

function dataUrlToJpegFile(dataUrl, originalName = 'document.jpg') {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const baseName = String(originalName || 'document').replace(/\.[^.]+$/, '') || 'document';
  return new File([bytes], `${baseName}.jpg`, { type: 'image/jpeg' });
}

const DEFAULT_DOC_TYPES = [
  'RC Front',
  'RC Back',
  'RC Book',
  'Aadhaar Front',
  'Aadhaar Back',
  'PAN Card',
  'Insurance',
  'NOC',
  'TTO',
  'Other',
  'Other Document 2',
];

const MAX_CONCURRENT_UPLOADS = 3;

/**
 * Reusable Cloudflare R2 document uploader with:
 * - Instant local objectURL thumbnails (<100ms, retained after upload until unmount)
 * - Fast (1280px WebP 0.72) / HD (1600px WebP 0.82) compression toggle
 * - Separate rear-camera Snap Photo & Gallery / PDF buttons
 * - Parallel multi-snap queue (max 3 concurrent uploads) with live % progress, Retry & Abort
 * - Direct-to-R2 presigned PUT with automatic /api/uploads fallback
 * - Non-blocking onUploadingChange(isUploading, { active, total }) callback
 */
export default function DocumentUploader({
  vehicleId = '',
  documents = [],
  onChange,
  onDocTypeUploaded,
  onUploadingChange,
  docTypes = DEFAULT_DOC_TYPES,
  stage = 'GENERAL',
  compact = false,
}) {
  const [selectedDocType, setSelectedDocType] = useState(docTypes[0] || 'RC Book');
  const [preset, setPreset] = useState('fast'); // 'fast' | 'hd'
  const [qualityCheckEnabled, setQualityCheckEnabled] = useState(true);
  const [queueItems, setQueueItems] = useState([]); // pending / uploading / failed tiles
  const [localThumbs, setLocalThumbs] = useState({}); // fileKey -> objectUrl (retained until unmount/delete)
  const [savedStats, setSavedStats] = useState({}); // fileKey -> { originalBytes, compressedBytes }
  const [deletingKey, setDeletingKey] = useState(null);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  // Keep latest props in refs so parallel upload completions never stomp stale state
  const documentsRef = useRef(documents);
  const onChangeRef = useRef(onChange);
  const onDocTypeUploadedRef = useRef(onDocTypeUploaded);
  const onUploadingChangeRef = useRef(onUploadingChange);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onDocTypeUploadedRef.current = onDocTypeUploaded;
  }, [onDocTypeUploaded]);
  useEffect(() => {
    onUploadingChangeRef.current = onUploadingChange;
  }, [onUploadingChange]);

  // Retained local preview URLs keyed by uploaded fileKey or queue item id (for unmount cleanup)
  const localPreviewUrlsRef = useRef(new Map());
  const controllersRef = useRef(new Map()); // itemId -> AbortController
  const pendingJobsRef = useRef([]); // FIFO jobs awaiting concurrency slot
  const activeCountRef = useRef(0);
  const mountedRef = useRef(true);

  const revokeUrl = useCallback((url) => {
    if (!url) return;
    try {
      URL.revokeObjectURL(url);
    } catch {}
  }, []);

  // Cleanup all in-flight XHRs and objectURLs on unmount
  useEffect(() => {
    mountedRef.current = true;
    const controllers = controllersRef.current;
    const previews = localPreviewUrlsRef.current;
    return () => {
      mountedRef.current = false;
      for (const ctrl of controllers.values()) {
        try {
          ctrl.abort();
        } catch {}
      }
      controllers.clear();
      pendingJobsRef.current = [];
      for (const url of previews.values()) {
        revokeUrl(url);
      }
      previews.clear();
    };
  }, [revokeUrl]);

  // Notify parent modals whenever active/queued upload count changes
  useEffect(() => {
    const inFlight = queueItems.filter((item) => item.status === 'queued' || item.status === 'uploading').length;
    const total = queueItems.filter((item) => item.status !== 'failed').length;
    onUploadingChangeRef.current?.(inFlight > 0, { active: inFlight, total });
  }, [queueItems]);

  const updateQueueItem = useCallback((id, patch) => {
    if (!mountedRef.current) return;
    setQueueItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const removeQueueItem = useCallback((id) => {
    if (!mountedRef.current) return;
    setQueueItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const pumpQueueRef = useRef(null);

  const startJob = useCallback(
    async (job) => {
      const { id, file, docType, previewUrl, isPdf, targetPreset, skipQualityCheck } = job;
      const controller = new AbortController();
      controllersRef.current.set(id, controller);
      activeCountRef.current += 1;

      updateQueueItem(id, { status: 'uploading', phase: 'compress', progress: 4, error: '', isQualityError: false });

      try {
        let uploadFile = file;
        const shouldCheckQuality =
          !isPdf &&
          !skipQualityCheck &&
          qualityCheckEnabled &&
          (file.type || '').startsWith('image/') &&
          QUALITY_CHECK_DOCS.has(docType);

        if (shouldCheckQuality) {
          updateQueueItem(id, { phase: 'quality', progress: 6 });
          try {
            const processed = await processDocumentImage(file, docType);
            if (!mountedRef.current || controller.signal.aborted) return;
            uploadFile = dataUrlToJpegFile(processed.dataUrl, file.name);
            if (processed.cropped) {
              toast.success(`${docType} auto-cropped & enhanced`, { id: `crop-${id}`, duration: 2200 });
            }
          } catch (qErr) {
            if (!mountedRef.current) return;
            const reason = qErr?.message || `${docType} photo quality is too low. Please retake.`;
            toast.error(reason, { duration: 5000 });
            updateQueueItem(id, {
              status: 'failed',
              phase: 'failed',
              error: reason,
              progress: 0,
              isQualityError: true,
            });
            return;
          }
          updateQueueItem(id, { phase: 'compress', progress: 12 });
        }

        const { document: uploadedDoc, stats } = await uploadDocumentToCloud({
          file: uploadFile,
          docType,
          vehicleId,
          preset: targetPreset,
          stage,
          signal: controller.signal,
          onPhase: (phase) => updateQueueItem(id, { phase }),
          onProgress: (pct) => updateQueueItem(id, { progress: pct }),
        });

        if (!mountedRef.current) return;

        // Transfer local preview ownership to uploaded fileKey so thumbnail never flashes blank
        if (previewUrl && !isPdf) {
          localPreviewUrlsRef.current.set(uploadedDoc.fileKey, previewUrl);
          localPreviewUrlsRef.current.delete(id);
          setLocalThumbs((prev) => ({ ...prev, [uploadedDoc.fileKey]: previewUrl }));
        }
        if (stats?.originalBytes && stats?.compressedBytes) {
          setSavedStats((prev) => ({
            ...prev,
            [uploadedDoc.fileKey]: {
              originalBytes: stats.originalBytes,
              compressedBytes: stats.compressedBytes,
            },
          }));
        }

        const nextDocs = [...(documentsRef.current || []), uploadedDoc];
        documentsRef.current = nextDocs;
        onChangeRef.current?.(nextDocs);
        onDocTypeUploadedRef.current?.(docType, [uploadedDoc]);

        removeQueueItem(id);
      } catch (err) {
        if (err?.name === 'AbortError') {
          const url = localPreviewUrlsRef.current.get(id);
          if (url) {
            revokeUrl(url);
            localPreviewUrlsRef.current.delete(id);
          }
          removeQueueItem(id);
        } else {
          updateQueueItem(id, {
            status: 'failed',
            error: err?.message || 'Upload failed',
            progress: 0,
          });
        }
      } finally {
        controllersRef.current.delete(id);
        activeCountRef.current = Math.max(0, activeCountRef.current - 1);
        pumpQueueRef.current?.();
      }
    },
    [vehicleId, stage, qualityCheckEnabled, updateQueueItem, removeQueueItem, revokeUrl]
  );

  const pumpQueue = useCallback(() => {
    while (activeCountRef.current < MAX_CONCURRENT_UPLOADS && pendingJobsRef.current.length > 0) {
      const nextJob = pendingJobsRef.current.shift();
      if (nextJob) startJob(nextJob);
    }
  }, [startJob]);

  useEffect(() => {
    pumpQueueRef.current = pumpQueue;
  }, [pumpQueue]);

  const enqueueFiles = (files) => {
    if (!files.length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before uploading documents.');
      return;
    }

    const newJobs = [];
    const newTiles = [];
    for (const file of files) {
      const id = `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const isPdf = (file.type || '').includes('pdf') || /\.pdf$/i.test(file.name || '');
      const previewUrl = !isPdf ? URL.createObjectURL(file) : null;
      if (previewUrl) {
        localPreviewUrlsRef.current.set(id, previewUrl);
      }

      const job = {
        id,
        file,
        docType: selectedDocType,
        previewUrl,
        isPdf,
        targetPreset: preset,
      };
      newJobs.push(job);
      newTiles.push({
        id,
        file,
        fileName: file.name || (isPdf ? 'document.pdf' : 'capture.jpg'),
        docType: selectedDocType,
        isPdf,
        previewUrl,
        originalBytes: file.size || 0,
        status: 'queued',
        phase: 'queued',
        progress: 0,
        error: '',
        targetPreset: preset,
      });
    }

    setQueueItems((prev) => [...prev, ...newTiles]);
    pendingJobsRef.current.push(...newJobs);
    pumpQueue();
  };

  const handleFilesSelected = (e) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    enqueueFiles(files);
  };

  const handleRetryQueueItem = (item, skipQualityCheck = false) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('Still offline. Reconnect to retry.');
      return;
    }
    updateQueueItem(item.id, { status: 'queued', phase: 'queued', progress: 0, error: '', isQualityError: false });
    pendingJobsRef.current.push({
      id: item.id,
      file: item.file,
      docType: item.docType,
      previewUrl: item.previewUrl,
      isPdf: item.isPdf,
      targetPreset: item.targetPreset || preset,
      skipQualityCheck,
    });
    pumpQueue();
  };

  const handleCancelQueueItem = (id) => {
    pendingJobsRef.current = pendingJobsRef.current.filter((j) => j.id !== id);
    const ctrl = controllersRef.current.get(id);
    if (ctrl) {
      try {
        ctrl.abort();
      } catch {}
    } else {
      const url = localPreviewUrlsRef.current.get(id);
      if (url) {
        revokeUrl(url);
        localPreviewUrlsRef.current.delete(id);
      }
      removeQueueItem(id);
    }
  };

  const handleRemove = async (doc) => {
    if (!doc?.fileKey) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before removing documents.');
      return;
    }
    setDeletingKey(doc.fileKey);
    try {
      const res = await fetch(`/api/uploads?key=${encodeURIComponent(doc.fileKey)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error || 'Failed to delete from cloud');
        return;
      }
      const previewUrl = localPreviewUrlsRef.current.get(doc.fileKey);
      if (previewUrl) {
        revokeUrl(previewUrl);
        localPreviewUrlsRef.current.delete(doc.fileKey);
      }
      setLocalThumbs((prev) => {
        if (!(doc.fileKey in prev)) return prev;
        const next = { ...prev };
        delete next[doc.fileKey];
        return next;
      });
      setSavedStats((prev) => {
        if (!(doc.fileKey in prev)) return prev;
        const next = { ...prev };
        delete next[doc.fileKey];
        return next;
      });
      const nextDocs = (documentsRef.current || []).filter((d) => d.fileKey !== doc.fileKey);
      documentsRef.current = nextDocs;
      onChangeRef.current?.(nextDocs);
      toast.success('Document removed');
    } catch {
      toast.error('Could not delete document');
    } finally {
      setDeletingKey(null);
    }
  };

  const activeUploads = queueItems.filter((it) => it.status === 'queued' || it.status === 'uploading').length;

  return (
    <div className={`flex flex-col gap-3 min-w-0 max-w-full ${compact ? 'text-xs' : ''}`}>
      {/* Controls Row — stacks cleanly on mobile so nothing ever clips past card edges */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 items-stretch sm:items-center min-w-0">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0 w-full sm:w-auto">
          <select
            value={selectedDocType}
            onChange={(e) => setSelectedDocType(e.target.value)}
            aria-label="Document type"
            className="w-full sm:w-40 min-w-0 p-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 min-h-[40px]"
          >
            {docTypes.map((dt) => (
              <option key={dt} value={dt}>
                {dt}
              </option>
            ))}
          </select>

          <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0">
            {/* Compact Fast / HD compression preset toggle */}
            <div
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 shrink-0"
              role="group"
              aria-label="Image upload quality"
            >
              <button
                type="button"
                onClick={() => setPreset('fast')}
                title="Fast: 1280px WebP (~100-250 KB, best for 4G)"
                className={`px-3 sm:px-2 py-1.5 rounded-lg text-[11px] sm:text-[10px] font-black transition-all cursor-pointer min-h-[34px] sm:min-h-0 ${
                  preset === 'fast'
                    ? 'bg-white text-emerald-700 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Fast
              </button>
              <button
                type="button"
                onClick={() => setPreset('hd')}
                title="HD: 1600px WebP (sharper for tiny print)"
                className={`px-3 sm:px-2 py-1.5 rounded-lg text-[11px] sm:text-[10px] font-black transition-all cursor-pointer min-h-[34px] sm:min-h-0 ${
                  preset === 'hd'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                HD
              </button>
            </div>

            <button
              type="button"
              onClick={() => setQualityCheckEnabled((prev) => !prev)}
              title="Auto quality check: rejects blurry, dark, glared, or cropped RC/KYC photos and safely auto-crops good ones"
              aria-pressed={qualityCheckEnabled}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] sm:text-[10px] font-bold transition-all shrink-0 cursor-pointer min-h-[38px] sm:min-h-[36px] whitespace-nowrap ${
                qualityCheckEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 text-slate-500'
              }`}
            >
              <ShieldCheck size={13} className="shrink-0" />
              <span>{qualityCheckEnabled ? 'Check On' : 'Check Off'}</span>
            </button>
          </div>
        </div>

        {/* Rear camera capture */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFilesSelected}
          className="hidden"
        />

        {/* Gallery / PDF picker (NO capture attribute, supports multiple) */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf"
          onChange={handleFilesSelected}
          className="hidden"
        />

        <div className="w-full sm:flex-1 sm:min-w-[200px] grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-2.5 sm:px-3 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 font-bold text-xs transition-all min-h-[42px] cursor-pointer whitespace-nowrap active:scale-[0.98]"
            title={`Open Rear Camera to snap ${selectedDocType}`}
          >
            <Camera size={15} className="shrink-0" />
            <span>Snap Photo</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-2.5 sm:px-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 hover:bg-indigo-100/80 text-indigo-700 font-bold text-xs transition-all min-h-[42px] cursor-pointer whitespace-nowrap active:scale-[0.98]"
            title={`Pick images or PDFs for ${selectedDocType}`}
          >
            <FolderOpen size={14} className="shrink-0" />
            <span>Gallery / PDF</span>
          </button>
        </div>
      </div>

      {activeUploads > 0 && (
        <div className="flex items-center gap-2 text-[11px] font-bold text-indigo-700 bg-indigo-50/80 border border-indigo-200/80 rounded-xl px-3 py-1.5">
          <Loader2 size={13} className="animate-spin shrink-0" />
          <span>Uploading {activeUploads} file{activeUploads > 1 ? 's' : ''} in background — keep filling the form.</span>
        </div>
      )}

      {/* Active Queue + Saved Document Tiles */}
      {(queueItems.length > 0 || documents.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {queueItems.map((item) => {
            const isFailed = item.status === 'failed';
            const phaseLabel =
              item.phase === 'quality'
                ? 'Checking…'
                : item.phase === 'compress'
                ? 'Compressing…'
                : item.phase === 'presign'
                ? 'Preparing…'
                : item.phase === 'fallback'
                ? `Saving ${item.progress}%`
                : item.status === 'queued'
                ? 'Queued…'
                : `${item.progress}%`;

            return (
              <div
                key={item.id}
                className={`flex items-center gap-2.5 p-2 rounded-xl border shadow-2xs ${
                  isFailed
                    ? 'bg-rose-50/80 border-rose-200'
                    : 'bg-indigo-50/40 border-indigo-200/80'
                }`}
              >
                <div className="w-10 h-10 rounded-lg overflow-hidden bg-white border border-slate-200 flex items-center justify-center shrink-0 relative">
                  {item.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.previewUrl}
                      alt={item.docType}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <FileText size={16} className="text-red-500" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold text-slate-800 truncate">
                      {item.docType}
                    </span>
                    <span className={`text-[10px] font-bold num shrink-0 ${isFailed ? 'text-rose-700' : 'text-indigo-700'}`}>
                      {isFailed ? 'Failed' : phaseLabel}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {isFailed ? item.error : formatFileSize(item.originalBytes)}
                  </div>
                  {!isFailed && (
                    <div className="w-full h-1.5 rounded-full bg-indigo-100 overflow-hidden mt-1">
                      <div
                        className="h-full bg-indigo-600 transition-all duration-150 ease-out"
                        style={{ width: `${Math.max(4, item.progress || 4)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isFailed && item.isQualityError && (
                    <button
                      type="button"
                      onClick={() => handleRetryQueueItem(item, true)}
                      title="Skip quality check and upload this photo anyway"
                      className="px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 hover:bg-amber-200 text-[9px] font-black whitespace-nowrap transition-colors cursor-pointer"
                    >
                      Upload Anyway
                    </button>
                  )}
                  {isFailed && !item.isQualityError && (
                    <button
                      type="button"
                      aria-label={`Retry uploading ${item.docType || item.fileName || 'document'}`}
                      onClick={() => handleRetryQueueItem(item, false)}
                      title="Retry upload"
                      className="p-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={isFailed ? `Dismiss ${item.docType || 'upload'}` : `Cancel uploading ${item.docType || 'document'}`}
                    onClick={() => handleCancelQueueItem(item.id)}
                    title={isFailed ? 'Dismiss' : 'Cancel upload'}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            );
          })}

          {documents.map((doc) => {
            const isPdf = (doc.mimeType || '').includes('pdf');
            const viewUrl =
              doc.viewUrl || `/api/uploads/file?key=${encodeURIComponent(doc.fileKey)}`;
            const localThumb = !isPdf ? localThumbs[doc.fileKey] : null;
            const sizeStats = savedStats[doc.fileKey];
            const sizeLabel =
              sizeStats && sizeStats.originalBytes > sizeStats.compressedBytes
                ? `${formatFileSize(sizeStats.originalBytes)} → ${formatFileSize(sizeStats.compressedBytes)}`
                : doc.size
                ? formatFileSize(doc.size)
                : '';

            return (
              <div
                key={doc.fileKey}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-slate-200 shadow-2xs min-w-0 overflow-hidden"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div
                    className={`w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center shrink-0 relative ${
                      isPdf
                        ? 'bg-red-50 text-red-600 border border-red-100'
                        : 'bg-blue-50 text-blue-600 border border-blue-100'
                    }`}
                  >
                    {localThumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={localThumb}
                        alt={doc.docType || 'Document'}
                        className="w-full h-full object-cover"
                      />
                    ) : isPdf ? (
                      <FileText size={16} />
                    ) : (
                      <ImageIcon size={16} />
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs ring-2 ring-white">
                      <CheckCircle2 size={10} strokeWidth={3} />
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-800 truncate">
                      {doc.docType || 'Document'}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate num">
                      {sizeLabel || doc.fileName}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={viewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`View ${doc.docType || 'document'}`}
                    title="View Document"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                  >
                    <Eye size={14} />
                  </a>
                  <button
                    type="button"
                    aria-label={`Share ${doc.docType || 'document'}`}
                    onClick={() =>
                      shareDocumentWithFallback({
                        fileUrl: viewUrl,
                        fileName: doc.fileName || `${doc.docType || 'doc'}.pdf`,
                        mimeType: doc.mimeType || 'application/pdf',
                        title: `Hariram Motors - ${doc.docType || 'Document'}`,
                        text: `Hariram Motors Document: ${doc.docType || doc.fileName}`,
                        onCopiedFallback: () => toast.success('Document link copied'),
                      })
                    }
                    title="1-Tap Share Document"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                  >
                    <Share2 size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${doc.docType || 'document'}`}
                    disabled={deletingKey === doc.fileKey}
                    onClick={() => handleRemove(doc)}
                    title="Remove Document"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {deletingKey === doc.fileKey ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Trash2 size={14} />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
