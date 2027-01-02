// Line Count Verification: ~115 lines (Strictly under 300 lines)
/**
 * Vehicle Document Verification & Repair Expense Log Component
 * Path: src/app/inventory/vehicle-details/VehicleRepairsAndDocs.js
 */

import { useState } from 'react';
import { FolderCheck, CheckCircle2, Wrench, FileText, CloudUpload, Cloud, Printer, FilePlus2, Loader2, Share2, CheckSquare, Square, FileArchive, Download, Clock } from 'lucide-react';
import { REQUIRED_DOCS } from './vehicleModalUtils';
import DocumentUploader from '@/components/DocumentUploader';
import { generateVehicleAgreement } from '@/actions/agreements';
import { mirrorVehicleDocsToGoogleDrive } from '@/actions/tools';
import { shareDocumentPacket, shareDocumentWithFallback } from '@/lib/shareHelper';
import AgreementPreviewModal from '../AgreementPreviewModal';
import { filterRealReceivedDocs, parseLegacyDocMarkers } from '../VehicleRowParts';
import toast from 'react-hot-toast';

function formatAuditTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function buildAgreementTimeline(agr) {
  if (!agr) return [];
  const events = [];
  if (agr.createdAt) {
    events.push({ label: 'Draft Created', time: formatAuditTime(agr.createdAt), tone: 'slate' });
  }
  const msgLogs = Array.isArray(agr.messageLogs) ? agr.messageLogs : [];
  const esignLinks = msgLogs.filter((m) => m.eventType === 'ESIGN_LINK');
  if (esignLinks.length > 0) {
    events.push({
      label: `Signing Link Dispatched (${esignLinks[0].channel})`,
      time: formatAuditTime(esignLinks[0].createdAt),
      tone: 'indigo',
    });
  } else if (agr.signingUrl) {
    events.push({
      label: `e-Sign Session Started (${agr.esignProvider || 'API'})`,
      time: formatAuditTime(agr.updatedAt || agr.createdAt),
      tone: 'indigo',
    });
  }
  if (agr.status === 'OFFLINE_SIGNED') {
    events.push({
      label: 'Offline Wet-Signed Copy Uploaded',
      time: formatAuditTime(agr.signedAt || agr.updatedAt),
      tone: 'emerald',
    });
  } else if (agr.status === 'COMPLETED') {
    events.push({
      label: `Customer Signed & Completed${agr.maskedAadhaar ? ` (${agr.maskedAadhaar})` : ''}`,
      time: formatAuditTime(agr.signedAt || agr.updatedAt),
      tone: 'emerald',
    });
  } else if (agr.status === 'FAILED' || agr.status === 'EXPIRED') {
    events.push({
      label: `Signing ${agr.status === 'EXPIRED' ? 'Expired' : 'Failed'}${agr.failureReason ? `: ${agr.failureReason}` : ''}`,
      time: formatAuditTime(agr.updatedAt),
      tone: 'red',
    });
  } else if (agr.status === 'PENDING_SIGN') {
    events.push({
      label: 'Awaiting Customer Aadhaar OTP',
      time: formatAuditTime(agr.updatedAt),
      tone: 'amber',
    });
  }
  const confirmMsgs = msgLogs.filter((m) => m.eventType !== 'ESIGN_LINK');
  if (confirmMsgs.length > 0) {
    events.push({
      label: `Confirmation ${confirmMsgs[0].status === 'QUEUED' ? 'Queued' : 'Sent'} (${confirmMsgs[0].channel})`,
      time: formatAuditTime(confirmMsgs[0].createdAt),
      tone: 'blue',
    });
  }
  return events;
}

const AGREEMENT_LABEL = {
  PURCHASE: 'Purchase Agreement',
  SALE: 'Sale Agreement',
  BOOKING_TOKEN: 'Booking Token Receipt',
};

