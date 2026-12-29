'use client';

import { Clock, AlertTriangle, FileCheck2, Fingerprint, Loader2, Printer } from 'lucide-react';

export const CORE_DOC_NAMES = [
  'RC Book',
  'Aadhar Card',
  'PAN Card',
  'NOC',
  'Second Key',
  'TTO',
  'Insurance',
];

export const AGREEMENT_STATUS_LABELS = {
  COMPLETED: 'Signed',
  OFFLINE_SIGNED: 'Offline Signed',
  PENDING_SIGN: 'Waiting OTP',
  CUSTOMER_SIGNED: 'Customer Signed',
  DRAFT: 'Draft',
  FAILED: 'Retry e-Sign',
  EXPIRED: 'Expired',
};

export function filterRealReceivedDocs(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((d) => typeof d === 'string' && d.trim() !== '' && !d.startsWith('__'));
}

export function parseLegacyDocMarkers(list) {
  const safeList = Array.isArray(list) ? list : [];
  const read = (prefix) => {
    const hit = safeList.find((d) => typeof d === 'string' && d.startsWith(prefix));
    return hit ? hit.slice(prefix.length).trim() : '';
  };
  const legacyPhotoCount = safeList.filter(
    (d) => typeof d === 'string' && (d.startsWith('__MEGA_PHOTO__:') || d.startsWith('__PHOTO__:'))
  ).length;
  const info = {
    purchaseFrom: read('__PURCHASE_FROM__:'),
    sellerName: read('__SELLER_NAME__:'),
    sellerMobile: read('__SELLER_MOBILE__:'),
    sellerAddress: read('__SELLER_ADDRESS__:'),
    aadhaarLast4: read('__AADHAAR_LAST4__:').replace(/\D/g, '').slice(-4),
    panLast4: read('__PAN_LAST4__:').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-4),
    legacyPhotoCount,
  };
  info.hasAny = Boolean(
    info.sellerName ||
      info.sellerMobile ||
      info.sellerAddress ||
      info.aadhaarLast4 ||
      info.panLast4 ||
      info.legacyPhotoCount > 0
  );
  return info;
}

export function getDocsCompleteness(car) {
  const received = filterRealReceivedDocs(car?.receivedDocs);
  const uploaded = Array.isArray(car?.uploadedDocs) ? car.uploadedDocs : [];
  const allLower = [...received, ...uploaded.map((u) => u?.docType).filter(Boolean)].map((d) =>
    String(d).trim().toLowerCase()
  );
  const hasPan = allLower.some((d) => d === 'pan card' || d === 'pan');
  const activeCore = hasPan
    ? CORE_DOC_NAMES
    : CORE_DOC_NAMES.filter((c) => c.toLowerCase() !== 'pan card');
  const uniqueSet = new Set(
    allLower.filter((d) => activeCore.some((c) => c.toLowerCase() === d))
  );
  const receivedCoreCount = received.filter((d) =>
    activeCore.some((c) => c.toLowerCase() === String(d).trim().toLowerCase())
  ).length;
  const total = activeCore.length; // 6/6 when optional PAN omitted, 7/7 when PAN included
  const count = Math.min(total, Math.max(receivedCoreCount, uniqueSet.size));
  const pct = Math.round((count / total) * 100);
  return { count, total, pct };
}

