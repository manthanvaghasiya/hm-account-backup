'use client';

import { useRef, useState } from 'react';
import { Camera, Loader2, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { extractAddressFromDocument } from '@/lib/addressOcr';

/**
 * Compact 1-tap button that extracts a customer's postal address from an
 * Aadhaar Back / RC Back photo on-device (Tesseract.js WASM — zero server upload,
 * zero Aadhaar number saved). Also accepts optional `existingDocs` to pull the
 * address straight from an already-uploaded KYC/RC photo with zero re-snapping.
 */
export default function AddressScanButton({
  onAddressCaptured,
  existingDocs = [],
  compact = false,
  disabled = false,
}) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const handleScanSource = async (source, label) => {
    setBusy(true);
    const toastId = toast.loading(`Reading address from ${label}...`);
    try {
      const result = await extractAddressFromDocument(source);
      if (result?.address) {
        onAddressCaptured?.(result.address, label);
        toast.success(
          result.hasPin
            ? 'Address captured! Please check & save.'
            : 'Address captured — please verify spelling & city.',
          { id: toastId, duration: 3500 }
        );
      } else {
        toast.error('Could not read address clearly. Try Aadhaar Back in good light or type manually.', {
          id: toastId,
          duration: 4000,
        });
      }
    } catch (err) {
      toast.error(err?.message || 'Address scan failed. Please type manually.', {
        id: toastId,
        duration: 4000,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    if (!(file.type || '').startsWith('image/')) {
      toast.error('Please pick a photo (JPG / PNG / WebP) of Aadhaar Back or RC Back.');
      return;
    }
    await handleScanSource(file, 'photo');
  };

  const preferredDoc = existingDocs.find((d) => d?.fileKey);

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
      {preferredDoc && (
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() =>
            handleScanSource(
              `/api/uploads/file?key=${encodeURIComponent(preferredDoc.fileKey)}`,
              preferredDoc.docType || 'uploaded doc'
            )
          }
          className={`inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold transition-colors disabled:opacity-60 cursor-pointer ${
            compact ? 'px-2 py-0.5 text-[9.5px]' : 'px-2.5 py-1 text-[10.5px]'
          }`}
          title={`Auto-fill address from uploaded ${preferredDoc.docType}`}
        >
          {busy ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
          <span>Use {preferredDoc.docType}</span>
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        className={`inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold transition-colors disabled:opacity-60 cursor-pointer ${
          compact ? 'px-2 py-0.5 text-[9.5px]' : 'px-2.5 py-1 text-[10.5px]'
        }`}
        title="Scan address from Aadhaar Back or RC photo (no ID number saved)"
      >
        {busy ? <Loader2 size={11} className="animate-spin" /> : <Camera size={11} />}
        <span>{busy ? 'Scanning…' : 'Scan Address'}</span>
      </button>
    </div>
  );
}
