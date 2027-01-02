'use client';

import { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  FileCheck2,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Coins,
  ExternalLink,
  Fingerprint,
  Send,
  RefreshCw,
  MessageSquare,
  Download,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getAllAgreementsHub,
  createTermsConsentLink,
  sendEsignLinkToCustomer,
  sendDealConfirmationNotification,
  resendSignedAgreementPdf,
} from '@/actions/agreements';
import { retryMessageLog } from '@/actions/health';

const AgreementPreviewModal = dynamic(() => import('@/app/inventory/AgreementPreviewModal'), {
  ssr: false,
});

const STATUS_BADGE = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  PENDING_SIGN: 'bg-amber-50 text-amber-800 border-amber-200',
  CUSTOMER_SIGNED: 'bg-blue-50 text-blue-700 border-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OFFLINE_SIGNED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
  EXPIRED: 'bg-slate-100 text-slate-500 border-slate-200',
};

const TYPE_BADGE = {
  PURCHASE: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  SALE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  BOOKING_TOKEN: 'bg-blue-50 text-blue-700 border-blue-200',
};

const TYPE_LABEL = {
  PURCHASE: 'Purchase',
  SALE: 'Sale',
  BOOKING_TOKEN: 'Token',
};

function csvSafeCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmed = raw.replace(/\r?\n/g, ' ');
  // Guard against spreadsheet formula injection
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export default function AgreementsClient({ initialAgreements = [], initialSummary }) {
  const [agreements, setAgreements] = useState(initialAgreements);
  const [unitCostInr] = useState(Number(initialSummary?.unitCostInr || 25) || 25);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [resendingPdfId, setResendingPdfId] = useState(null);
  const [retryingLogId, setRetryingLogId] = useState(null);

  const [activeAgreement, setActiveAgreement] = useState(null);

  const refreshHub = async () => {
    setIsRefreshing(true);
    try {
      const res = await getAllAgreementsHub();
      if (res?.success) {
        setAgreements(res.agreements || []);
        toast.success('Agreements refreshed');
      } else {
        toast.error(res?.error || 'Could not refresh agreements');
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const summary = useMemo(() => {
    let signedCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let customerAttentionCount = 0;
    let customerPendingCount = 0;
    let customerFailedCount = 0;
    let customerEsignCount = 0;
    let dealerBypassCount = 0;
    for (const a of agreements) {
      if (['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)) signedCount += 1;
      if (a.status === 'PENDING_SIGN') pendingCount += 1;
      if (['FAILED', 'EXPIRED'].includes(a.status)) failedCount += 1;
      if (a.partyType !== 'DEALER') {
        if (a.status === 'PENDING_SIGN') {
          customerPendingCount += 1;
          customerAttentionCount += 1;
        } else if (['FAILED', 'EXPIRED'].includes(a.status)) {
          customerFailedCount += 1;
          customerAttentionCount += 1;
        }
      }
      if (a.partyType === 'DEALER') {
        dealerBypassCount += 1;
      } else if (
        a.esignProvider !== 'OFFLINE' &&
        ['COMPLETED', 'PENDING_SIGN', 'CUSTOMER_SIGNED'].includes(a.status)
      ) {
        customerEsignCount += 1;
      }
    }
    return {
      total: agreements.length,
      signedCount,
      pendingCount,
      failedCount,
      customerAttentionCount,
      customerPendingCount,
      customerFailedCount,
      unitCostInr,
      estimatedSpendInr: customerEsignCount * unitCostInr,
      dealerBypassCount,
      estimatedSavedInr: dealerBypassCount * unitCostInr,
    };
  }, [agreements, unitCostInr]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return agreements.filter((a) => {
      if (typeFilter !== 'ALL' && a.agreementType !== typeFilter) return false;
      if (statusFilter === 'SIGNED' && !['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)) {
        return false;
      } else if (statusFilter === 'FAILED' && !['FAILED', 'EXPIRED'].includes(a.status)) {
        return false;
      } else if (
        statusFilter !== 'ALL' &&
        statusFilter !== 'SIGNED' &&
        statusFilter !== 'FAILED' &&
        a.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${a.signerName || ''} ${a.signerMobile || ''} ${a.vehicleLabel || ''} ${a.auditTrail?.place || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [agreements, statusFilter, typeFilter, searchTerm]);

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      toast.error('No agreements to export for the current filters.');
      return;
    }
    const headers = [
      'Date',
      'Agreement ID',
      'Type',
      'Reg No',
      'Vehicle',
      'Party Type',
      'Signer Name',
      'Status',
      'Provider',
      'Signed At',
    ];
    const rows = filtered.map((a) => {
      const dateStr = a.createdAt
        ? new Date(a.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        : '';
      const signedAtStr = a.signedAt
        ? new Date(a.signedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        : '';
      const regNo =
        a.vehicle?.registration ||
        String(a.vehicleLabel || '').match(/\(([^)]+)\)\s*$/)?.[1] ||
        '';
      return [
        dateStr,
        a.id || '',
        TYPE_LABEL[a.agreementType] || a.agreementType || '',
        regNo,
        a.vehicleLabel || '',
        a.partyType || 'CUSTOMER',
        a.signerName || '',
        a.status || '',
        a.esignProvider || '',
        signedAtStr,
      ]
        .map(csvSafeCell)
        .join(',');
    });
    const csvContent = `\uFEFF${headers.map(csvSafeCell).join(',')}\r\n${rows.join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    link.href = url;
    link.setAttribute('download', `Hariram-Agreements-Register-${stamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} agreement(s) to CSV`);
  };

  const handleAgreementUpdated = (updated) => {
    if (!updated?.id) return;
    setActiveAgreement((prev) =>
      prev && prev.id === updated.id ? { ...prev, ...updated } : updated
    );
    setAgreements((prev) =>
      prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a))
    );
  };

  const handleQuickWhatsApp = async (agr) => {
    if (!agr?.signerMobile) {
      toast.error('No mobile number on this agreement.');
      return;
    }
    const isSigned = ['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status);
    const isAddressReq = agr.partyType !== 'DEALER' && agr.agreementType !== 'BOOKING_TOKEN';
    const savedAddress = String(agr?.auditTrail?.billBookDetails?.partyAddress || '').trim();
    if (!isSigned && isAddressReq && !savedAddress) {
      setActiveAgreement(agr);
      toast.error('Please add & save Customer Full Address before sending the link.');
      return;
    }
    setBusyId(agr.id);
    try {
      let res;
      if (!isSigned && agr.partyType !== 'DEALER') {
        const agreedAlready = Boolean(agr?.auditTrail?.termsConsent?.agreed);
        if (!agreedAlready) {
          res = await createTermsConsentLink({ agreementId: agr.id });
          if (res?.agreement) handleAgreementUpdated(res.agreement);
          if (res?.success && res?.whatsappUrl) {
            window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
            toast.success(
              res.hasSigningUrl
                ? 'Opened WhatsApp with 1-link (Terms → e-Sign)!'
                : 'Opened WhatsApp with Terms consent link!'
            );
            return;
          }
          toast.error(res?.error || 'Could not create customer link');
          return;
        }
        res = await sendEsignLinkToCustomer({ agreementId: agr.id, channel: 'WHATSAPP', lang: 'EN' });
      } else {
        res = await sendDealConfirmationNotification({ agreementId: agr.id, channel: 'WHATSAPP', lang: 'EN' });
      }

      if (res?.agreement) handleAgreementUpdated(res.agreement);
      if (res?.success && !res?.isMock) {
        toast.success('Sent on WhatsApp!');
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success('Opened WhatsApp link');
      } else {
        toast.error(res?.error || 'Could not send message');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleResendSignedPdf = async (agr) => {
    if (!agr?.id || resendingPdfId) return;
    setResendingPdfId(agr.id);
    try {
      const res = await resendSignedAgreementPdf(agr.id, 'EN');
      if (res?.success && !res?.isMock) {
        toast.success(`Signed PDF sent on WhatsApp (${res.fileName || 'PDF'})`);
        refreshHub();
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success(res?.error || 'Opened manual WhatsApp fallback');
      } else {
        toast.error(res?.error || 'Could not resend signed PDF');
      }
    } finally {
      setResendingPdfId(null);
    }
  };

  const handleRetryMessage = async (agrId, logId) => {
    if (!logId || retryingLogId) return;
    setRetryingLogId(logId);
    try {
      const res = await retryMessageLog(logId);
      if (res?.success) {
        const nextStatus = res.isMock ? 'QUEUED' : 'SENT';
        setAgreements((prev) =>
          prev.map((a) => {
            if (a.id !== agrId) return a;
            const logs = Array.isArray(a.messageLogs) ? [...a.messageLogs] : [];
            if (logs[0]?.id === logId) {
              logs[0] = {
                ...logs[0],
                status: nextStatus,
                provider: res.isMock ? 'MOCK' : logs[0].provider,
              };
            }
            return { ...a, messageLogs: logs };
          })
        );
        toast.success(
          res.alreadySentRecently
            ? 'Already sent recently — skipped duplicate.'
            : res.isMock
              ? 'Saved in Test Mode (no live SMS/WhatsApp connected yet — use manual WhatsApp)'
              : 'Message re-sent successfully!'
        );
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success('Opened manual WhatsApp/SMS fallback link');
      } else {
        toast.error(res?.error || 'Could not retry message');
      }
    } finally {
      setRetryingLogId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6 pb-24 md:pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/20 shrink-0">
            <FileCheck2 size={22} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight m-0">
              Agreements &amp; e-Sign Hub
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium m-0 mt-0.5">
              Track every Purchase, Sale &amp; Token PDF, e-Sign status, and delivery message in one place.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Download size={14} />
            Export CSV
          </button>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={refreshHub}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Deals</span>
            <FileCheck2 size={16} className="text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">{summary?.total || 0}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Purchase, Sale &amp; Token PDFs</div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Signed</span>
            <CheckCircle2 size={16} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400">{summary?.signedCount || 0}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">e-Sign &amp; offline archived</div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">Waiting OTP</span>
            <Clock size={16} className="text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-700 dark:text-amber-400">{summary?.pendingCount || 0}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {summary?.failedCount > 0 ? `${summary.failedCount} failed / expired` : 'Zero failed'}
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-indigo-50 to-emerald-50/70 dark:from-indigo-950/50 dark:to-emerald-950/30 border border-indigo-200/80 dark:border-indigo-800/60 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              e-Sign Cost / Saved
            </span>
            <Coins size={16} className="text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
            ₹{Number(summary?.estimatedSpendInr || 0).toLocaleString('en-IN')}{' '}
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
              / Saved ₹{Number(summary?.estimatedSavedInr || 0).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
            {summary?.dealerBypassCount || 0} dealer deal(s) skipped @ ₹{summary?.unitCostInr || 25}
          </div>
        </div>
      </div>

      {/* Pending Action Banner (Customer e-Signs needing follow-up) */}
      {summary.customerAttentionCount > 0 && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-700/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-100 leading-snug">
              <strong className="font-black">
                {summary.customerAttentionCount} Customer Agreement{summary.customerAttentionCount === 1 ? '' : 's'} need action
              </strong>
              <span className="text-amber-800 dark:text-amber-200/90 ml-1">
                ({summary.customerPendingCount} waiting OTP
                {summary.customerFailedCount > 0 ? ` · ${summary.customerFailedCount} failed / expired` : ''}).
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {summary.customerPendingCount > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter('PENDING_SIGN')}
                className="px-3 py-2 min-h-[38px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Show Waiting OTP
              </button>
            )}
            {summary.customerFailedCount > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter('FAILED')}
                className="px-3 py-2 min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Show Failed
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filters & Search */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs flex flex-col gap-3">
        <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search buyer, seller, mobile, car or reg no..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: 'All Types' },
              { id: 'PURCHASE', label: 'Purchase' },
              { id: 'SALE', label: 'Sale' },
              { id: 'BOOKING_TOKEN', label: 'Token' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors border ${typeFilter === t.id
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {[
            { id: 'ALL', label: 'All Status' },
            { id: 'DRAFT', label: 'Draft' },
            { id: 'PENDING_SIGN', label: 'Waiting OTP' },
            { id: 'SIGNED', label: 'Signed' },
            { id: 'FAILED', label: 'Failed / Expired' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusFilter(s.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors border ${statusFilter === s.id
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Agreements List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center gap-2">
            <AlertTriangle size={28} className="text-slate-300" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-300">No agreements found</div>
            <div className="text-xs text-slate-400">Try clearing filters or create a Buy, Sell, or Token deal.</div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((agr) => {
              const latestLog = agr.messageLogs?.[0] || null;
              const pdfUrl = `/api/agreements/${agr.id}/pdf`;
              return (
                <div
                  key={agr.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] uppercase font-black px-2 py-0.5 rounded-full border ${TYPE_BADGE[agr.agreementType] || TYPE_BADGE.SALE}`}>
                        {TYPE_LABEL[agr.agreementType] || agr.agreementType}
                      </span>
                      <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${STATUS_BADGE[agr.status] || STATUS_BADGE.DRAFT}`}>
                        {agr.status?.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {agr.partyType === 'DEALER' ? 'Dealer (₹0)' : 'Customer'}
                      </span>
                      {latestLog && (() => {
                        const isDryRun =
                          latestLog.status === 'QUEUED' || latestLog.provider === 'MOCK';
                        const displayStatus = isDryRun ? 'Test Mode' : latestLog.status;
                        return (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${latestLog.status === 'SENT' && !isDryRun
                                ? 'bg-emerald-50 text-emerald-700'
                                : latestLog.status === 'FAILED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-700'
                                }`}
                            >
                              <MessageSquare size={10} />
                              {latestLog.channel}: {displayStatus}
                            </span>
                            {latestLog.status === 'FAILED' && (
                              <button
                                type="button"
                                disabled={retryingLogId === latestLog.id}
                                onClick={() => handleRetryMessage(agr.id, latestLog.id)}
                                className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white transition-colors disabled:opacity-60 cursor-pointer"
                              >
                                <RefreshCw
                                  size={9}
                                  className={retryingLogId === latestLog.id ? 'animate-spin' : ''}
                                />
                                {retryingLogId === latestLog.id ? 'Retrying...' : 'Retry Send'}
                              </button>
                            )}
                          </span>
                        );
                      })()}
                    </div>

                    <div className="text-sm font-black text-slate-900 dark:text-white truncate">
                      {agr.vehicleLabel}
                    </div>

                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>Party: <strong className="text-slate-800 dark:text-slate-200">{agr.signerName}</strong></span>
                      {agr.signerMobile && <span>{agr.signerMobile}</span>}
                      <span>Amount: <strong className="text-slate-900 dark:text-white">₹{Number(agr.dealAmount || 0).toLocaleString('en-IN')}</strong></span>
                      <span>Place: {agr.auditTrail?.place || 'Surat, Gujarat'}</span>
                      {agr.createdAt && (
                        <span>
                          {new Date(agr.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {agr.signerMobile && (
                      <button
                        type="button"
                        disabled={busyId === agr.id}
                        onClick={() => handleQuickWhatsApp(agr)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-green-50 hover:bg-green-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-green-800 dark:text-emerald-300 border border-green-200 dark:border-emerald-800 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <Send size={13} />
                        {busyId === agr.id ? 'Sending...' : 'WhatsApp'}
                      </button>
                    )}
                    {agr.signerMobile && ['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status) && (
                      <button
                        type="button"
                        disabled={resendingPdfId === agr.id}
                        onClick={() => handleResendSignedPdf(agr)}
                        title="Resend signed PDF document on WhatsApp"
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <FileCheck2 size={13} />
                        {resendingPdfId === agr.id ? 'Sending...' : 'Send PDF'}
                      </button>
                    )}
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
                    >
                      <ExternalLink size={13} />
                      PDF
                    </a>
                    <button
                      type="button"
                      onClick={() => setActiveAgreement(agr)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <Fingerprint size={14} />
                      {['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status) ? 'View / Print' : 'Manage e-Sign'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AgreementPreviewModal
        isOpen={Boolean(activeAgreement)}
        onClose={() => setActiveAgreement(null)}
        agreement={activeAgreement}
        vehicleLabel={activeAgreement?.vehicleLabel || ''}
        onAgreementUpdated={handleAgreementUpdated}
      />
    </div>
  );
}
