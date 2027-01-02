'use client';

import { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import QRCode from 'qrcode';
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
  FileText,
  AlertTriangle,
  Sparkles,
  Check,
  RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { shareDocumentWithFallback } from '@/lib/shareHelper';
import { usePreferences, hapticTap } from '@/lib/usePreferences';
import { uploadDocumentToCloud } from '@/lib/uploadClient';
import AddressScanButton from '@/components/AddressScanButton';
import {
  generateVehicleAgreement,
  initiateInAppEsign,
  resendEsignSessionLink,
  getAgreementStatus,
  sendEsignLinkToCustomer,
  saveOfflineSignedAgreement,
  previewWetSignedAgreement,
  discardPendingWetSignUpload,
  cancelOfflineSignedAgreement,
  sendDealConfirmationNotification,
  resendSignedAgreementPdf,
  createTermsConsentLink,
  getVehicleAddressDocs,
  retryAgreementDriveSync,
} from '@/actions/agreements';

import {
  AGREEMENT_TYPE_LABELS as TYPE_LABELS,
  AGREEMENT_STATUS_CONFIG as STATUS_CONFIG,
  getSignerRoleBadgeMeta,
} from './agreement-preview/agreementModalConfig';

export default function AgreementPreviewModal({
  isOpen,
  onClose,
  agreement,
  vehicleLabel = '',
  onAgreementUpdated,
}) {
  const iframeRef = useRef(null);
  const offlineInputRef = useRef(null);

  const [viewMode, setViewMode] = useState('PDF'); // 'PDF' | 'SIGN' | 'ORIGINAL'
  const [mobileTab, setMobileTab] = useState('ACTIONS'); // 'ACTIONS' | 'PREVIEW'
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isStartingEsign, setIsStartingEsign] = useState(false);
  const [isResendingLink, setIsResendingLink] = useState(false);
  const [isSendingLink, setIsSendingLink] = useState(false);
  const [isUploadingOffline, setIsUploadingOffline] = useState(false);
  const [isCancellingOffline, setIsCancellingOffline] = useState(false);
  const [pendingOfflineFile, setPendingOfflineFile] = useState(null);
  const [wetPreview, setWetPreview] = useState(null); // { uploadedFileKey, fileName, mode, isImageSource, hasBasePdf, blobUrl }
  const [isConfirmingWet, setIsConfirmingWet] = useState(false);
  const [isSwitchingWetMode, setIsSwitchingWetMode] = useState(false);
  const wetPreviewRef = useRef(null);

  useEffect(() => {
    wetPreviewRef.current = wetPreview;
  }, [wetPreview]);

  useEffect(() => {
    return () => {
      if (wetPreviewRef.current?.blobUrl) {
        try {
          URL.revokeObjectURL(wetPreviewRef.current.blobUrl);
        } catch {}
      }
    };
  }, []);
  const [isSendingConfirm, setIsSendingConfirm] = useState(false);
  const [isSendingSignedPdf, setIsSendingSignedPdf] = useState(false);
  const [isRetryingDrive, setIsRetryingDrive] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [lastSyncNote, setLastSyncNote] = useState('');
  const [waLog, setWaLog] = useState(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [cacheBust, setCacheBust] = useState(0);
  const [prefs, updatePrefs] = usePreferences();
  const msgLang = prefs.waLang === 'GU' ? 'GU' : 'EN';
  const setMsgLang = (nextLang) => {
    hapticTap(8);
    updatePrefs({ waLang: nextLang === 'GU' ? 'GU' : 'EN' });
  };
  const [qrState, setQrState] = useState({ url: '', dataUrl: '' });
  const [copiedLink, setCopiedLink] = useState(false);
  const [termsBusy, setTermsBusy] = useState(false);
  const [unifiedLink, setUnifiedLink] = useState({ id: '', url: '', whatsappUrl: '' });
  const [showRcEditor, setShowRcEditor] = useState(true);
  const [rcForm, setRcForm] = useState({ engineNumber: '', chassisNumber: '', color: '' });
  const [rcEditedForId, setRcEditedForId] = useState(null);
  const [billForm, setBillForm] = useState({ partyAddress: '', handoverTime: '', commissionAmount: '', balanceDueDays: '' });
  const [billEditedForId, setBillEditedForId] = useState(null);
  const [addressSourceDocs, setAddressSourceDocs] = useState([]);

  const agreementId = agreement?.id;
  const agreementStatus = agreement?.status;
  const agreementVehicleId = agreement?.vehicleId;
  const agreementTokenId = agreement?.tokenId;
  const agreementSigningUrl = agreement?.signingUrl;
  const isSigned = ['COMPLETED', 'OFFLINE_SIGNED'].includes(agreementStatus);
  const hasSavedPartyAddress =
    agreement?.agreementType === 'BOOKING_TOKEN' ||
    Boolean(String(agreement?.auditTrail?.billBookDetails?.partyAddress || '').trim());
  const unifiedLinkUrl =
    unifiedLink.id === agreementId && unifiedLink.url ? unifiedLink.url : '';
  // Main customer-facing link EVERYWHERE (QR, Open e-Sign Page, WhatsApp, Copy) is the
  // unified 1-Link (/agree?token=...) when available, falling back to raw signingUrl only
  // if the agreement doesn't yet have a saved address or token link.
  const primaryCustomerUrl = unifiedLinkUrl || agreementSigningUrl || '';
  const qrDataUrl =
    isOpen && !isSigned && primaryCustomerUrl && qrState.url === primaryCustomerUrl
      ? qrState.dataUrl
      : '';

  // Auto-prepare the unified 1-Link (/agree?token=...) whenever an unsigned agreement
  // already has a live signingUrl (ZERO extra Leegality credit — strictly reuses it!).
  useEffect(() => {
    if (!isOpen || !agreementId || !agreementSigningUrl || isSigned || !hasSavedPartyAddress) return;
    if (agreement?.partyType === 'DEALER') return;
    if (unifiedLink.id === agreementId && unifiedLink.url) return;
    let active = true;
    createTermsConsentLink({ agreementId })
      .then((res) => {
        if (active && res?.success && res.url) {
          setUnifiedLink({ id: agreementId, url: res.url, whatsappUrl: res.whatsappUrl || '' });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, agreementId, agreementSigningUrl, isSigned, hasSavedPartyAddress, agreement?.partyType, unifiedLink.id, unifiedLink.url]);

  // Load any already-uploaded Aadhaar / RC image refs for 1-tap address auto-capture
  useEffect(() => {
    if (!isOpen || !agreementVehicleId || isSigned) return;
    let active = true;
    getVehicleAddressDocs({ vehicleId: agreementVehicleId, tokenId: agreementTokenId || null })
      .then((res) => {
        if (active && Array.isArray(res?.docs)) {
          setAddressSourceDocs(res.docs);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, agreementVehicleId, agreementTokenId, isSigned]);

  useEffect(() => {
    let active = true;
    if (!isOpen || !primaryCustomerUrl || isSigned) {
      return () => {
        active = false;
      };
    }
    QRCode.toDataURL(primaryCustomerUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrState({ url: primaryCustomerUrl, dataUrl: url });
      })
      .catch(() => {
        if (active) setQrState({ url: '', dataUrl: '' });
      });
    return () => {
      active = false;
    };
  }, [isOpen, primaryCustomerUrl, isSigned]);

  // Fetch latest WhatsApp delivery status whenever a signed agreement opens
  useEffect(() => {
    if (!isOpen || !agreementId || !isSigned) return;
    let active = true;
    getAgreementStatus(agreementId)
      .then((res) => {
        if (active && res?.lastWhatsAppLog) setWaLog(res.lastWhatsAppLog);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, agreementId, isSigned]);

  // Listen for postMessage from in-app embedded e-Sign iframe
  useEffect(() => {
    if (!isOpen || !agreementId) return;
    const handleMessage = async (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'HARIRAM_ESIGN_DONE' && event.data?.agreementId === agreementId) {
        const res = await getAgreementStatus(agreementId);
        if (res?.success && res.agreement) {
          onAgreementUpdated?.(res.agreement);
          if (res.lastWhatsAppLog) setWaLog(res.lastWhatsAppLog);
          setCacheBust((c) => c + 1);
          setViewMode('PDF');
          setMobileTab('PREVIEW');
          toast.success('Aadhaar e-Sign completed! Signed PDF ready to print.');
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, agreementId, onAgreementUpdated]);

  // Poll agreement status while awaiting customer Aadhaar OTP
  useEffect(() => {
    if (!isOpen || !agreementId || agreementStatus !== 'PENDING_SIGN') return;
    let active = true;
    const pollStatus = async () => {
      if (!active) return;
      try {
        const res = await getAgreementStatus(agreementId);
        if (res?.success && res.agreement && res.agreement.status !== 'PENDING_SIGN') {
          onAgreementUpdated?.(res.agreement);
          if (res.lastWhatsAppLog) setWaLog(res.lastWhatsAppLog);
          if (['COMPLETED', 'OFFLINE_SIGNED'].includes(res.agreement.status)) {
            setCacheBust((c) => c + 1);
            setViewMode('PDF');
            setMobileTab('PREVIEW');
            const waText = res.lastWhatsAppLog?.status === 'SENT'
              ? ' & auto-sent on WhatsApp!'
              : '.';
            toast.success(`Aadhaar OTP verified! Final PDF saved${waText}`);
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
  const originalPdfUrl = `/api/agreements/${agreement.id}/pdf?kind=unsigned&v=${cacheBust}`;
  const isSignedImage = Boolean(
    agreement.signedPdfKey && /\.(webp|png|jpe?g)$/i.test(agreement.signedPdfKey)
  );
  const canShowOriginalPdf = Boolean(isSignedImage && agreement.unsignedPdfKey);
  const activePreviewUrl = viewMode === 'ORIGINAL' && canShowOriginalPdf ? originalPdfUrl : pdfUrl;
  const label = TYPE_LABELS[agreement.agreementType] || 'Vehicle Agreement';
  const statusInfo = STATUS_CONFIG[agreement.status] || STATUS_CONFIG.DRAFT;
  const isCustomerDeal = agreement.partyType !== 'DEALER';
  const showSignFrame = viewMode === 'SIGN' && agreement.signingUrl && !isSigned;
  // External providers like app1.leegality.com send `X-Frame-Options: SAMEORIGIN` + `SameSite=Strict`,
  // which makes every browser show "refused to connect" inside a cross-origin iframe.
  // Only iframe same-origin sandbox URLs; for live providers render our executive QR + New Tab Launchpad.
  const canEmbedSigningUrl = (() => {
    if (!agreement.signingUrl || typeof window === 'undefined') return false;
    try {
      const target = new URL(agreement.signingUrl, window.location.origin);
      return target.origin === window.location.origin;
    } catch {
      return false;
    }
  })();

  const handlePrint = async () => {
    if (!guardPdfSaved()) return;
    setIsPrinting(true);
    try {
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
          // Fall through for strict mobile browsers
        }
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
        cleanup();
      };

      printFrame.onerror = () => {
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
        cleanup();
      };

      try {
        document.body.appendChild(printFrame);
      } catch (appendErr) {
        URL.revokeObjectURL(blobUrl);
        throw appendErr;
      }
    } catch {
      window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setIsPrinting(false);
    }
  };

  const savedRc = agreement?.auditTrail?.rcDetails || {};
  const currentRc =
    rcEditedForId === agreement?.id
      ? { ...savedRc, ...rcForm }
      : {
          ...savedRc,
          engineNumber: savedRc.engineNumber || '',
          chassisNumber: savedRc.chassisNumber || '',
          color: savedRc.color || '',
        };
  const savedBill = agreement?.auditTrail?.billBookDetails || {};
  const currentBill =
    billEditedForId === agreement?.id
      ? { ...savedBill, ...billForm }
      : {
          ...savedBill,
          partyAddress: savedBill.partyAddress || '',
          handoverTime: savedBill.handoverTime || '',
          commissionAmount: savedBill.commissionAmount ? String(savedBill.commissionAmount) : '',
          balanceDueDays: savedBill.balanceDueDays || '',
        };

  const savedAddress = String(savedBill.partyAddress || '').trim();
  const currentAddress = String(currentBill.partyAddress || '').trim();
  const hasAddress = Boolean(currentAddress);
  const isAddressSaved = Boolean(savedAddress);
  const isAddressRequired = isCustomerDeal && agreement.agreementType !== 'BOOKING_TOKEN';

  const isPdfDetailsDirty =
    !isSigned &&
    (currentAddress !== savedAddress ||
      String(currentRc.engineNumber || '').trim() !== String(savedRc.engineNumber || '').trim() ||
      String(currentRc.chassisNumber || '').trim() !== String(savedRc.chassisNumber || '').trim() ||
      String(currentRc.color || '').trim() !== String(savedRc.color || '').trim() ||
      String(currentBill.handoverTime || '').trim() !== String(savedBill.handoverTime || '').trim() ||
      String(currentBill.commissionAmount || '').trim() !==
        String(savedBill.commissionAmount ? savedBill.commissionAmount : '').trim() ||
      String(currentBill.balanceDueDays || '').trim() !== String(savedBill.balanceDueDays || '').trim());

  const mustSavePdfFirst = !isSigned && ((isAddressRequired && (!hasAddress || !isAddressSaved)) || isPdfDetailsDirty);

  const guardPdfSaved = () => {
    if (!mustSavePdfFirst) return true;
    setShowRcEditor(true);
    setViewMode('PDF');
    setMobileTab('ACTIONS');
    if (isAddressRequired && !hasAddress) {
      toast.error('Please enter or scan Customer Full Address first.');
    } else {
      toast.error('Click "Save & Regenerate PDF" first so your changes appear on the PDF.');
    }
    return false;
  };

  const hasAnyRc = Boolean(
    currentRc.engineNumber ||
      currentRc.chassisNumber ||
      currentRc.color ||
      currentBill.partyAddress ||
      currentBill.handoverTime ||
      currentBill.commissionAmount ||
      currentBill.balanceDueDays
  );

  const updateRcField = (field, value) => {
    setRcEditedForId(agreement.id);
    setRcForm({ ...currentRc, [field]: value });
  };

  const updateBillField = (field, value) => {
    setBillEditedForId(agreement.id);
    setBillForm({ ...currentBill, [field]: value });
  };

  const handleRefreshPdf = async () => {
    const cleanAddr = String(currentBill.partyAddress || '').trim();
    if (isAddressRequired && !cleanAddr) {
      setShowRcEditor(true);
      toast.error('Please type the Customer Full Address (Village / City) first.');
      return;
    }
    if (
      agreement?.status === 'PENDING_SIGN' &&
      !confirm('This agreement already has an active signing link. Regenerating will replace that link and reset status to Draft. Continue?')
    ) {
      return;
    }
    setIsRegenerating(true);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: agreement.vehicleId,
        tokenId: agreement.tokenId,
        agreementType: agreement.agreementType,
        place: cleanAddr || 'Surat, Gujarat',
        rcDetails: currentRc,
        billBookDetails: {
          ...currentBill,
          partyAddress: cleanAddr,
          buyerCity: cleanAddr,
        },
        forceRegenerate: true,
      });
      if (res?.success && res.agreement) {
        setCacheBust((c) => c + 1);
        setRcEditedForId(null);
        setBillEditedForId(null);
        setShowRcEditor(false);
        onAgreementUpdated?.(res.agreement);
        toast.success('Agreement PDF updated & refreshed');
      } else {
        toast.error(res?.error || 'Could not refresh PDF');
      }
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleStartInAppEsign = async () => {
    if (!guardPdfSaved()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before starting e-Sign.');
      return;
    }
    setIsStartingEsign(true);
    try {
      const res = await initiateInAppEsign({
        agreementId: agreement.id,
      });
      if (res?.success && res.agreement) {
        onAgreementUpdated?.(res.agreement);
        setViewMode('SIGN');
        setMobileTab('PREVIEW');
      } else {
        toast.error(res?.error || 'Failed to start e-Sign');
      }
    } finally {
      setIsStartingEsign(false);
    }
  };

  const handleResendFreshLink = async (channel = 'WHATSAPP') => {
    if (!guardPdfSaved()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before re-sending signing links.');
      return;
    }
    setIsResendingLink(true);
    try {
      const res = await resendEsignSessionLink({
        agreementId: agreement.id,
        channel,
        lang: msgLang,
      });
      if (res?.agreement) {
        onAgreementUpdated?.(res.agreement);
      }
      if (res?.success && !res?.isMock) {
        toast.success(`Fresh signing link sent via ${channel}!`);
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success('Fresh session created — opened WhatsApp!');
      } else if (res?.signingUrl && navigator?.clipboard) {
        await navigator.clipboard.writeText(res.signingUrl);
        toast.success('Fresh signing link created & copied!');
      } else {
        toast.error(res?.error || 'Could not re-send signing link');
      }
    } finally {
      setIsResendingLink(false);
    }
  };

  const handleSendLink = async (channel) => {
    if (!guardPdfSaved()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before sending signing links.');
      return;
    }
    setIsSendingLink(true);
    try {
      const res = await sendEsignLinkToCustomer({
        agreementId: agreement.id,
        channel,
        lang: msgLang,
      });
      if (res?.agreement) {
        onAgreementUpdated?.(res.agreement);
      }
      if (res?.success && !res?.isMock) {
        toast.success(`Signing link sent via ${channel}!`);
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast(
          channel === 'WHATSAPP'
            ? 'Auto-WhatsApp needs a 24h chat or approved template — opened WhatsApp manually!'
            : `Opened ${channel} with signing link`,
          { icon: '💬' }
        );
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
    if (!guardPdfSaved()) return;
    if (isStartingEsign || termsBusy) return;
    // Prefer the unified 1-Link (Terms → e-Sign) everywhere!
    if (isCustomerDeal && !agreement.auditTrail?.termsConsent?.agreed) {
      await handleTermsConsent('copy');
      return;
    }
    let url = primaryCustomerUrl || agreement.signingUrl;
    if (!url) {
      setIsStartingEsign(true);
      try {
        const res = await initiateInAppEsign({ agreementId: agreement.id });
        if (res?.success && res.agreement) {
          onAgreementUpdated?.(res.agreement);
          url = res.signingUrl;
        }
      } finally {
        setIsStartingEsign(false);
      }
    }
    if (url && navigator?.clipboard) {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast.success('e-Sign link copied to clipboard');
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleOpenDirectEsignWithoutTerms = async () => {
    if (!guardPdfSaved()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before opening e-Sign.');
      return;
    }
    if (agreement.signingUrl) {
      window.open(agreement.signingUrl, '_blank', 'noopener,noreferrer');
      setViewMode('SIGN');
      setMobileTab('PREVIEW');
      return;
    }
    setIsStartingEsign(true);
    try {
      const res = await initiateInAppEsign({ agreementId: agreement.id });
      if (res?.success && res.agreement) {
        onAgreementUpdated?.(res.agreement);
        if (res.signingUrl) {
          window.open(res.signingUrl, '_blank', 'noopener,noreferrer');
        }
        setViewMode('SIGN');
        setMobileTab('PREVIEW');
      } else {
        toast.error(res?.error || 'Failed to start direct e-Sign.');
      }
    } finally {
      setIsStartingEsign(false);
    }
  };

  const base64PdfToBlobUrl = (base64) => {
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'application/pdf' });
    return URL.createObjectURL(blob);
  };

  const clearWetPreview = ({ discardRemote = false } = {}) => {
    const current = wetPreviewRef.current;
    if (current?.blobUrl) {
      try {
        URL.revokeObjectURL(current.blobUrl);
      } catch {}
    }
    if (discardRemote && current?.uploadedFileKey && agreement?.id) {
      discardPendingWetSignUpload({
        agreementId: agreement.id,
        uploadedFileKey: current.uploadedFileKey,
      }).catch(() => {});
    }
    setWetPreview(null);
  };

  const loadWetPreview = async ({ uploadedFileKey, fileName, mode = 'SIGNATURE_BOX' }) => {
    const res = await previewWetSignedAgreement({
      agreementId: agreement.id,
      uploadedFileKey,
      mode,
    });
    if (!res?.success || !res.previewPdfBase64) {
      throw new Error(res?.error || 'Could not generate signed PDF preview.');
    }
    const prevBlob = wetPreviewRef.current?.blobUrl;
    const blobUrl = base64PdfToBlobUrl(res.previewPdfBase64);
    if (prevBlob) {
      try {
        URL.revokeObjectURL(prevBlob);
      } catch {}
    }
    setWetPreview({
      uploadedFileKey,
      fileName: fileName || 'signature',
      mode: res.appliedMode || mode,
      isImageSource: Boolean(res.isImageSource),
      hasBasePdf: Boolean(res.hasBasePdf),
      blobUrl,
    });
    setViewMode('PDF');
    setMobileTab('PREVIEW');
  };

  const handleOfflineFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (offlineInputRef.current) offlineInputRef.current.value = '';
    if (!file) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before uploading a signature.');
      return;
    }
    // Discard any previous unconfirmed upload so R2 stays clean
    if (wetPreviewRef.current?.uploadedFileKey) {
      clearWetPreview({ discardRemote: true });
    }
    setPendingOfflineFile(file);
    setIsUploadingOffline(true);
    try {
      const { document: uploadedDoc } = await uploadDocumentToCloud({
        file,
        vehicleId: agreement.vehicleId,
        docType: `${agreement.agreementType}-Offline-Signed`,
        preset: 'hd',
        stage: 'OFFLINE_SIGNED',
      });
      await loadWetPreview({
        uploadedFileKey: uploadedDoc.fileKey,
        fileName: file.name,
        mode: 'SIGNATURE_BOX',
      });
      setPendingOfflineFile(null);
      toast.success('Preview ready! Check signature in PDF & click Confirm.');
    } catch (err) {
      setPendingOfflineFile(null);
      toast.error(err?.message || 'Could not prepare wet-sign preview.');
    } finally {
      setIsUploadingOffline(false);
    }
  };

  const handleSwitchWetPreviewMode = async (nextMode) => {
    if (!wetPreview?.uploadedFileKey || isSwitchingWetMode || isConfirmingWet) return;
    if (wetPreview.mode === nextMode) return;
    setIsSwitchingWetMode(true);
    try {
      await loadWetPreview({
        uploadedFileKey: wetPreview.uploadedFileKey,
        fileName: wetPreview.fileName,
        mode: nextMode,
      });
    } catch (err) {
      toast.error(err?.message || 'Could not switch preview mode.');
    } finally {
      setIsSwitchingWetMode(false);
    }
  };

  const handleCancelPendingOffline = () => {
    setPendingOfflineFile(null);
    clearWetPreview({ discardRemote: true });
    if (offlineInputRef.current) offlineInputRef.current.value = '';
    toast('Wet-sign preview cancelled. Deal is still open.', { icon: '↩️' });
  };

  const handleConfirmOfflineUpload = async () => {
    if (!wetPreview?.uploadedFileKey || isConfirmingWet) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error('You are offline. Reconnect before confirming and saving to Drive.');
      return;
    }
    setIsConfirmingWet(true);
    try {
      const saveRes = await saveOfflineSignedAgreement({
        agreementId: agreement.id,
        signedFileKey: wetPreview.uploadedFileKey,
        mode: wetPreview.mode === 'FULL_PAGE' ? 'FULL_PAGE' : 'SIGNATURE_BOX',
        ownerConfirmed: true,
      });
      if (saveRes?.success && saveRes.agreement) {
        clearWetPreview({ discardRemote: false });
        setPendingOfflineFile(null);
        onAgreementUpdated?.(saveRes.agreement);
        setCacheBust((c) => c + 1);
        setViewMode('PDF');
        setMobileTab('PREVIEW');
        if (saveRes.agreement.auditTrail?.driveError) {
          toast.error(`Saved PDF in app, but Drive failed: ${saveRes.agreement.auditTrail.driveError}`);
        } else {
          toast.success('Confirmed! Signed PDF saved to Google Drive & R2.');
        }
      } else {
        toast.error(saveRes?.error || 'Could not confirm & save wet-signed agreement.');
      }
    } catch (err) {
      toast.error(err?.message || 'Confirm & save failed');
    } finally {
      setIsConfirmingWet(false);
      if (offlineInputRef.current) offlineInputRef.current.value = '';
    }
  };

  const handleCancelOfflineSigned = async () => {
    if (!confirm('Cancel this Offline Wet-Signed copy and switch back to unsigned Draft / Aadhaar e-Sign?')) {
      return;
    }
    setIsCancellingOffline(true);
    try {
      const res = await cancelOfflineSignedAgreement({ agreementId: agreement.id });
      if (res?.success && res.agreement) {
        onAgreementUpdated?.(res.agreement);
        setCacheBust((c) => c + 1);
        setViewMode('PDF');
        toast.success('Offline wet-sign cancelled. Switched back to draft.');
      } else {
        toast.error(res?.error || 'Could not cancel offline wet-sign');
      }
    } finally {
      setIsCancellingOffline(false);
    }
  };

  const handleSendConfirmation = async (channel) => {
    setIsSendingConfirm(true);
    try {
      const res = await sendDealConfirmationNotification({
        agreementId: agreement.id,
        channel,
        lang: msgLang,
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

  const handleTermsConsent = async (mode) => {
    if (!guardPdfSaved()) return;
    if (!agreement?.id || termsBusy) return;
    setTermsBusy(true);
    try {
      const res = await createTermsConsentLink({ agreementId: agreement.id });
      if (!res?.success || !res.url) {
        toast.error(res?.error || 'Could not create customer link.');
        return;
      }
      if (res.agreement) {
        onAgreementUpdated?.(res.agreement);
      }
      setUnifiedLink({ id: agreement.id, url: res.url, whatsappUrl: res.whatsappUrl || '' });
      if (res.esignError && !res.hasSigningUrl) {
        toast.error(`e-Sign link could not start yet: ${res.esignError}`);
      }
      if (mode === 'whatsapp' && res.whatsappUrl) {
        window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
        toast.success(
          res.hasSigningUrl
            ? 'Opened WhatsApp with 1-link (Terms → e-Sign)!'
            : 'Opened WhatsApp with Terms consent link!'
        );
      } else if (navigator?.clipboard) {
        await navigator.clipboard.writeText(res.url);
        setCopiedLink(true);
        toast.success(
          res.hasSigningUrl ? '1-Link (Terms → e-Sign) copied!' : 'Terms consent link copied!'
        );
        setTimeout(() => setCopiedLink(false), 2000);
      }
    } finally {
      setTermsBusy(false);
    }
  };

  const handleSharePdf = () => {
    if (!guardPdfSaved()) return;
    return shareDocumentWithFallback({
      fileUrl: pdfUrl,
      fileName: `${agreement.agreementType}-${agreement.id}.pdf`,
      mimeType: 'application/pdf',
      title: `${label} - Hariram Motors`,
      text: `Hariram Motors ${label}${vehicleLabel ? ` (${vehicleLabel})` : ''}`,
      recipientMobile: agreement.signerMobile || '',
      onCopiedFallback: () => toast.success('PDF share link copied'),
    });
  };

  const handleRetryDriveSync = async () => {
    if (!agreement?.id || isRetryingDrive) return;
    setIsRetryingDrive(true);
    try {
      const res = await retryAgreementDriveSync(agreement.id);
      if (res?.success) {
        if (res.agreement) onAgreementUpdated?.(res.agreement);
        setCacheBust((c) => c + 1);
        setViewMode('PDF');
        toast.success('Saved PDF to Google Drive!');
      } else {
        toast.error(res?.error || 'Could not sync to Google Drive.');
      }
    } finally {
      setIsRetryingDrive(false);
    }
  };

  const handleCheckStatusNow = async () => {
    if (!agreement?.id || isCheckingStatus) return;
    setIsCheckingStatus(true);
    try {
      const res = await getAgreementStatus(agreement.id, { forceSync: true });
      if (res?.success && res.agreement) {
        onAgreementUpdated?.(res.agreement);
        if (res.lastWhatsAppLog) setWaLog(res.lastWhatsAppLog);
        if (['COMPLETED', 'OFFLINE_SIGNED'].includes(res.agreement.status)) {
          setCacheBust((c) => c + 1);
          setViewMode('PDF');
          setMobileTab('PREVIEW');
          setLastSyncNote('');
          toast.success('Signature verified! Signed PDF saved & sent on WhatsApp.');
        } else if (['FAILED', 'EXPIRED'].includes(res.agreement.status)) {
          setLastSyncNote(res.agreement.failureReason || `Status: ${res.agreement.status}`);
          toast.error(res.agreement.failureReason || `Signing session ${res.agreement.status.toLowerCase()}.`);
        } else {
          const pStat = res.syncMeta?.providerStatus || 'SENT';
          const msg = res.syncMeta?.error
            ? `Could not reach Leegality: ${res.syncMeta.error}`
            : `Not signed yet — Leegality shows "${pStat}" (waiting for customer Aadhaar OTP).`;
          setLastSyncNote(msg);
          toast(msg, { icon: '⏳' });
        }
      } else {
        toast.error(res?.error || 'Could not check status.');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleSendSignedPdfMeta = async () => {
    if (!agreement?.id || isSendingSignedPdf) return;
    setIsSendingSignedPdf(true);
    try {
      const res = await resendSignedAgreementPdf(agreement.id, msgLang);
      if (res?.success && !res?.isMock) {
        setWaLog({
          status: 'SENT',
          provider: 'META_CLOUD_DOC',
          errorMessage: null,
          createdAt: new Date().toISOString(),
        });
        toast.success(`Signed PDF sent to customer on WhatsApp (${res.fileName || 'PDF'})!`);
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success(res?.error || 'Opened manual WhatsApp fallback.');
      } else {
        setWaLog({
          status: 'FAILED',
          provider: 'META_CLOUD_DOC',
          errorMessage: res?.error || 'Failed to send signed PDF',
          createdAt: new Date().toISOString(),
        });
        toast.error(res?.error || 'Could not send signed PDF on WhatsApp.');
      }
    } finally {
      setIsSendingSignedPdf(false);
    }
  };

  const handleModalClose = () => {
    clearWetPreview({ discardRemote: true });
    setPendingOfflineFile(null);
    setViewMode('PDF');
    setMobileTab('ACTIONS');
    setShowRcEditor(true);
    setRcEditedForId(null);
    setBillEditedForId(null);
    setAddressSourceDocs([]);
    setUnifiedLink({ id: '', url: '', whatsappUrl: '' });
    setCopiedLink(false);
    setLastSyncNote('');
    setWaLog(null);
    if (offlineInputRef.current) offlineInputRef.current.value = '';
    onClose?.();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100005] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-0 sm:p-4"
      onClick={handleModalClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="bg-slate-50 w-full max-w-6xl h-[100dvh] sm:h-[92dvh] sm:rounded-3xl shadow-[0_32px_90px_-20px_rgba(15,23,42,0.55)] border border-slate-200/80 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hidden File Input for Offline Wet-Sign */}
        <input
          ref={offlineInputRef}
          type="file"
          accept="image/*,.pdf"
          onChange={handleOfflineFileSelected}
          className="hidden"
        />

        {/* Top Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
              isSigned
                ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                : 'bg-indigo-50 border-indigo-200 text-indigo-600'
            }`}>
              <FileCheck2 size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black text-slate-900 m-0 truncate tracking-tight">
                  {label}
                </h2>
                <span className={`inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-bold px-2.5 py-0.5 rounded-full border ${statusInfo.className}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dot}`} />
                  {statusInfo.label}
                </span>
                {(() => {
                  const roleBadge = getSignerRoleBadgeMeta(agreement.agreementType, isCustomerDeal);
                  return roleBadge ? (
                    <span className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border ${roleBadge.className}`}>
                      {roleBadge.text}
                    </span>
                  ) : null;
                })()}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 font-medium mt-0.5 truncate">
                {vehicleLabel && <span className="text-slate-700 font-semibold">{vehicleLabel}</span>}
                {vehicleLabel && ' · '}
                <span>{agreement.signerName}</span>
                {agreement.signerMobile && <span> · {agreement.signerMobile}</span>}
                {' · '}
                <span className="text-slate-900 font-bold">
                  ₹{Number(agreement.dealAmount || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Desktop Mode Toggle */}
            {agreement.signingUrl && !isSigned && (
              <div className="hidden sm:flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setViewMode('PDF')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    viewMode === 'PDF'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <FileText size={13} />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (guardPdfSaved()) setViewMode('SIGN');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    viewMode === 'SIGN'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Fingerprint size={13} />
                  e-Sign
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleModalClose}
              aria-label="Close"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Slim Step Progress Bar */}
        <div className="px-4 sm:px-6 py-2 bg-white/90 border-b border-slate-200/70 flex items-center gap-2 overflow-x-auto shrink-0">
          {[
            { num: 1, label: 'Deal Saved', done: true },
            { num: 2, label: 'Docs Ready', done: Boolean(agreement.unsignedPdfKey || agreement.signedPdfKey) },
            {
              num: 3,
              label: isCustomerDeal ? 'Aadhaar e-Sign' : 'Dealer (No OTP)',
              done: !isCustomerDeal || isSigned,
              active: isCustomerDeal && !isSigned,
              skipped: !isCustomerDeal,
            },
            { num: 4, label: 'Print & Share', done: isSigned || !isCustomerDeal },
          ].map((step, idx, arr) => (
            <div key={step.num} className="flex items-center gap-2 shrink-0 flex-1 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 transition-colors ${
                    step.skipped
                      ? 'bg-amber-500 text-white'
                      : step.done
                      ? 'bg-emerald-600 text-white'
                      : step.active
                      ? 'bg-indigo-600 text-white ring-4 ring-indigo-100'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {step.done && !step.skipped ? <Check size={11} strokeWidth={3} /> : step.num}
                </span>
                <span
                  className={`text-[11px] font-bold truncate ${
                    step.skipped
                      ? 'text-amber-700'
                      : step.done
                      ? 'text-emerald-700'
                      : step.active
                      ? 'text-indigo-700'
                      : 'text-slate-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              {idx < arr.length - 1 && (
                <div
                  className={`hidden sm:block flex-1 h-[2px] rounded-full min-w-[12px] ${
                    step.done ? 'bg-emerald-200' : 'bg-slate-200'
                  }`}
                />
              )}
            </div>
          ))}
        </div>

        {/* Outdated Draft Alert */}
        {!isSigned && agreement.auditTrail?.outdated && (
          <div className="px-4 sm:px-6 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 min-w-0">
              <AlertTriangle size={14} className="text-amber-600 shrink-0" />
              <span className="truncate">
                Outdated Draft: {agreement.auditTrail?.outdatedReason || 'Deal details changed since this PDF was generated.'}
              </span>
            </div>
            <button
              type="button"
              disabled={isRegenerating}
              onClick={handleRefreshPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors disabled:opacity-60 shrink-0"
            >
              <RefreshCw size={12} className={isRegenerating ? 'animate-spin' : ''} />
              Regenerate PDF
            </button>
          </div>
        )}

        {/* Mobile Tab Switcher */}
        <div className="lg:hidden px-4 py-2 bg-white border-b border-slate-200/80 grid grid-cols-2 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab('ACTIONS')}
            className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              mobileTab === 'ACTIONS'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Sparkles size={13} />
            Sign &amp; Share
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('PREVIEW')}
            className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              mobileTab === 'PREVIEW'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <FileText size={13} />
            {showSignFrame ? 'e-Sign Screen' : 'PDF Preview'}
          </button>
        </div>

        {/* Main Split Workspace */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT: Document / e-Sign Canvas */}
          <div
            className={`flex-1 min-w-0 min-h-0 flex flex-col bg-slate-200/60 ${
              mobileTab === 'PREVIEW' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Slim Document Toolbar */}
            <div className="px-3 sm:px-4 py-2 bg-slate-100/90 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-bold text-slate-600 truncate">
                  {showSignFrame
                    ? canEmbedSigningUrl
                      ? 'Sandbox e-Sign Session'
                      : 'Customer e-Sign Station'
                    : 'A4 Agreement Preview'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (!guardPdfSaved()) e.preventDefault();
                  }}
                  title="Open PDF in New Tab"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold transition-colors"
                >
                  <ExternalLink size={12} />
                  <span className="hidden sm:inline">Open</span>
                </a>
                <a
                  href={`${pdfUrl}&download=1`}
                  onClick={(e) => {
                    if (!guardPdfSaved()) e.preventDefault();
                  }}
                  title="Download PDF"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold transition-colors"
                >
                  <Download size={12} />
                  <span className="hidden sm:inline">Download</span>
                </a>
                <button
                  type="button"
                  disabled={isPrinting}
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shadow-xs transition-colors disabled:opacity-60"
                >
                  {isPrinting ? <Loader2 size={12} className="animate-spin" /> : <Printer size={12} />}
                  <span>Print</span>
                </button>
              </div>
            </div>

            {/* Viewer Frame */}
            <div className="flex-1 min-h-0 p-2 sm:p-4 flex flex-col gap-2">
              {wetPreview?.blobUrl ? (
                <div className="w-full h-full flex flex-col gap-2 min-h-0">
                  {/* Owner Confirmation Banner above Live Composited Signed PDF */}
                  <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-amber-50 border-2 border-emerald-400 p-3 sm:p-3.5 shadow-sm flex flex-col gap-2.5 shrink-0">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                          <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
                          <span>Confirm Wet-Signed Agreement PDF?</span>
                        </div>
                        <p className="m-0 text-[11px] font-semibold text-slate-700 mt-0.5 leading-snug">
                          {wetPreview.mode === 'SIGNATURE_BOX'
                            ? `Check the customer signature placed inside the ${
                                agreement.agreementType === 'PURCHASE' ? 'Seller (વાહન વેચનાર)' : 'Buyer (વાહન લેનાર)'
                              } box below. Click Yes to close the deal & save PDF to Google Drive.`
                            : 'Check this full-page signed agreement PDF below. Click Yes to close the deal & save PDF to Google Drive.'}
                        </p>
                      </div>
                      {wetPreview.isImageSource && wetPreview.hasBasePdf && (
                        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={isSwitchingWetMode || isConfirmingWet}
                            onClick={() => handleSwitchWetPreviewMode('SIGNATURE_BOX')}
                            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer disabled:opacity-60 ${
                              wetPreview.mode === 'SIGNATURE_BOX'
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            Signature Box
                          </button>
                          <button
                            type="button"
                            disabled={isSwitchingWetMode || isConfirmingWet}
                            onClick={() => handleSwitchWetPreviewMode('FULL_PAGE')}
                            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer disabled:opacity-60 ${
                              wetPreview.mode === 'FULL_PAGE'
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            Full Paper Page
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <button
                        type="button"
                        disabled={isConfirmingWet || isSwitchingWetMode}
                        onClick={handleCancelPendingOffline}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        Cancel / Re-upload
                      </button>
                      <button
                        type="button"
                        disabled={isConfirmingWet || isSwitchingWetMode}
                        onClick={handleConfirmOfflineUpload}
                        className="flex-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {isConfirmingWet ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={15} />
                        )}
                        <span>
                          {isConfirmingWet
                            ? 'Saving Signed PDF to Drive...'
                            : 'Yes, Confirm & Save to Drive'}
                        </span>
                      </button>
                    </div>
                  </div>
                  <div className="relative flex-1 min-h-0">
                    {isSwitchingWetMode && (
                      <div className="absolute inset-0 z-10 bg-white/75 backdrop-blur-[1px] rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-slate-700">
                        <Loader2 size={16} className="animate-spin text-emerald-600" />
                        Updating signed PDF preview...
                      </div>
                    )}
                    <iframe
                      src={wetPreview.blobUrl}
                      title="Wet-Signed Agreement PDF Preview"
                      className="w-full h-full rounded-2xl border-2 border-emerald-400 bg-white shadow-md"
                    />
                  </div>
                </div>
              ) : showSignFrame ? (
                canEmbedSigningUrl ? (
                  <iframe
                    src={agreement.signingUrl}
                    title="In-App Aadhaar OTP e-Sign"
                    allow="camera; microphone; geolocation; clipboard-write; fullscreen"
                    className="w-full flex-1 min-h-0 rounded-2xl border-2 border-emerald-400/70 bg-white shadow-md"
                  />
                ) : (
                  <div className="w-full flex-1 min-h-0 overflow-y-auto rounded-2xl border-2 border-emerald-300 bg-white shadow-md p-5 sm:p-8 flex flex-col items-center justify-center text-center gap-5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                      Listening live for Aadhaar OTP verification…
                    </div>

                    <div className="flex flex-col gap-1 max-w-md">
                      <h3 className="m-0 text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                        Complete Aadhaar e-Sign
                      </h3>
                      <p className="m-0 text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
                        For UIDAI / Aadhaar security, Leegality opens in its own verified tab or directly on the customer&apos;s phone camera. This screen updates automatically the instant OTP is verified.
                      </p>
                    </div>

                    {qrDataUrl && (
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 shadow-xs flex flex-col items-center gap-2">
                        <Image
                          src={qrDataUrl}
                          alt="Scan to open e-Sign on customer phone"
                          width={196}
                          height={196}
                          unoptimized
                          className="w-[176px] h-[176px] sm:w-[196px] sm:h-[196px] rounded-xl bg-white p-2 border border-slate-200"
                        />
                        <span className="text-[11px] font-bold text-slate-700">
                          Scan with Customer Phone Camera
                        </span>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 w-full max-w-md">
                      <a
                        href={primaryCustomerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          if (!guardPdfSaved()) e.preventDefault();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-sm transition-colors"
                      >
                        <ExternalLink size={16} />
                        Open e-Sign Page
                      </a>
                      {isCustomerDeal && agreement.signerMobile && (
                        <button
                          type="button"
                          disabled={mustSavePdfFirst || isSendingLink || termsBusy}
                          onClick={() => handleTermsConsent('whatsapp')}
                          className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#1eb856] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
                        >
                          <Send size={15} />
                          WhatsApp Link
                        </button>
                      )}
                    </div>
                    <p className="m-0 text-[10.5px] font-semibold text-slate-500">
                      {unifiedLinkUrl
                        ? 'Link includes Terms & Conditions → Next → Leegality e-Sign.'
                        : 'Direct Leegality e-Sign link.'}
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleCopySigningUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        {copiedLink ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        {copiedLink ? 'Link Copied!' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        disabled={isCheckingStatus}
                        onClick={handleCheckStatusNow}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw size={12} className={isCheckingStatus ? 'animate-spin' : ''} />
                        {isCheckingStatus ? 'Checking…' : 'Check Status Now'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('PDF')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        <FileText size={13} />
                        Back to PDF
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingOffline}
                        onClick={() => offlineInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-900 text-[11px] font-bold disabled:opacity-60 cursor-pointer"
                        title="Upload pen-signed paper copy if customer cannot do Aadhaar OTP"
                      >
                        {isUploadingOffline ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Upload size={13} />
                        )}
                        Wet-Sign Upload
                      </button>
                    </div>

                    {/* Uploading status indicator while building merged PDF preview */}
                    {isUploadingOffline && (
                      <div className="w-full max-w-md rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-center justify-center gap-2 text-[11px] font-bold text-amber-900">
                        <Loader2 size={14} className="animate-spin" />
                        <span>
                          Placing signature inside agreement PDF{pendingOfflineFile ? ` (${pendingOfflineFile.name})` : ''}...
                        </span>
                      </div>
                    )}
                  </div>
                )
              ) : viewMode === 'ORIGINAL' && canShowOriginalPdf ? (
                <iframe
                  ref={iframeRef}
                  src={originalPdfUrl}
                  title={`${label} (Original A4 PDF)`}
                  className="w-full h-full rounded-2xl border border-slate-300/90 bg-white shadow-md"
                />
              ) : isSignedImage ? (
                <div className="w-full h-full rounded-2xl border border-slate-300/90 bg-white shadow-md p-3 flex flex-col gap-2 min-h-0">
                  <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
                    <span className="text-[11px] font-bold text-slate-600">
                      Uploaded Wet-Signed Copy / Photo
                    </span>
                    {canShowOriginalPdf && (
                      <button
                        type="button"
                        onClick={() => setViewMode('ORIGINAL')}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold cursor-pointer"
                      >
                        View Original A4 Agreement PDF
                      </button>
                    )}
                  </div>
                  <div className="flex-1 min-h-0 flex items-center justify-center bg-slate-50 rounded-xl overflow-auto p-2 border border-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activePreviewUrl}
                      alt="Uploaded Wet-Signed Copy"
                      className="max-w-full max-h-full object-contain rounded-lg"
                    />
                  </div>
                </div>
              ) : (
                <iframe
                  ref={iframeRef}
                  src={pdfUrl}
                  title={label}
                  className="w-full h-full rounded-2xl border border-slate-300/90 bg-white shadow-md"
                />
              )}
            </div>
          </div>

          {/* RIGHT: Clean Grouped Action Sidebar */}
          <div
            className={`w-full lg:w-[340px] xl:w-[360px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200/80 flex flex-col min-h-0 ${
              mobileTab === 'ACTIONS' ? 'flex flex-1 lg:flex-none' : 'hidden lg:flex'
            }`}
          >
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4" style={{ scrollbarWidth: 'thin' }}>
              {/* EDIT PDF DETAILS (MOVED TO FIRST POSITION — SINGLE COMPULSORY ADDRESS, NO KM/FUEL) */}
              {!isSigned && (
                <div
                  className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 ${
                    isAddressRequired && !hasAddress
                      ? 'border-rose-300 bg-rose-50/40'
                      : mustSavePdfFirst
                        ? 'border-amber-400 bg-amber-50/50'
                        : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setShowRcEditor((prev) => !prev)}
                    className="flex items-center justify-between gap-2 text-left w-full"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] uppercase font-black tracking-wider text-slate-700 flex items-center gap-1.5 flex-wrap">
                        <FileText size={13} className="text-amber-600" />
                        <span>Edit PDF Details</span>
                        {isAddressRequired && !hasAddress ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-rose-600 text-white font-bold normal-case tracking-normal">
                            Address Required
                          </span>
                        ) : mustSavePdfFirst ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500 text-white font-bold normal-case tracking-normal">
                            Save Required
                          </span>
                        ) : hasAnyRc ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold normal-case tracking-normal">
                            Added
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium truncate mt-0.5">
                        Customer Address *, Color, Engine, Chassis, Time &amp; Comm.
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-indigo-600 shrink-0">
                      {showRcEditor ? 'Hide' : 'Edit'}
                    </span>
                  </button>

                  {showRcEditor && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-slate-200/80">
                      <div>
                        <div className="flex items-center justify-between gap-1.5 mb-1 flex-wrap">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">
                            Customer Full Address (Village / City){isAddressRequired ? <span className="text-rose-600"> *</span> : null}
                          </label>
                          <AddressScanButton
                            compact
                            existingDocs={addressSourceDocs}
                            onAddressCaptured={(addr) => {
                              updateBillField('partyAddress', addr);
                            }}
                          />
                        </div>
                        <input
                          type="text"
                          required={isAddressRequired}
                          maxLength={140}
                          value={currentBill.partyAddress}
                          onChange={(e) => updateBillField('partyAddress', e.target.value)}
                          placeholder="Type address or tap Scan Address (Aadhaar Back / RC)"
                          className={`w-full px-2.5 py-2 rounded-lg bg-white border text-[11px] font-semibold text-slate-800 outline-none focus:border-indigo-500 ${
                            isAddressRequired && !hasAddress
                              ? 'border-rose-400 ring-1 ring-rose-200'
                              : mustSavePdfFirst
                                ? 'border-amber-400 ring-1 ring-amber-200'
                                : 'border-slate-200'
                          }`}
                        />
                        {isAddressRequired && !hasAddress ? (
                          <p className="m-0 mt-1 text-[10px] font-semibold text-rose-600">
                            Compulsory: type or scan customer address from Aadhaar Back / RC before saving PDF.
                          </p>
                        ) : mustSavePdfFirst ? (
                          <p className="m-0 mt-1 text-[10px] font-semibold text-amber-800">
                            Click <strong>Save &amp; Regenerate PDF</strong> below to apply changes before e-Sign / Print.
                          </p>
                        ) : null}
                      </div>
                      <input
                        type="text"
                        value={currentRc.engineNumber}
                        onChange={(e) => updateRcField('engineNumber', e.target.value.toUpperCase())}
                        placeholder="Engine Number (e.g. K12MN123456)"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold uppercase text-slate-800 outline-none focus:border-indigo-500"
                      />
                      <input
                        type="text"
                        value={currentRc.chassisNumber}
                        onChange={(e) => updateRcField('chassisNumber', e.target.value.toUpperCase())}
                        placeholder="Chassis Number (e.g. MA3EWB12S...)"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold uppercase text-slate-800 outline-none focus:border-indigo-500"
                      />
                      <input
                        type="text"
                        value={currentRc.color}
                        onChange={(e) => updateRcField('color', e.target.value)}
                        placeholder="Color (e.g. White / Silver)"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-800 outline-none focus:border-indigo-500"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        <input
                          type="text"
                          value={currentBill.handoverTime}
                          onChange={(e) => updateBillField('handoverTime', e.target.value)}
                          placeholder="Time (11:10 AM)"
                          className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-800 outline-none focus:border-indigo-500"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={currentBill.commissionAmount}
                          onChange={(e) => updateBillField('commissionAmount', e.target.value.replace(/[^\d.,]/g, ''))}
                          placeholder="Comm. (₹)"
                          className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-800 outline-none focus:border-indigo-500"
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          value={currentBill.balanceDueDays}
                          onChange={(e) => updateBillField('balanceDueDays', e.target.value.replace(/[^\d]/g, ''))}
                          placeholder="Due Days"
                          className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-800 outline-none focus:border-indigo-500"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isRegenerating}
                        onClick={handleRefreshPdf}
                        className={`w-full py-2.5 rounded-lg text-white text-[11px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer transition-all ${
                          mustSavePdfFirst && hasAddress
                            ? 'bg-amber-600 hover:bg-amber-700 ring-2 ring-amber-300 shadow-sm'
                            : 'bg-indigo-600 hover:bg-indigo-700'
                        }`}
                      >
                        <RefreshCw size={12} className={isRegenerating ? 'animate-spin' : ''} />
                        {isRegenerating
                          ? 'Updating PDF...'
                          : mustSavePdfFirst && hasAddress
                            ? 'Save & Regenerate PDF (Required)'
                            : 'Save & Regenerate PDF'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* SIGNED VERIFICATION CARD */}
              {isSigned && (
                <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/70 border border-emerald-200 p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <CheckCircle2 size={20} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black text-emerald-950">
                        {agreement.status === 'OFFLINE_SIGNED'
                          ? 'Offline Copy Archived'
                          : 'Aadhaar e-Sign Complete'}
                      </div>
                      <p className="text-[11px] text-emerald-800/80 font-medium mt-0.5 leading-snug">
                        Signed agreement is securely stored in your cloud vault and ready to print.
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {agreement.status === 'COMPLETED' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white border border-emerald-700">
                            <ShieldCheck size={11} />
                            Digitally Verified · Aadhaar e-Sign
                          </span>
                        )}
                        {agreement.signedAt && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-slate-700 border border-emerald-200">
                            {new Date(agreement.signedAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                              timeZone: 'Asia/Kolkata',
                            })}{' '}
                            IST
                          </span>
                        )}
                        {agreement.signedPdfKey && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-emerald-700 border border-emerald-200">
                            <CheckCircle2 size={11} />
                            Cloud Archived
                          </span>
                        )}
                        {agreement.maskedAadhaar && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-emerald-700 border border-emerald-200">
                            <ShieldCheck size={11} />
                            Aadhaar {agreement.maskedAadhaar}
                          </span>
                        )}
                        {(agreement.auditTrail?.auditTrailPdfKey || agreement.auditTrail?.termsConsent?.agreed) && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-teal-700 border border-teal-200">
                            <FileCheck2 size={11} />
                            Audit Verified
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {agreement.auditTrail?.auditTrailPdfKey && (
                    <a
                      href={`/api/agreements/${agreement.id}/pdf?kind=audit&download=1`}
                      className="w-full py-2 px-4 rounded-xl bg-white hover:bg-teal-50 text-teal-800 border border-teal-200 text-xs font-bold shadow-2xs transition-colors flex items-center justify-center gap-2"
                    >
                      <Download size={14} />
                      Download Audit Trail Certificate (PDF)
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={isPrinting}
                    onClick={handlePrint}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {isPrinting ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
                    {isPrinting ? 'Preparing PDF...' : '1-Click Print Final PDF'}
                  </button>

                  <button
                    type="button"
                    disabled={isSendingSignedPdf || !agreement.signerMobile}
                    onClick={handleSendSignedPdfMeta}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1eb856] text-white text-xs font-bold shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isSendingSignedPdf ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    {isSendingSignedPdf ? 'Sending PDF via WhatsApp...' : 'Auto-Send Signed PDF on WhatsApp'}
                  </button>

                  <button
                    type="button"
                    onClick={handleSharePdf}
                    className="w-full py-2 px-4 rounded-xl bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Share2 size={13} />
                    Share PDF File (Phone Share Menu)
                  </button>

                  <div className="flex flex-col gap-1.5 rounded-xl bg-white/85 border border-emerald-200 p-2.5 text-[10.5px] font-semibold">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">1. Aadhaar OTP Sign</span>
                      <span className="text-emerald-700 font-bold">
                        {agreement.status === 'OFFLINE_SIGNED' ? 'Wet-Sign ✓' : 'Verified ✓'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">2. Drive + R2 Archive</span>
                      <span className={agreement.auditTrail?.drivePath ? 'text-emerald-700 font-bold' : agreement.signedPdfKey ? 'text-amber-700 font-bold' : 'text-amber-700 font-bold'}>
                        {agreement.auditTrail?.drivePath ? 'Drive Saved ✓' : agreement.signedPdfKey ? 'R2 Only (Not in Drive)' : 'Pending'}
                      </span>
                    </div>
                    {!agreement.auditTrail?.drivePath && (agreement.signedPdfKey || agreement.unsignedPdfKey) && (
                      <div className="flex flex-col gap-1">
                        {agreement.auditTrail?.driveError && (
                          <div className="text-[10px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1 break-words">
                            Drive error: {agreement.auditTrail.driveError}
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={isRetryingDrive}
                          onClick={handleRetryDriveSync}
                          className="w-full py-1.5 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold flex items-center justify-center gap-1 disabled:opacity-60 cursor-pointer"
                        >
                          <RefreshCw size={11} className={isRetryingDrive ? 'animate-spin' : ''} />
                          {isRetryingDrive ? 'Saving to Drive...' : 'Save / Retry Google Drive Now'}
                        </button>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">3. WhatsApp Bill</span>
                      <span className={
                        waLog?.status === 'SENT'
                          ? 'text-emerald-700 font-bold'
                          : waLog?.status === 'FAILED'
                            ? 'text-rose-700 font-bold'
                            : 'text-slate-500 font-bold'
                      }>
                        {waLog?.status === 'SENT'
                          ? waLog.provider === 'META_CLOUD_DOC'
                            ? 'PDF Sent ✓'
                            : 'Sent ✓'
                          : waLog?.status === 'FAILED'
                            ? 'Failed (Tap Below)'
                            : agreement.signerMobile
                              ? 'Tap Send Below'
                              : 'No Mobile'}
                      </span>
                    </div>
                    {waLog?.status === 'FAILED' && waLog.errorMessage && (
                      <div className="text-[10px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1 break-words">
                        {waLog.errorMessage}
                      </div>
                    )}
                  </div>

                  {agreement.auditTrail?.drivePath && (
                    <div className="text-[10px] font-semibold text-teal-800 bg-white/80 border border-teal-200 rounded-lg px-2.5 py-1.5 break-all">
                      Drive Archived: {agreement.auditTrail.drivePath}
                    </div>
                  )}

                  {canShowOriginalPdf && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => { setViewMode('ORIGINAL'); setMobileTab('PREVIEW'); }}
                        className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                          viewMode === 'ORIGINAL'
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                      >
                        Original A4 PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => { setViewMode('PDF'); setMobileTab('PREVIEW'); }}
                        className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                          viewMode !== 'ORIGINAL'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                        }`}
                      >
                        Uploaded Sign
                      </button>
                    </div>
                  )}

                  {agreement.status === 'OFFLINE_SIGNED' && (
                    <button
                      type="button"
                      disabled={isCancellingOffline}
                      onClick={handleCancelOfflineSigned}
                      className="w-full py-2 px-3 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      {isCancellingOffline ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}
                      Revert to Unsigned Draft
                    </button>
                  )}
                </div>
              )}

              {/* STEP 1 CARD: DIGITAL SIGNING (Unsigned Customer Deals) */}
              {isCustomerDeal && !isSigned && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase font-black tracking-wider text-slate-600">
                      Get Customer Signature
                    </span>
                    <div className="flex items-center gap-1.5">
                      {agreement.auditTrail?.termsConsent?.agreed && (
                        <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <CheckCircle2 size={10} />
                          Terms ✓
                        </span>
                      )}
                      {agreement.status === 'PENDING_SIGN' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-full">
                          <Loader2 size={10} className="animate-spin" />
                          Live
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-400">
                          Aadhaar / Virtual
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Live Pending Verification Banner (Prevents staff from thinking unsigned QR = done!) */}
                  {agreement.status === 'PENDING_SIGN' && (
                    <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 flex flex-col gap-2">
                      <div className="flex items-start gap-2 text-[11px] font-bold text-amber-950">
                        <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                        <span className="leading-snug">
                          NOT Signed Yet — Waiting for customer e-Sign verification.
                          {agreement.auditTrail?.invitationExpiryDate && (
                            <span className="block text-[10px] font-semibold text-amber-800 mt-0.5">
                              Link valid till: {agreement.auditTrail.invitationExpiryDate}
                            </span>
                          )}
                        </span>
                      </div>
                      {lastSyncNote && (
                        <div className="text-[10px] font-semibold text-amber-900 bg-white/80 border border-amber-200 rounded-lg px-2.5 py-1.5">
                          {lastSyncNote}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={isCheckingStatus}
                        onClick={handleCheckStatusNow}
                        className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw size={12} className={isCheckingStatus ? 'animate-spin' : ''} />
                        <span>{isCheckingStatus ? 'Checking Leegality...' : 'Check e-Sign Status Now'}</span>
                      </button>
                    </div>
                  )}

                  {/* Hero Primary CTA (or Generate Draft PDF first when unsignedPdfKey is missing) */}
                  {!agreement.unsignedPdfKey && !agreement.signedPdfKey ? (
                    <button
                      type="button"
                      disabled={isRegenerating}
                      onClick={handleRefreshPdf}
                      className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer text-xs sm:text-sm font-black"
                    >
                      <RefreshCw size={16} className={isRegenerating ? 'animate-spin' : ''} />
                      <span>{isRegenerating ? 'Generating Draft PDF...' : 'Generate Draft PDF First'}</span>
                    </button>
                  ) : (
                    <>
                      {mustSavePdfFirst && (
                        <div className={`rounded-xl border px-3 py-2 text-[11px] font-bold flex items-start gap-2 ${isAddressRequired && !hasAddress ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
                          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                          <span>
                            {isAddressRequired && !hasAddress
                              ? 'Enter or scan Customer Full Address in "Edit PDF Details" above first.'
                              : 'Changes not saved on PDF yet — tap "Save & Regenerate PDF" above to unlock e-Sign.'}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={mustSavePdfFirst || isStartingEsign || isResendingLink || (!agreement.signingUrl && !/^[6-9]\d{9}$/.test(String(agreement.signerMobile || '').replace(/\D/g, '').slice(-10)))}
                        onClick={handleStartInAppEsign}
                        className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-sm shadow-emerald-600/20 transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
                      >
                        {isStartingEsign ? (
                          <Loader2 size={18} className="animate-spin shrink-0" />
                        ) : (
                          <Fingerprint size={18} className="shrink-0" />
                        )}
                        <div className="text-left leading-tight">
                          <div className="text-xs sm:text-sm font-black">
                            {agreement.signingUrl
                              ? canEmbedSigningUrl
                                ? 'Open Sandbox e-Sign Screen'
                                : 'Open e-Sign (QR / Tab)'
                              : 'Start e-Sign'}
                          </div>
                          <div className="text-[10px] font-medium text-emerald-100">
                            With Terms &amp; Conditions → Aadhaar / Virtual Sign
                          </div>
                        </div>
                      </button>

                      {/* Secondary bypass option: open raw Leegality link without Terms & Conditions */}
                      <button
                        type="button"
                        disabled={mustSavePdfFirst || isStartingEsign || isResendingLink || (!agreement.signingUrl && !/^[6-9]\d{9}$/.test(String(agreement.signerMobile || '').replace(/\D/g, '').slice(-10)))}
                        onClick={handleOpenDirectEsignWithoutTerms}
                        className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <ExternalLink size={12} />
                        <span>Direct e-Sign (Without Terms &amp; Conditions)</span>
                      </button>
                    </>
                  )}

                  {!agreement.signingUrl && !/^[6-9]\d{9}$/.test(String(agreement.signerMobile || '').replace(/\D/g, '').slice(-10)) && (
                    <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                      Valid 10-digit customer mobile number is required to start e-Sign. Edit the vehicle/deal details first.
                    </div>
                  )}

                  {/* 1-Tap Re-Send Banner for Failed / Expired / Rejected Sessions */}
                  {['FAILED', 'EXPIRED', 'REJECTED'].includes(agreement.status) && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex flex-col gap-2">
                      <div className="flex items-start gap-2 text-[11px] font-bold text-rose-900">
                        <AlertTriangle size={14} className="text-rose-600 shrink-0 mt-0.5" />
                        <span className="leading-snug">
                          {agreement.failureReason ||
                            `Previous e-Sign session ${agreement.status.toLowerCase()}. Create & re-send a fresh link.`}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isResendingLink || isStartingEsign}
                        onClick={() => handleResendFreshLink('WHATSAPP')}
                        className="w-full py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {isResendingLink ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <RotateCcw size={13} />
                        )}
                        <span>
                          {isResendingLink ? 'Creating Fresh Link...' : '1-Tap Re-Send Signing Link'}
                        </span>
                      </button>
                    </div>
                  )}

                </div>
              )}

              {/* DEALER MODE CARD */}
              {!isCustomerDeal && !isSigned && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3">
                  <ShieldCheck size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-black text-amber-900">Dealer Fast Mode</div>
                    <p className="text-[11px] text-amber-800/80 leading-snug mt-0.5 m-0">
                      Aadhaar OTP e-Sign is skipped for dealer transactions. Print or share the agreement PDF directly.
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 2 CARD: SEND & SHARE (Single unified language toggle!) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase font-black tracking-wider text-slate-600">
                    Send &amp; Share
                  </span>
                  {(agreement.signerMobile || (isCustomerDeal && !isSigned)) && (
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setMsgLang('EN')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all ${
                          msgLang === 'EN' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        EN
                      </button>
                      <button
                        type="button"
                        onClick={() => setMsgLang('GU')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all ${
                          msgLang === 'GU' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        ગુજરાતી
                      </button>
                    </div>
                  )}
                </div>

                {/* Primary Phone-Deal Button (unsigned customer) OR Share PDF (signed/dealer) */}
                {isCustomerDeal && !isSigned ? (
                  <button
                    type="button"
                    disabled={mustSavePdfFirst || isSendingLink || termsBusy}
                    onClick={() =>
                      agreement.auditTrail?.termsConsent?.agreed
                        ? handleSendLink('WHATSAPP')
                        : handleTermsConsent('whatsapp')
                    }
                    className="w-full py-2.5 px-3.5 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {isSendingLink || termsBusy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    <span>
                      {agreement.auditTrail?.termsConsent?.agreed
                        ? `Send e-Sign Link on WhatsApp (${msgLang})`
                        : 'Send 1-Link (Terms → e-Sign) on WhatsApp'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSharePdf}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-2"
                  >
                    <Share2 size={14} />
                    <span>Share PDF Document</span>
                  </button>
                )}

                {/* Compact Secondary Share Options */}
                {(agreement.signerMobile || (isCustomerDeal && !isSigned)) && (
                  <div
                    className={`grid gap-2 ${
                      agreement.signerMobile && isCustomerDeal && !isSigned
                        ? 'grid-cols-2'
                        : 'grid-cols-1'
                    }`}
                  >
                    {agreement.signerMobile && (
                      <button
                        type="button"
                        disabled={isSendingConfirm}
                        onClick={() => handleSendConfirmation('WHATSAPP')}
                        className="py-2 px-2 rounded-xl bg-green-50 hover:bg-green-100 border border-green-200 text-green-800 text-[11px] font-bold transition-colors flex items-center justify-center gap-1 disabled:opacity-60"
                        title="Send Deal Confirmation on WhatsApp"
                      >
                        <MessageSquare size={12} />
                        <span>{isCustomerDeal && !isSigned ? 'Receipt' : 'WhatsApp'}</span>
                      </button>
                    )}
                    {isCustomerDeal && !isSigned && (
                      <button
                        type="button"
                        onClick={handleSharePdf}
                        className="py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-bold transition-colors flex items-center justify-center gap-1"
                        title="Share PDF file"
                      >
                        <Share2 size={12} />
                        <span>Share PDF</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Compact Quick Document Utilities (useful on mobile when Actions tab is active) */}
              {!isSigned && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                      Offline Wet-Sign (Paper Backup)
                    </span>
                    <button
                      type="button"
                      disabled={isUploadingOffline}
                      onClick={() => offlineInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[10.5px] font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {isUploadingOffline ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                      Wet-Sign Upload
                    </button>
                  </div>
                  <p className="m-0 text-[10px] text-amber-800/80 leading-snug">
                    Upload a customer signature photo (or signed PDF). You will preview it inside the{' '}
                    <span className="font-bold">
                      {agreement.agreementType === 'PURCHASE' ? 'Seller' : 'Buyer'} box
                    </span>{' '}
                    and confirm before saving to Google Drive.
                  </p>
                  {isUploadingOffline && (
                    <div className="rounded-xl bg-white border border-amber-300 p-2.5 flex items-center gap-2 text-[10.5px] font-bold text-amber-900">
                      <Loader2 size={13} className="animate-spin shrink-0" />
                      <span>Preparing signed PDF preview...</span>
                    </div>
                  )}
                  {wetPreview?.blobUrl && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-2.5 flex flex-col gap-2">
                      <div className="text-[10.5px] font-bold text-emerald-900 leading-snug">
                        Preview ready! Check signature on PDF &amp; confirm to close deal &amp; save to Drive.
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isConfirmingWet || isSwitchingWetMode}
                          onClick={handleCancelPendingOffline}
                          className="flex-1 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-bold hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isConfirmingWet || isSwitchingWetMode}
                          onClick={handleConfirmOfflineUpload}
                          className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {isConfirmingWet ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                          {isConfirmingWet ? 'Saving...' : 'Confirm & Save'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="lg:hidden grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isPrinting}
                  onClick={handlePrint}
                  className="py-2.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center gap-1.5"
                >
                  <Printer size={13} />
                  Print
                </button>
                <a
                  href={`${pdfUrl}&download=1`}
                  onClick={(e) => {
                    if (!guardPdfSaved()) e.preventDefault();
                  }}
                  className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5"
                >
                  <Download size={13} />
                  Save
                </a>
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (!guardPdfSaved()) e.preventDefault();
                  }}
                  className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5"
                >
                  <ExternalLink size={13} />
                  Open
                </a>
              </div>
            </div>

            {/* Bottom Done Footer */}
            <div className="p-4 border-t border-slate-200/80 bg-slate-50/70 shrink-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 truncate">
                <ShieldCheck size={13} className="text-indigo-500 shrink-0" />
                <span className="truncate">Hariram Motors Vault</span>
              </div>
              <button
                type="button"
                onClick={handleModalClose}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors shrink-0"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