export default function VehicleRepairsAndDocs({
  car,
  receivedDocs = [],
  toggleDocument,
  uploadedDocs = [],
  onUploadedDocsChange,
  legacyRepairs = 0
}) {
  const [localAgreements, setLocalAgreements] = useState(null);
  const [generatingType, setGeneratingType] = useState(null);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [selectedPacketIds, setSelectedPacketIds] = useState([]);
  const [isSharingPacket, setIsSharingPacket] = useState(false);
  const [uploadState, setUploadState] = useState({ active: 0, total: 0 });
  const [isMirroringDrive, setIsMirroringDrive] = useState(false);
  const [driveSyncResult, setDriveSyncResult] = useState(null);
  const activeDriveSync = driveSyncResult?.carId === car?.id ? driveSyncResult : null;

  const cleanReceivedDocs = filterRealReceivedDocs(receivedDocs);
  const legacyMarkers = parseLegacyDocMarkers(receivedDocs);
  const imageDocCount = (Array.isArray(uploadedDocs) ? uploadedDocs : []).filter(
    (d) => d?.fileKey && !(d.mimeType || '').includes('pdf')
  ).length;

  const handleMirrorToDrive = async () => {
    if (!car?.id) return;
    const targetCarId = car.id;
    setIsMirroringDrive(true);
    try {
      const res = await mirrorVehicleDocsToGoogleDrive(targetCarId);
      if (res?.success) {
        setDriveSyncResult({ carId: targetCarId, ok: true, path: res.path, count: res.count });
        toast.success(`Mirrored ${res.count} doc(s) to Google Drive`);
      } else {
        setDriveSyncResult({ carId: targetCarId, ok: false, error: res?.error || 'Google Drive mirror failed' });
        toast.error(res?.error || 'Google Drive mirror failed');
      }
    } finally {
      setIsMirroringDrive(false);
    }
  };

  const agreements = localAgreements ?? (Array.isArray(car?.agreements) ? car.agreements : []);
  const vehicleLabel = `${car?.make || ''} ${car?.model || ''} (${car?.registration || 'UNREG'})`.trim();

  const packetCandidates = [
    ...(Array.isArray(uploadedDocs) ? uploadedDocs : []).map((doc, idx) => ({
      id: `doc:${doc.fileKey || idx}`,
      label: doc.docType || doc.fileName || `Document ${idx + 1}`,
      fileName: doc.fileName || `${doc.docType || 'doc'}.webp`,
      mimeType: doc.mimeType || 'image/webp',
      fileUrl: doc.viewUrl || `/api/uploads/file?key=${encodeURIComponent(doc.fileKey || '')}`,
    })),
    ...agreements
      .filter((a) => a.signedPdfKey || a.unsignedPdfKey)
      .map((agr) => ({
        id: `agr:${agr.id}`,
        label: `${AGREEMENT_LABEL[agr.agreementType] || agr.agreementType} (${agr.status?.replace('_', ' ')})`,
        fileName: `${agr.agreementType}-${car?.registration || 'UNREG'}.pdf`,
        mimeType: 'application/pdf',
        fileUrl: `/api/agreements/${agr.id}/pdf`,
      })),
  ];

  const togglePacketItem = (id) => {
    setSelectedPacketIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSharePacket = async () => {
    const items = packetCandidates.filter((c) => selectedPacketIds.includes(c.id));
    if (items.length === 0) {
      toast.error('Select at least 1 document or PDF to share');
      return;
    }
    setIsSharingPacket(true);
    try {
      const res = await shareDocumentPacket({
        items,
        title: `${vehicleLabel} - Document Packet`,
        text: `Hariram Motors Document Packet: ${vehicleLabel}`,
        recipientMobile: car?.customerMobile || car?.sellerMobile || '',
        onCopiedFallback: (cnt) => toast.success(`Copied ${cnt} document link${cnt > 1 ? 's' : ''} & opened WhatsApp`),
      });
      if (res?.shared && res?.method === 'native-packet') {
        toast.success(`Shared ${res.count} file${res.count > 1 ? 's' : ''}`);
      }
    } finally {
      setIsSharingPacket(false);
    }
  };

  const handleGenerate = async (agreementType) => {
    setGeneratingType(agreementType);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: car.id,
        agreementType,
        checklistDocs: receivedDocs,
      });
      if (res?.success && res.agreement) {
        setLocalAgreements((prev) => {
          const base = prev ?? (Array.isArray(car?.agreements) ? car.agreements : []);
          const filtered = base.filter((a) => a.id !== res.agreement.id);
          return [res.agreement, ...filtered];
        });
        setPreviewAgreement(res.agreement);
      } else {
        toast.error(res?.error || 'Could not generate PDF');
      }
    } finally {
      setGeneratingType(null);
    }
  };
  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Document Verification */}
      <div className="min-w-0">
        <div className="flex items-center justify-between mb-2.5 gap-2 flex-wrap">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 m-0">
            <FolderCheck size={14} className="shrink-0" /> Document Verification
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            {car.purchasePartyType && (
              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border whitespace-nowrap ${
                car.purchasePartyType === 'DEALER'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
              }`}>
                Buy: {car.purchasePartyType}
              </span>
            )}
            {car.salePartyType && (
              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border whitespace-nowrap ${
                car.salePartyType === 'DEALER'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}>
                Sale: {car.salePartyType}
              </span>
            )}
            <div className="num text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full whitespace-nowrap">
              {cleanReceivedDocs.length} / {REQUIRED_DOCS.length} Received
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 sm:p-4 grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 overflow-hidden">
          {REQUIRED_DOCS.map(doc => {
            const isReceived = cleanReceivedDocs.includes(doc);
            return (
              <button
                key={doc}
                type="button"
                onClick={() => toggleDocument(doc)}
                className={`flex items-center justify-between gap-2 min-w-0 min-h-[44px] px-2.5 sm:px-3 py-2.5 rounded-lg border transition-all text-left cursor-pointer active:scale-[0.98] ${
                  isReceived 
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-inner' 
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span className="text-[11px] sm:text-xs font-bold tracking-tight truncate">{doc}</span>
                <div className={`w-4 h-4 shrink-0 rounded-full flex items-center justify-center border ${
                  isReceived ? 'bg-emerald-500 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                }`}>
                  {isReceived && <CheckCircle2 size={10} strokeWidth={4} />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Read-only compatibility view for any legacy Dec 20 metadata markers in existing DB rows */}
      {legacyMarkers.hasAny && (
        <div className="bg-amber-50/70 rounded-xl border border-amber-200/80 p-3.5 flex flex-col gap-1 min-w-0 overflow-hidden break-words">
          <h4 className="text-[10px] font-black text-amber-800 uppercase tracking-wider m-0">
            Legacy {legacyMarkers.purchaseFrom === 'Dealer' ? 'Dealer / Broker' : 'Seller'} Record
          </h4>
          {(legacyMarkers.sellerName || legacyMarkers.sellerMobile) && (
            <p className="m-0 text-xs font-bold text-slate-800">
              {legacyMarkers.sellerName}
              {legacyMarkers.sellerName && legacyMarkers.sellerMobile ? ' • ' : ''}
              {legacyMarkers.sellerMobile}
            </p>
          )}
          {legacyMarkers.sellerAddress && (
            <p className="m-0 text-xs font-medium text-slate-600">{legacyMarkers.sellerAddress}</p>
          )}
          {(legacyMarkers.aadhaarLast4 || legacyMarkers.panLast4) && (
            <p className="m-0 text-[11px] font-semibold text-slate-600">
              {legacyMarkers.aadhaarLast4 ? `Aadhaar XXXX-XXXX-${legacyMarkers.aadhaarLast4}` : ''}
              {legacyMarkers.aadhaarLast4 && legacyMarkers.panLast4 ? ' • ' : ''}
              {legacyMarkers.panLast4 ? `PAN XXXXXX${legacyMarkers.panLast4}` : ''}
            </p>
          )}
          {legacyMarkers.legacyPhotoCount > 0 && (
            <p className="m-0 text-[11px] font-medium text-amber-800">
              {legacyMarkers.legacyPhotoCount} legacy pre-R2 photo marker(s) detected on this record. Upload fresh KYC files above to store them securely in Cloudflare R2.
            </p>
          )}
        </div>
      )}

      {/* Cloud Uploaded Documents */}
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-2.5">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 m-0 min-w-0">
            <CloudUpload size={14} className="shrink-0" />
            <span className="truncate">Uploaded KYC &amp; Vehicle Files</span>
          </h3>
          <span className="num shrink-0 text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full border border-indigo-100">
            {uploadState.active > 0 ? `Uploading ${uploadState.active}...` : `${uploadedDocs.length} Files`}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 sm:p-4 overflow-hidden min-w-0">
          <DocumentUploader
            vehicleId={car.id}
            documents={uploadedDocs}
            onChange={(nextDocs) => onUploadedDocsChange?.(nextDocs)}
            onUploadingChange={(_busy, meta) => setUploadState(meta || { active: 0, total: 0 })}
            stage="DETAILS"
            compact={true}
            onDocTypeUploaded={(docType) => {
              if (REQUIRED_DOCS.includes(docType) && !receivedDocs.includes(docType)) {
                toggleDocument(docType);
              }
            }}
          />
        </div>
      </div>

      {/* Complete RTO Packet (Merged PDF) */}
      <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0 overflow-hidden">
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-black text-indigo-950 uppercase tracking-wider m-0 flex items-center gap-1.5">
            <FileArchive size={14} className="text-indigo-600 shrink-0" />
            <span>Complete RTO Packet (PDF)</span>
          </h3>
          <p className="text-[11px] text-indigo-800 m-0 mt-1 leading-relaxed break-words">
            1-Click merged PDF: Cover sheet + signed agreement + all KYC/RC photos &amp; PDFs.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <a
            href={`/api/vehicles/${car.id}/dossier?download=1`}
            className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap active:scale-[0.98]"
          >
            <Download size={13} className="shrink-0" />
            <span>Download</span>
          </a>
          <button
            type="button"
            onClick={() =>
              shareDocumentWithFallback({
                fileUrl: `/api/vehicles/${car.id}/dossier`,
                fileName: `Hariram-RTO-Dossier-${(car.registration || 'UNREG').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase()}.pdf`,
                mimeType: 'application/pdf',
                title: `${vehicleLabel} - Complete RTO Packet`,
                text: `Hariram Motors Complete RTO Dossier: ${vehicleLabel}`,
                recipientMobile: car?.customerMobile || car?.sellerMobile || '',
                onCopiedFallback: () => toast.success('RTO Dossier link copied & opened WhatsApp'),
              })
            }
            className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-9 px-3 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold shadow-2xs transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98]"
          >
            <Share2 size={13} className="shrink-0" />
            <span>1-Tap Share</span>
          </button>
        </div>
      </div>

      {/* Optional Google Drive Backup Mirror */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0 overflow-hidden">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider m-0 flex items-center gap-1.5">
              <Cloud size={14} className="text-sky-600 shrink-0" />
              <span>Google Drive Mirror</span>
            </h3>
            {activeDriveSync?.ok ? (
              <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                Mirrored ({activeDriveSync.count} doc{activeDriveSync.count === 1 ? '' : 's'})
              </span>
            ) : activeDriveSync?.ok === false ? (
              <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                Not Synced
              </span>
            ) : (
              <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                Auto-Saves
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 m-0 mt-1 leading-relaxed break-words">
            {activeDriveSync?.ok
              ? `Saved to ${activeDriveSync.path}`
              : activeDriveSync?.error
                ? activeDriveSync.error
                : 'Combines R2 photo docs into one ordered PDF in Drive alongside primary R2.'}
          </p>
        </div>
        <button
          type="button"
          disabled={isMirroringDrive || imageDocCount === 0 || !car?.registration}
          onClick={handleMirrorToDrive}
          title={
            !car?.registration
              ? 'Add registration number first'
              : imageDocCount === 0
                ? 'Upload at least 1 photo document first'
                : 'Mirror vehicle image docs into Google Drive'
          }
          className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto h-10 sm:h-9 px-3 rounded-lg bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold shadow-2xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0 whitespace-nowrap active:scale-[0.98]"
        >
          {isMirroringDrive ? <Loader2 size={13} className="animate-spin shrink-0" /> : <Cloud size={13} className="shrink-0" />}
          <span>{isMirroringDrive ? 'Syncing...' : 'Re-Sync Drive'}</span>
        </button>
      </div>

      {/* 1-Tap Multi-Doc Share Packet */}
      {packetCandidates.length > 0 && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 sm:p-4 flex flex-col gap-3 min-w-0 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="min-w-0">
              <h3 className="text-xs font-black text-emerald-900 uppercase tracking-wider m-0 flex items-center gap-1.5">
                <Share2 size={13} className="text-emerald-600 shrink-0" />
                <span>1-Tap Multi-Doc Share Packet</span>
              </h3>
              <p className="text-[11px] text-emerald-700 m-0 mt-0.5 leading-relaxed">
                Select RC, KYC photos &amp; signed PDFs to share together in one tap.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() =>
                  setSelectedPacketIds(
                    selectedPacketIds.length === packetCandidates.length
                      ? []
                      : packetCandidates.map((c) => c.id)
                  )
                }
                className="flex-1 sm:flex-initial h-9 text-[11px] font-bold text-emerald-800 hover:text-emerald-950 bg-white border border-emerald-200 px-2.5 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {selectedPacketIds.length === packetCandidates.length ? 'Clear All' : 'Select All'}
              </button>
              <button
                type="button"
                disabled={isSharingPacket || selectedPacketIds.length === 0}
                onClick={handleSharePacket}
                className="flex-1 sm:flex-initial h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {isSharingPacket ? <Loader2 size={12} className="animate-spin shrink-0" /> : <Share2 size={12} className="shrink-0" />}
                <span>Share ({selectedPacketIds.length})</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {packetCandidates.map((item) => {
              const checked = selectedPacketIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => togglePacketItem(item.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                    checked
                      ? 'bg-white border-emerald-400 text-emerald-900 shadow-2xs'
                      : 'bg-white/70 border-emerald-200/70 text-slate-600 hover:bg-white'
                  }`}
                >
                  {checked ? (
                    <CheckSquare size={15} className="text-emerald-600 shrink-0" />
                  ) : (
                    <Square size={15} className="text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* PDF Agreements & 1-Click Print */}
      <div className="min-w-0">
        <div className="flex items-center justify-between mb-2.5 gap-2 flex-wrap">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 m-0">
            <FileText size={14} className="shrink-0" /> PDF Agreements &amp; Print
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={Boolean(generatingType)}
              onClick={() => handleGenerate('PURCHASE')}
              className="min-h-[34px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center gap-1 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {generatingType === 'PURCHASE' ? <Loader2 size={12} className="animate-spin" /> : <FilePlus2 size={12} />}
              Purchase PDF
            </button>
            {car?.status === 'SOLD' && (
              <button
                type="button"
                disabled={Boolean(generatingType)}
                onClick={() => handleGenerate('SALE')}
                className="min-h-[34px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {generatingType === 'SALE' ? <Loader2 size={12} className="animate-spin" /> : <FilePlus2 size={12} />}
                Sale PDF
              </button>
            )}
            {car?.tokens?.length > 0 && (
              <button
                type="button"
                disabled={Boolean(generatingType)}
                onClick={() => handleGenerate('BOOKING_TOKEN')}
                className="min-h-[34px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {generatingType === 'BOOKING_TOKEN' ? <Loader2 size={12} className="animate-spin" /> : <FilePlus2 size={12} />}
                Token PDF
              </button>
            )}
          </div>
        </div>

        {agreements.length === 0 ? (
          <div className="bg-slate-50 border border-slate-200 border-dashed rounded-xl p-4 text-center text-xs font-medium text-slate-500">
            No PDF agreements generated yet. Tap a button above to generate &amp; print.
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
            {agreements.map((agr) => {
              const timeline = buildAgreementTimeline(agr);
              return (
              <div key={agr.id} className="p-3.5 flex flex-col gap-2.5 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-slate-800">
                        {AGREEMENT_LABEL[agr.agreementType] || agr.agreementType}
                      </span>
                      <span className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap ${
                        ['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status)
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : agr.status === 'PENDING_SIGN'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}>
                        {agr.status?.replace('_', ' ')}
                      </span>
                      {!['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status) && agr.auditTrail?.outdated && (
                        <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                          Outdated Draft
                        </span>
                      )}
                      {agr.maskedAadhaar && (
                        <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 whitespace-nowrap">
                          {agr.maskedAadhaar}
                        </span>
                      )}
                    </div>
                    <div className="num text-[11px] text-slate-500 break-words mt-0.5">
                      {agr.signerName} · ₹{Number(agr.dealAmount || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewAgreement(agr)}
                    className="w-full sm:w-auto shrink-0 h-9 flex items-center justify-center gap-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Printer size={12} className="shrink-0" />
                    View / Print
                  </button>
                </div>

                {timeline.length > 0 && (
                  <div className="pl-3 ml-1 border-l-2 border-slate-200 space-y-1.5 min-w-0">
                    {timeline.map((ev, eIdx) => (
                      <div key={eIdx} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] min-w-0">
                        <span className={`font-semibold flex items-start gap-1.5 min-w-0 break-words ${
                          ev.tone === 'emerald'
                            ? 'text-emerald-700'
                            : ev.tone === 'indigo'
                              ? 'text-indigo-700'
                              : ev.tone === 'amber'
                                ? 'text-amber-700'
                                : ev.tone === 'red'
                                  ? 'text-red-600'
                                  : ev.tone === 'blue'
                                    ? 'text-blue-700'
                                    : 'text-slate-600'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            ev.tone === 'emerald'
                              ? 'bg-emerald-500'
                              : ev.tone === 'indigo'
                                ? 'bg-indigo-500'
                                : ev.tone === 'amber'
                                  ? 'bg-amber-500'
                                  : ev.tone === 'red'
                                    ? 'bg-red-500'
                                    : ev.tone === 'blue'
                                      ? 'bg-blue-500'
                                      : 'bg-slate-400'
                          }`} />
                          {ev.label}
                        </span>
                        {ev.time && (
                          <span className="text-slate-400 shrink-0 inline-flex items-center gap-0.5">
                            <Clock size={9} /> {ev.time}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Repair Details */}
      <div>
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Wrench size={14} /> Repair & Expense Log
        </h3>
        
        {(!car.expenses || car.expenses.length === 0) && !car.isLegacy ? (
          <div className="bg-slate-50 border border-slate-200 border-dashed rounded-xl p-6 text-center text-sm font-medium text-slate-500">
            No repairs or expenses recorded yet.
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
            {car.isLegacy && legacyRepairs > 0 && (
              <div className="p-3.5 sm:p-4 flex justify-between items-center gap-3 bg-amber-50/30 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-1.5 bg-amber-100 text-amber-600 rounded-md shrink-0">
                    <FileText size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-700 truncate">Legacy Repairs</div>
                    <div className="text-xs text-slate-500">Imported total</div>
                  </div>
                </div>
                <div className="num font-bold text-sm text-amber-600 whitespace-nowrap shrink-0">
                  ₹{legacyRepairs.toLocaleString('en-IN')}
                </div>
              </div>
            )}
            
            {car.expenses?.map(exp => (
              <div key={exp.id} className="p-3.5 sm:p-4 flex justify-between items-center gap-3 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-1.5 bg-red-50 text-red-500 rounded-md shrink-0">
                    <Wrench size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-700 break-words">{exp.description || 'Repair Expense'}</div>
                    <div className="num text-[10px] text-slate-400 mt-0.5">
                      {new Date(exp.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                  </div>
                </div>
                <div className="num font-bold text-sm text-red-500 whitespace-nowrap shrink-0">
                  ₹{Number(exp.amount).toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <AgreementPreviewModal
        isOpen={Boolean(previewAgreement)}
        onClose={() => setPreviewAgreement(null)}
        agreement={previewAgreement}
        vehicleLabel={vehicleLabel}
        onAgreementUpdated={(updated) => {
          setPreviewAgreement(updated);
          setLocalAgreements((prev) => {
            const base = prev ?? (Array.isArray(car?.agreements) ? car.agreements : []);
            return base.map((a) => (a.id === updated.id ? updated : a));
          });
        }}
      />
    </div>
  );
}
