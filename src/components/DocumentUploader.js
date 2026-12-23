'use client';

import { useState, useRef } from 'react';
import {
  Upload,
  FileText,
  Image as ImageIcon,
  Trash2,
  Eye,
  Share2,
  Loader2,
  Camera,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { shareDocumentWithFallback } from '@/lib/shareHelper';

const DEFAULT_DOC_TYPES = [
  'RC Book',
  'Aadhar Card',
  'PAN Card',
  'Insurance',
  'NOC',
  'TTO',
  'Other',
];

const MAX_IMAGE_DIM = 1600;
const COMPRESSION_QUALITY = 0.8;
const COMPRESSION_THRESHOLD_BYTES = 350 * 1024;

/**
 * Compresses mobile camera captures client-side (~1600px max dimension, WebP with JPEG fallback)
 * so 4-8 MB photos upload in 1-2s on 4G without hurting OCR/RC readability.
 */
async function compressImageForUpload(file) {
  if (
    typeof window === 'undefined' ||
    !file?.type?.startsWith('image/') ||
    file.size <= COMPRESSION_THRESHOLD_BYTES
  ) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    }).finally(() => {
      URL.revokeObjectURL(objectUrl);
    });

    const { naturalWidth: origW, naturalHeight: origH } = img;
    if (!origW || !origH) return file;

    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const encode = (mime) =>
      new Promise((resolve) => canvas.toBlob(resolve, mime, COMPRESSION_QUALITY));

    let outBlob = await encode('image/webp');
    let outMime = 'image/webp';
    if (!outBlob || outBlob.type !== 'image/webp') {
      outBlob = await encode('image/jpeg');
      outMime = 'image/jpeg';
    }

    if (!outBlob || outBlob.size >= file.size) {
      return file;
    }

    const baseName = (file.name || 'capture').replace(/\.[^.]+$/, '');
    const ext = outMime === 'image/webp' ? 'webp' : 'jpg';
    return new File([outBlob], `${baseName}.${ext}`, {
      type: outMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

/**
 * Reusable Cloudflare R2 document uploader with camera/file support and inline preview.
 */
export default function DocumentUploader({
  vehicleId = '',
  documents = [],
  onChange,
  onDocTypeUploaded,
  docTypes = DEFAULT_DOC_TYPES,
  stage = 'GENERAL',
  compact = false,
}) {
  const [selectedDocType, setSelectedDocType] = useState(docTypes[0] || 'RC Book');
  const [isUploading, setIsUploading] = useState(false);
  const [deletingKey, setDeletingKey] = useState(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const handleFilesSelected = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before uploading documents.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      return;
    }

    setIsUploading(true);
    const uploadedBatch = [];

    try {
      for (const rawFile of files) {
        const file = await compressImageForUpload(rawFile);
        const body = new FormData();
        body.append('file', file);
        body.append('docType', selectedDocType);
        if (vehicleId) body.append('vehicleId', vehicleId);

        const res = await fetch('/api/uploads', {
          method: 'POST',
          body,
        });
        const data = await res.json();

        if (!res.ok || !data?.success) {
          toast.error(data?.error || `Failed to upload ${file.name}`);
          continue;
        }

        uploadedBatch.push({
          ...data.document,
          stage,
        });
      }

      if (uploadedBatch.length > 0) {
        const nextDocs = [...documents, ...uploadedBatch];
        onChange?.(nextDocs);
        if (onDocTypeUploaded) {
          onDocTypeUploaded(selectedDocType, uploadedBatch);
        }
        toast.success(
          `${uploadedBatch.length} ${selectedDocType} file${uploadedBatch.length > 1 ? 's' : ''} uploaded`
        );
      }
    } catch (err) {
      console.error('Document upload error:', err);
      toast.error('Upload failed. Please check your connection.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (cameraInputRef.current) {
        cameraInputRef.current.value = '';
      }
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
      const nextDocs = documents.filter((d) => d.fileKey !== doc.fileKey);
      onChange?.(nextDocs);
      toast.success('Document removed');
    } catch (err) {
      console.error('Remove upload error:', err);
      toast.error('Could not delete document');
    } finally {
      setDeletingKey(null);
    }
  };

  const formatSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className={`flex flex-col gap-3 ${compact ? 'text-xs' : ''}`}>
      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
        <select
          value={selectedDocType}
          onChange={(e) => setSelectedDocType(e.target.value)}
          disabled={isUploading}
          className="sm:w-44 p-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
        >
          {docTypes.map((dt) => (
            <option key={dt} value={dt}>
              {dt}
            </option>
          ))}
        </select>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFilesSelected}
          className="hidden"
        />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf"
          onChange={handleFilesSelected}
          className="hidden"
        />

        <div className="flex-1 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isUploading}
            onClick={() => cameraInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 font-bold text-xs transition-all disabled:opacity-60"
            title={`Open Rear Camera to snap ${selectedDocType}`}
          >
            {isUploading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Camera size={15} />
                <span>Snap Camera</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 hover:bg-indigo-100/80 text-indigo-700 font-bold text-xs transition-all disabled:opacity-60"
            title={`Upload image or PDF for ${selectedDocType}`}
          >
            {isUploading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Uploading...</span>
              </>
            ) : (
              <>
                <Upload size={14} />
                <span>Upload / PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {documents.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {documents.map((doc) => {
            const isPdf = (doc.mimeType || '').includes('pdf');
            const viewUrl =
              doc.viewUrl || `/api/uploads/file?key=${encodeURIComponent(doc.fileKey)}`;
            return (
              <div
                key={doc.fileKey}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-slate-200 shadow-2xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isPdf
                        ? 'bg-red-50 text-red-600 border border-red-100'
                        : 'bg-blue-50 text-blue-600 border border-blue-100'
                    }`}
                  >
                    {isPdf ? <FileText size={15} /> : <ImageIcon size={15} />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-800 truncate">
                      {doc.docType || 'Document'}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {doc.fileName} {doc.size ? `· ${formatSize(doc.size)}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={viewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="View Document"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                  >
                    <Eye size={14} />
                  </a>
                  <button
                    type="button"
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
                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                  >
                    <Share2 size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={deletingKey === doc.fileKey}
                    onClick={() => handleRemove(doc)}
                    title="Remove Document"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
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