export function getAgreementStatusSummary(car, mode = 'PURCHASE') {
  const agreements = Array.isArray(car?.agreements) ? car.agreements : [];
  const targetAgr =
    mode === 'SALE'
      ? agreements.find((a) => a.agreementType === 'SALE') || null
      : agreements.find((a) => a.agreementType === 'PURCHASE') || null;
  const isSigned = targetAgr
    ? ['COMPLETED', 'OFFLINE_SIGNED'].includes(targetAgr.status)
    : false;
  const isCustomer =
    mode === 'SALE' ? car?.salePartyType !== 'DEALER' : car?.purchasePartyType !== 'DEALER';
  const hasPendingAgr = agreements.some(
    (a) => a.partyType !== 'DEALER' && !['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)
  );
  const needsCustomerEsign =
    mode === 'SALE'
      ? isCustomer && (!targetAgr || !isSigned)
      : isCustomer && (!targetAgr || hasPendingAgr);
  const statusLabel = targetAgr?.status
    ? AGREEMENT_STATUS_LABELS[targetAgr.status] || targetAgr.status.replace(/_/g, ' ')
    : isCustomer
    ? mode === 'SALE'
      ? 'No PDF'
      : 'Pending e-Sign'
    : 'No OTP';

  return {
    agreement: targetAgr,
    purchaseAgr: targetAgr,
    isSigned,
    isCustomer,
    partyLabel: isCustomer ? 'Customer' : 'Dealer',
    statusLabel,
    needsCustomerEsign,
    isDealer: !isCustomer && !needsCustomerEsign,
  };
}

export function calculateDaysInStock(purchaseDate) {
  if (!purchaseDate) return null;
  const diffMs = Math.max(0, Date.now() - new Date(purchaseDate).getTime());
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

/**
 * Miniature Indian HSRP-style registration plate pill (high contrast light & dark).
 */
export function IndianPlateBadge({ registration, compact = false }) {
  const clean = (registration || '').toString().trim().toUpperCase();
  const isUnreg = !clean;

  return (
    <span
      className={`inline-flex items-stretch overflow-hidden rounded-[5px] border border-slate-300/90 dark:border-slate-600/80 bg-white dark:bg-slate-800 shadow-[0_1px_1px_rgba(15,23,42,0.06)] shrink-0 ${
        compact ? 'text-[10px]' : 'text-[11px]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex items-center justify-center bg-[#1d4ed8] text-white font-bold tracking-tighter select-none ${
          compact ? 'px-1 text-[7px]' : 'px-1.5 text-[7.5px]'
        }`}
      >
        IN
      </span>
      <span
        className={`num font-mono font-bold tracking-[0.04em] whitespace-nowrap ${
          isUnreg
            ? 'text-slate-400 dark:text-slate-500'
            : 'text-slate-900 dark:text-slate-100'
        } ${compact ? 'px-1.5 py-[1px]' : 'px-2 py-[2px]'}`}
      >
        {isUnreg ? 'UNREG' : clean}
      </span>
    </span>
  );
}

/**
 * Aging heat badge: <30d emerald, 30–60d amber, >60d rose.
 */
export function VehicleAgeBadge({ days, isLegacy = false, compact = false }) {
  if (isLegacy) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border border-[var(--erp-warning-border)]">
        Old
      </span>
    );
  }
  if (days === null || days === undefined) {
    return <span className="text-[var(--erp-text-muted)] text-xs">—</span>;
  }

  const tone =
    days > 60
      ? 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border-[var(--erp-danger-border)]'
      : days > 30
      ? 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]'
      : 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]';

  return (
    <span
      className={`num inline-flex items-center gap-1 font-semibold rounded-md border whitespace-nowrap ${tone} ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
      }`}
    >
      <Clock size={compact ? 10 : 11} className="shrink-0" />
      <span>{days}d</span>
      {days > 60 && !compact && <AlertTriangle size={11} className="shrink-0" />}
    </span>
  );
}

/**
 * Compact document completeness bar (e.g., 5/7 Docs).
 */
export function DocsScoreMeter({ car, align = 'left' }) {
  const { count, total, pct } = getDocsCompleteness(car);
  const textTone =
    count === 0
      ? 'text-[var(--erp-danger)]'
      : count === total
      ? 'text-[var(--erp-success)]'
      : 'text-[var(--erp-warning)]';
  const barBg =
    count === 0 ? 'bg-rose-500' : count === total ? 'bg-emerald-500' : 'bg-amber-500';

  return (
    <div
      className={`inline-flex flex-col gap-1 ${align === 'right' ? 'items-end' : 'items-start'}`}
      title={`${count} of ${total} core documents recorded`}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold leading-none whitespace-nowrap">
        <span className={`num ${textTone}`}>
          {count}/{total}
        </span>
        <span className="text-[var(--erp-text-muted)] text-[10px] font-medium">docs</span>
      </div>
      <div className="w-16 h-1.5 rounded-full bg-[var(--erp-surface-subtle)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barBg}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Customer vs Dealer badge (clean subtle tint, never shouting).
 */
export function PartyChip({ isCustomer }) {
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap ${
        isCustomer
          ? 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border-[var(--erp-accent-border)]'
          : 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]'
      }`}
    >
      {isCustomer ? 'Customer' : 'Dealer'}
    </span>
  );
}

/**
 * Dedicated Agreement status & 1-tap open/generate PDF button.
 */
export function AgreementActionPill({
  summary,
  isBusy = false,
  onClick,
  fullWidth = false,
  labelOverride = '',
}) {
  const { agreement, isSigned, needsCustomerEsign, statusLabel } = summary;
  const tone = isSigned
    ? 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)] hover:brightness-95'
    : needsCustomerEsign
    ? 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)] hover:brightness-95'
    : 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border-[var(--erp-border)] hover:border-[var(--erp-border-strong)]';

  const text = labelOverride || (agreement ? statusLabel : statusLabel);

  return (
    <button
      type="button"
      disabled={isBusy}
      onClick={onClick}
      title={agreement ? 'View / Print Agreement PDF' : 'Generate Agreement PDF'}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-bold transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap active:scale-[0.98] ${
        fullWidth ? 'w-full h-10 px-3 text-xs' : 'px-2.5 py-1.5 text-[11px]'
      } ${tone}`}
    >
      {isBusy ? (
        <Loader2 size={12} className="animate-spin shrink-0" />
      ) : isSigned ? (
        <FileCheck2 size={12} className="shrink-0" />
      ) : agreement ? (
        <Printer size={12} className="shrink-0" />
      ) : (
        <Fingerprint size={12} className="shrink-0" />
      )}
      <span>{text}</span>
    </button>
  );
}
