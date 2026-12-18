'use client';

import { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  Download,
  ExternalLink,
  FileCheck2,
  ShieldCheck,
  RefreshCw,
  Fingerprint,
  Send,
  Upload,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Copy,
  Share2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { shareDocumentWithFallback } from '@/lib/shareHelper';
import {
  generateVehicleAgreement,
  initiateInAppEsign,
  getAgreementStatus,
  sendEsignLinkToCustomer,
  saveOfflineSignedAgreement,
  sendDealConfirmationNotification,
} from '@/actions/agreements';

const TYPE_LABELS = {
  PURCHASE: 'Vehicle Purchase Agreement',
  SALE: 'Vehicle Sale & Delivery Agreement',
  BOOKING_TOKEN: 'Advance Booking Token Receipt',
};

const STATUS_BADGES = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  PENDING_SIGN: 'bg-amber-50 text-amber-700 border-amber-200',
  CUSTOMER_SIGNED: 'bg-blue-50 text-blue-700 border-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OFFLINE_SIGNED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  EXPIRED: 'bg-slate-100 text-slate-500 border-slate-200',
};

export default function AgreementPreviewModal({
  isOpen,
  onClose,
  agreement,
  vehicleLabel = '',
  onAgreementUpdated,
}) {
  const iframeRef = useRef(null);
  const offlineInputRef = useRef(null);

  const [viewMode, setViewMode] = useState('PDF'); // 'PDF' | 'SIGN'
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isStartingEsign, setIsStartingEsign] = useState(false);
  const [isSendingLink, setIsSendingLink] = useState(false);
  const [isUploadingOffline, setIsUploadingOffline] = useState(false);
  const [isSendingConfirm, setIsSendingConfirm] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [cacheBust, setCacheBust] = useState(0);

  const agreementId = agreement?.id;
  const agreementStatus = agreement?.status;
  const isSigned = ['COMPLETED', 'OFFLINE_SIGNED'].includes(agreementStatus);

  // Listen for postMessage from in-app embedded e-Sign iframe
  useEffect(() => {
    if (!isOpen || !agreementId) return;
    const handleMessage = async (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'HARIRAM_ESIGN_DONE' && event.data?.agreementId === agreementId) {
        const res = await getAgreementStatus(agreementId);
        if (res?.success && res.agreement) {
          onAgreementUpdated?.(res.agreement);
          setCacheBust((c) => c + 1);
          setViewMode('PDF');
          toast.success('Aadhaar e-Sign completed! Signed PDF ready to print.');
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, agreementId, onAgreementUpdated]);

  // Poll agreement status while awaiting customer Aadhaar OTP (and re-poll immediately when tab regains visibility/focus)
  useEffect(() => {
    if (!isOpen || !agreementId || agreementStatus !== 'PENDING_SIGN') return;
    let active = true;
    const pollStatus = async () => {
      if (!active) return;
      try {
        const res = await getAgreementStatus(agreementId);
        if (res?.success && res.agreement && res.agreement.status !== 'PENDING_SIGN') {
          onAgreementUpdated?.(res.agreement);
          if (['COMPLETED', 'OFFLINE_SIGNED'].includes(res.agreement.status)) {
            setCacheBust((c) => c + 1);
            setViewMode('PDF');
            toast.success('Customer signed! Final PDF archived & ready to print.');
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') pollStatus();
    };
    const interval = setInterval(pollStatus, 3000);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', pollStatus);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', pollStatus);
    };
  }, [isOpen, agreementId, agreementStatus, onAgreementUpdated]);

  if (!isOpen || !agreement || typeof document === 'undefined') return null;

  const pdfUrl = `/api/agreements/${agreement.id}/pdf?v=${cacheBust}`;
  const label = TYPE_LABELS[agreement.agreementType] || 'Vehicle Agreement';
  const badgeClass = STATUS_BADGES[agreement.status] || STATUS_BADGES.DRAFT;
  const isCustomerDeal = agreement.partyType !== 'DEALER';

  const handlePrint = async () => {
    setIsPrinting(true);
    try {
      // Fetch via same-origin API stream as a local Blob so printing works cleanly without cross-origin R2 issues
      const res = await fetch(pdfUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Failed to fetch PDF (${res.status})`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);

      const printFrame = document.createElement('iframe');
      printFrame.style.position = 'fixed';
      printFrame.style.right = '0';
      printFrame.style.bottom = '0';
      printFrame.style.width = '0';
      printFrame.style.height = '0';
      printFrame.style.border = '0';
      printFrame.src = blobUrl;

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        setTimeout(() => {
          try {
            printFrame.remove();
          } catch {}
          URL.revokeObjectURL(blobUrl);
        }, 60_000);
      };

      printFrame.onload = () => {
        try {
          const win = printFrame.contentWindow;
          if (win && typeof win.print === 'function') {
            win.focus();
            win.print();
            cleanup();
            return;
          }
        } catch {
          // Fall through to same-origin blob tab for strict mobile browsers
        }
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
        cleanup();
      };

      printFrame.onerror = () => {
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
        cleanup();
      };

      document.body.appendChild(printFrame);
    } catch {
      window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleRefreshPdf = async () => {
    setIsRegenerating(true);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: agreement.vehicleId,
        tokenId: agreement.tokenId,
        agreementType: agreement.agreementType,
        forceRegenerate: true,
      });
      if (res?.success && res.agreement) {
        setCacheBust((c) => c + 1);
        onAgreementUpdated?.(res.agreement);
        toast.success('Agreement PDF refreshed');
      } else {
        toast.error(res?.error || 'Could not refresh PDF');
      }
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleStartInAppEsign = async () => {
    setIsStartingEsign(true);
    try {
      const res = await initiateInAppEsign({ agreementId: agreement.id });
      if (res?.success && res.agreement) {
        onAgreementUpdated?.(res.agreement);
        setViewMode('SIGN');
      } else {
        toast.error(res?.error || 'Failed to start Aadhaar e-Sign');
      }
    } finally {
      setIsStartingEsign(false);
    }
  };

  const handleSendLink = async (channel) => {
    setIsSendingLink(true);
    try {
      const res = await sendEsignLinkToCustomer({
        agreementId: agreement.id,
        channel,
      });
      if (res?.agreement) {
        onAgreementUpdated?.(res.agreement);
      }
      if (res?.success && !res?.isMock) {
        toast.success(`Signing link sent via ${channel}!`);
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success(`Opened ${channel} with signing link`);
      } else if (res?.signingUrl && navigator?.clipboard) {
        await navigator.clipboard.writeText(res.signingUrl);
        toast.success('Signing link copied! Share with customer on phone.');
      } else {
        toast.error(res?.error || 'Could not send signing link');
      }
    } finally {
      setIsSendingLink(false);
    }
  };

  const handleCopySigningUrl = async () => {
    let url = agreement.signingUrl;
    if (!url) {
      const res = await initiateInAppEsign({ agreementId: agreement.id });
      if (res?.success && res.agreement) {
        onAgreementUpdated?.(res.agreement);
        url = res.signingUrl;
      }
    }
    if (url && navigator?.clipboard) {
      await navigator.clipboard.writeText(url);
      toast.success('In-App e-Sign link copied');
    }
  };

  const handleOfflineUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingOffline(true);
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('vehicleId', agreement.vehicleId);
      body.append('docType', `${agreement.agreementType}-Offline-Signed`);

      const upRes = await fetch('/api/uploads', { method: 'POST', body });
      const upData = await upRes.json();
      if (!upRes.ok || !upData?.success) {
        toast.error(upData?.error || 'Upload failed');
        return;
      }

      const saveRes = await saveOfflineSignedAgreement({
        agreementId: agreement.id,
        signedFileKey: upData.document.fileKey,
      });
      if (saveRes?.success && saveRes.agreement) {
        onAgreementUpdated?.(saveRes.agreement);
        setCacheBust((c) => c + 1);
        setViewMode('PDF');
        toast.success('Offline signed copy attached & archived!');
      } else {
        toast.error(saveRes?.error || 'Could not save offline signed agreement');
      }
    } finally {
      setIsUploadingOffline(false);
      if (offlineInputRef.current) offlineInputRef.current.value = '';
    }
  };

  const handleSendConfirmation = async (channel) => {
    setIsSendingConfirm(true);
    try {
      const res = await sendDealConfirmationNotification({
        agreementId: agreement.id,
        channel,
      });
      if (res?.success && !res?.isMock) {
        toast.success(`Confirmation sent via ${channel}`);
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
      } else {
        toast.error(res?.error || 'Could not send confirmation');
      }
    } finally {
      setIsSendingConfirm(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100005] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-4xl h-[93vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <FileCheck2 size={18} className="text-indigo-600 shrink-0" />
              <h2 className="text-base sm:text-lg font-black text-slate-900 m-0 truncate">
                {label}
              </h2>
              <span
                className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${badgeClass}`}
              >
                {agreement.status?.replace('_', ' ')}
              </span>
              {agreement.maskedAadhaar && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Aadhaar {agreement.maskedAadhaar}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 font-medium mt-0.5 truncate">
              {vehicleLabel ? `${vehicleLabel} · ` : ''}
              {agreement.signerName}
              {agreement.signerMobile ? ` (${agreement.signerMobile})` : ''} · ₹
              {Number(agreement.dealAmount || 0).toLocaleString('en-IN')}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Outdated Draft Banner */}
        {!isSigned && agreement.auditTrail?.outdated && (
          <div className="px-4 sm:px-6 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 flex-wrap shrink-0">
            <span className="text-xs font-bold text-amber-800">
              Outdated Draft: {agreement.auditTrail?.outdatedReason || 'Deal details or checklist changed since this PDF was created.'}
            </span>
            <button
              type="button"
              disabled={isRegenerating}
              onClick={handleRefreshPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
            >
              <RefreshCw size={12} className={isRegenerating ? 'animate-spin' : ''} />
              <span>Regenerate Agreement PDF</span>
            </button>
          </div>
        )}

        {/* e-Sign & Action Toolbar */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {isCustomerDeal && !isSigned && (
              <>
                <button
                  type="button"
                  disabled={isStartingEsign}
                  onClick={handleStartInAppEsign}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-60"
                >
                  {isStartingEsign ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Fingerprint size={14} />
                  )}
                  <span>
                    {agreement.signingUrl ? 'Open In-App e-Sign' : 'Start In-App Aadhaar e-Sign'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSendingLink}
                  onClick={() => handleSendLink('WHATSAPP')}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-green-50 hover:bg-green-100 text-green-800 border border-green-200 text-xs font-bold transition-colors disabled:opacity-60"
                >
                  <Send size={13} />
                  <span>Phone Deal: WhatsApp</span>
                </button>

                {agreement.signingUrl && (
                  <a
                    href={agreement.signingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold transition-colors"
                    title="Open e-Sign in Fullscreen / New Tab (Recommended if mobile browser blocks iframe)"
                  >
                    <ExternalLink size={13} />
                    <span>Open Fullscreen</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleCopySigningUrl}
                  title="Copy In-App Signing Link"
                  className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
                >
                  <Copy size={13} />
                  <span>Copy Link</span>
                </button>

                <input
                  ref={offlineInputRef}
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleOfflineUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingOffline}
                  onClick={() => offlineInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition-colors disabled:opacity-60"
                >
                  {isUploadingOffline ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Upload size={13} />
                  )}
                  <span>Offline Wet-Sign</span>
                </button>
              </>
            )}

            <button
              type="button"
              disabled={isPrinting}
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-60"
            >
              {isPrinting ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
              <span>{isPrinting ? 'Preparing...' : '1-Click Print'}</span>
            </button>

            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
            >
              <ExternalLink size={14} />
              <span>Open PDF</span>
            </a>

            <a
              href={`${pdfUrl}&download=1`}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
            >
              <Download size={14} />
              <span>Download</span>
            </a>

            <button
              type="button"
              onClick={() =>
                shareDocumentWithFallback({
                  fileUrl: pdfUrl,
                  fileName: `${agreement.agreementType}-${agreement.id}.pdf`,
                  mimeType: 'application/pdf',
                  title: `${label} - Hariram Motors`,
                  text: `Hariram Motors ${label}${vehicleLabel ? ` (${vehicleLabel})` : ''}`,
                  recipientMobile: agreement.signerMobile || '',
                  onCopiedFallback: () => toast.success('PDF share link copied'),
                })
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors"
            >
              <Share2 size={14} />
              <span>Share</span>
            </button>

            {agreement.signerMobile && (
              <button
                type="button"
                disabled={isSendingConfirm}
                onClick={() => handleSendConfirmation('SMS')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-colors disabled:opacity-60"
              >
                <MessageSquare size={13} />
                <span>Send SMS</span>
              </button>
            )}

            {!isSigned && (
              <button
                type="button"
                disabled={isRegenerating}
                onClick={handleRefreshPdf}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors disabled:opacity-60"
              >
                <RefreshCw size={13} className={isRegenerating ? 'animate-spin' : ''} />
                <span>Refresh Draft</span>
              </button>
            )}
          </div>

          {/* View Switcher / Status Indicator */}
          <div className="flex items-center gap-2">
            {agreement.signingUrl && !isSigned && (
              <div className="flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setViewMode('PDF')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    viewMode === 'PDF' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('SIGN')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    viewMode === 'SIGN' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  e-Sign Screen
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
              {isSigned ? (
                <>
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  <span className="text-emerald-700">Signed &amp; Archived in R2</span>
                </>
              ) : agreement.status === 'PENDING_SIGN' ? (
                <>
                  <Loader2 size={14} className="animate-spin text-amber-600" />
                  <span className="text-amber-700">Waiting for Customer OTP...</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={14} className="text-indigo-500" />
                  <span>
                    {isCustomerDeal ? 'No-Email In-App e-Sign Ready' : 'Dealer Mode (No OTP)'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Main Viewport: Embedded Signing Flow OR PDF Preview */}
        <div className="flex-1 bg-slate-100 p-2 sm:p-4 min-h-0">
          {viewMode === 'SIGN' && agreement.signingUrl && !isSigned ? (
            <iframe
              src={agreement.signingUrl}
              title="In-App Aadhaar OTP e-Sign"
              className="w-full h-full rounded-xl border border-emerald-300 bg-white shadow-inner"
            />
          ) : (
            <iframe
              ref={iframeRef}
              src={pdfUrl}
              title={label}
              className="w-full h-full rounded-xl border border-slate-300 bg-white shadow-inner"
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
