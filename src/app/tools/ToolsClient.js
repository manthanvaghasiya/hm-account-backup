'use client';

import { useState } from 'react';
import {
  Wrench,
  Lock,
  Unlock,
  SearchCheck,
  MessageSquare,
  Cloud,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  lockDailyClosing,
  unlockDailyClosing,
  checkDuplicateExpense,
  sendDuePaymentReminder,
  getDriveArchiveStatus,
  syncAllMissingToGoogleDrive,
} from '@/actions/tools';
import { checkWhatsAppTemplateStatuses } from '@/actions/health';
import { PageHeader, Card, KpiCard, StatusBadge, Button, EmptyState } from '@/components/ui';

export default function ToolsClient({ initialData, loadError }) {
  const [data, setData] = useState(initialData);
  const [lockDate, setLockDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lockBusy, setLockBusy] = useState(false);

  const [dupForm, setDupForm] = useState({
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    description: '',
  });
  const [dupBusy, setDupBusy] = useState(false);
  const [dupResults, setDupResults] = useState(null);
  const [sendingId, setSendingId] = useState(null);
  const [waBusy, setWaBusy] = useState(false);
  const [waTemplates, setWaTemplates] = useState(null);
  const [waError, setWaError] = useState(null);
  const [driveStatus, setDriveStatus] = useState(null);
  const [driveAuditBusy, setDriveAuditBusy] = useState(false);
  const [driveSyncBusy, setDriveSyncBusy] = useState(false);
  const [driveYearFilter, setDriveYearFilter] = useState('ALL');
  const [driveSyncResult, setDriveSyncResult] = useState(null);

  const handleCheckDriveStatus = async (year = driveYearFilter) => {
    setDriveAuditBusy(true);
    try {
      const res = await getDriveArchiveStatus({ yearFilter: year });
      if (res?.success) {
        setDriveStatus(res);
      } else {
        toast.error(res?.error || 'Could not audit Google Drive status.');
      }
    } finally {
      setDriveAuditBusy(false);
    }
  };

  const handleSyncMissingToDrive = async () => {
    setDriveSyncBusy(true);
    setDriveSyncResult(null);
    try {
      const res = await syncAllMissingToGoogleDrive({ yearFilter: driveYearFilter, maxItems: 10 });
      if (res?.success) {
        setDriveSyncResult(res);
        toast.success(
          `Synced ${res.syncedAgreements} agreement(s) & ${res.syncedVehicles} car doc packet(s)!`
        );
        await handleCheckDriveStatus(driveYearFilter);
      } else {
        toast.error(res?.error || 'Google Drive sync failed.');
      }
    } finally {
      setDriveSyncBusy(false);
    }
  };

  const handleCheckWaTemplates = async () => {
    setWaBusy(true);
    setWaError(null);
    try {
      const res = await checkWhatsAppTemplateStatuses();
      if (res?.success) {
        setWaTemplates(res.templates || []);
        toast.success(`Loaded ${(res.templates || []).length} WhatsApp template(s).`);
      } else {
        setWaError(res?.error || 'Could not load Meta templates.');
        toast.error(res?.error || 'Could not load Meta templates.');
      }
    } finally {
      setWaBusy(false);
    }
  };

  if (loadError && !data) {
    return (
      <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">
        <EmptyState icon={AlertTriangle} title="Unable to load Admin Tools" description={loadError} />
      </div>
    );
  }

  const handleLock = async () => {
    setLockBusy(true);
    try {
      const res = await lockDailyClosing(lockDate);
      if (res?.success) {
        toast.success(`Daily closing locked through ${res.day}`);
        setData((prev) => ({
          ...prev,
          lockedUntil: !prev?.lockedUntil || res.day > prev.lockedUntil ? res.day : prev.lockedUntil,
          closings: [
            { id: res.day, closeDate: res.day, lockedBy: 'You', lockedAt: new Date().toISOString(), balances: res.balances || {} },
            ...(prev?.closings || []).filter((c) => c.closeDate !== res.day),
          ],
        }));
      } else {
        toast.error(res?.error || 'Could not lock day');
      }
    } finally {
      setLockBusy(false);
    }
  };

  const handleUnlock = async () => {
    setLockBusy(true);
    try {
      const res = await unlockDailyClosing(lockDate);
      if (res?.success) {
        toast.success(`Unlocked ${lockDate}`);
        setData((prev) => {
          const nextClosings = (prev?.closings || []).filter((c) => c.closeDate !== lockDate);
          return {
            ...prev,
            closings: nextClosings,
            lockedUntil: nextClosings[0]?.closeDate || null,
          };
        });
      } else {
        toast.error(res?.error || 'Could not unlock day');
      }
    } finally {
      setLockBusy(false);
    }
  };

  const handleCheckDuplicate = async (e) => {
    e.preventDefault();
    setDupBusy(true);
    try {
      const res = await checkDuplicateExpense(dupForm);
      if (res?.success) {
        setDupResults(res.duplicates || []);
      } else {
        toast.error(res?.error || 'Duplicate check failed');
      }
    } finally {
      setDupBusy(false);
    }
  };

  const handleSendReminder = async (car) => {
    setSendingId(car.id);
    try {
      const res = await sendDuePaymentReminder(car.id);
      if (res?.success) {
        if (res.isMock && res.fallbackUrl) {
          window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
          toast.success('Test Mode — opened manual WhatsApp reminder');
        } else {
          toast.success('Due payment reminder sent!');
        }
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.error(res?.error || 'Opened manual WhatsApp fallback');
      } else {
        toast.error(res?.error || 'Could not send reminder');
      }
    } finally {
      setSendingId(null);
    }
  };

  const pendingList = data?.pendingReceivables || [];
  const auditLogs = data?.auditLogs || [];

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-6 pb-24 lg:pb-10">
      <PageHeader
        title="Admin Tools"
        subtitle="Daily closing locks, duplicate entry checks, due payment reminders, Google Drive mirror status, and audit trail."
        icon={Wrench}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          label="Closing Locked Until"
          value={data?.lockedUntil || 'Open'}
          sublabel="Blocks back-dated entries"
          icon={Lock}
          tone={data?.lockedUntil ? 'accent' : 'neutral'}
        />
        <KpiCard
          label="Pending Dues"
          value={String(pendingList.length)}
          sublabel="Sold cars with balance due"
          icon={MessageSquare}
          tone={pendingList.length > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label="Google Drive Mirror"
          value={data?.driveConfigured ? 'Connected' : 'Optional'}
          sublabel="Alongside Cloudflare R2"
          icon={Cloud}
          tone={data?.driveConfigured ? 'success' : 'neutral'}
        />
        <KpiCard
          label="Audit Events"
          value={String(auditLogs.length)}
          sublabel="Recent tracked admin actions"
          icon={ShieldCheck}
          tone="info"
        />
      </div>

      {/* Daily Closing Lock */}
      <Card
        title="Daily Closing Balance Lock"
        subtitle="Lock a completed day so staff cannot accidentally edit or back-date older entries."
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            aria-label="Closing lock date"
            value={lockDate}
            onChange={(e) => setLockDate(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-sm font-semibold text-[var(--erp-text-primary)] num"
          />
          <Button icon={Lock} loading={lockBusy} onClick={handleLock}>
            Lock Day
          </Button>
          <Button variant="secondary" icon={Unlock} loading={lockBusy} onClick={handleUnlock}>
            Unlock Day
          </Button>
        </div>

        {(data?.closings || []).length > 0 && (
          <div className="mt-4 divide-y divide-[var(--erp-border)] rounded-xl border border-[var(--erp-border)] overflow-hidden">
            {data.closings.slice(0, 5).map((c) => (
              <div key={c.closeDate} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="num font-semibold text-[var(--erp-text-primary)]">{c.closeDate}</span>
                <span className="text-[var(--erp-text-muted)]">Locked by {c.lockedBy}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Duplicate Entry Checker */}
      <Card
        title="Duplicate Entry Checker"
        subtitle="Check if an expense was already entered on the same date before recording it again."
      >
        <form onSubmit={handleCheckDuplicate} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="number"
            step="0.01"
            placeholder="Amount (₹)"
            value={dupForm.amount}
            onChange={(e) => setDupForm((p) => ({ ...p, amount: e.target.value }))}
            className="h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-sm font-medium text-[var(--erp-text-primary)] num"
          />
          <input
            type="date"
            value={dupForm.date}
            onChange={(e) => setDupForm((p) => ({ ...p, date: e.target.value }))}
            className="h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-sm font-medium text-[var(--erp-text-primary)] num"
          />
          <input
            type="text"
            placeholder="Description keyword"
            value={dupForm.description}
            onChange={(e) => setDupForm((p) => ({ ...p, description: e.target.value }))}
            className="h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-sm font-medium text-[var(--erp-text-primary)]"
          />
          <Button type="submit" icon={SearchCheck} loading={dupBusy}>
            Check Duplicates
          </Button>
        </form>

        {dupResults && (
          <div className="mt-3 text-xs">
            {dupResults.length === 0 ? (
              <p className="text-[var(--erp-success)] font-semibold m-0">No matching duplicate expenses found.</p>
            ) : (
              <div className="rounded-xl border border-[var(--erp-warning-border)] bg-[var(--erp-warning-soft)] p-3 space-y-1.5">
                <div className="font-semibold text-[var(--erp-warning)]">
                  Found {dupResults.length} matching entry(s):
                </div>
                {dupResults.map((d) => (
                  <div key={d.id} className="num text-[var(--erp-text-primary)]">
                    {d.date} · ₹{d.amount.toLocaleString('en-IN')} · {d.description} ({d.status})
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Due Payment Reminders */}
      <Card
        title="Pending Payment WhatsApp Reminders"
        subtitle="Send a polite WhatsApp reminder for sold vehicles with remaining customer/loan balance."
      >
        {pendingList.length === 0 ? (
          <EmptyState compact icon={MessageSquare} title="All caught up" description="No sold vehicles have pending sale balance right now." />
        ) : (
          <div className="divide-y divide-[var(--erp-border)]">
            {pendingList.map((car) => (
              <div key={car.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[var(--erp-text-primary)] truncate">
                    {car.make} {car.model} · <span className="num">{car.registration || 'UNREG'}</span>
                  </div>
                  <div className="text-xs text-[var(--erp-text-muted)] num">
                    {car.customerName || 'Customer'} · {car.customerMobile || 'No mobile'} · Due{' '}
                    <strong className="text-[var(--erp-warning)]">
                      ₹{car.salePendingBalance.toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>
                <Button
                  size="sm"
                  icon={MessageSquare}
                  loading={sendingId === car.id}
                  disabled={!car.customerMobile}
                  onClick={() => handleSendReminder(car)}
                >
                  Remind on WhatsApp
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Google Drive Year-Wise Archive & Sync */}
      <Card
        title="Google Drive Year-Wise Archive & Sync"
        subtitle="Saves Purchase agreements (PURCHASE E-SIGN DOC), Sale & Token agreements (HARIRAM KARAR), and all vehicle documents including PDFs (HARIRAM PEPAR) strictly inside 2026/, 2027/ year folders."
        headerAction={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Drive archive year filter"
              value={driveYearFilter}
              onChange={(e) => {
                setDriveYearFilter(e.target.value);
                if (driveStatus) handleCheckDriveStatus(e.target.value);
              }}
              className="h-9 px-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-xs font-bold text-[var(--erp-text-primary)]"
            >
              <option value="ALL">All Years</option>
              <option value="2027">2027 Only</option>
              <option value="2026">2026 Only</option>
            </select>
            <Button size="sm" variant="secondary" icon={SearchCheck} loading={driveAuditBusy} onClick={() => handleCheckDriveStatus()}>
              Audit Missing
            </Button>
            <Button
              size="sm"
              icon={Cloud}
              loading={driveSyncBusy}
              disabled={!data?.driveConfigured}
              onClick={handleSyncMissingToDrive}
            >
              Sync Missing to Drive
            </Button>
          </div>
        }
      >
        {!driveStatus && !driveSyncResult && (
          <p className="text-xs text-[var(--erp-text-muted)] m-0">
            Tap <strong>Audit Missing</strong> to check exact 2026 / 2027 counts of agreements and vehicle docs (images + PDFs) not yet saved in Google Drive, or <strong>Sync Missing to Drive</strong> to archive them in safe batches of 10.
          </p>
        )}

        {driveStatus && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] p-2.5">
                <div className="text-[10px] font-bold uppercase text-[var(--erp-text-muted)]">Agreements Missing</div>
                <div className={`text-lg font-black ${driveStatus.missingAgreementsCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {driveStatus.missingAgreementsCount}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] p-2.5">
                <div className="text-[10px] font-bold uppercase text-[var(--erp-text-muted)]">Car Docs Missing</div>
                <div className={`text-lg font-black ${driveStatus.missingVehiclesCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {driveStatus.missingVehiclesCount}
                </div>
              </div>
              {(driveStatus.years || []).slice(0, 2).map((yr) => {
                const row = driveStatus.byYear[yr];
                return (
                  <div key={yr} className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-[var(--erp-text-muted)]">Folder {yr}/</div>
                    <div className="text-[11px] font-bold text-[var(--erp-text-primary)] mt-0.5">
                      Agr: {row.agrSynced} ✓ / {row.agrMissing} left
                    </div>
                    <div className="text-[11px] font-bold text-[var(--erp-text-primary)]">
                      Docs: {row.docSynced} ✓ / {row.docMissing} left
                    </div>
                  </div>
                );
              })}
            </div>

            {driveSyncResult && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                Batch done: synced <strong>{driveSyncResult.syncedAgreements}</strong> agreement(s) and{' '}
                <strong>{driveSyncResult.syncedVehicles}</strong> car doc packet(s).
                {driveSyncResult.remaining > 0 ? ` (${driveSyncResult.remaining} remaining — tap Sync again!)` : ' All caught up!'}
                {(driveSyncResult.errors || []).length > 0 && (
                  <div className="mt-1.5 text-rose-700 dark:text-rose-300 space-y-0.5">
                    {driveSyncResult.errors.slice(0, 5).map((err, i) => (
                      <div key={i} className="break-words">• {err}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* WhatsApp Template Status Check (Read-Only) */}
      <Card
        title="WhatsApp Template Status (Meta Cloud)"
        subtitle="Check live approval status & language codes for your configured purchase and sale document templates."
        headerAction={
          <Button size="sm" fullWidth className="sm:w-auto" icon={MessageSquare} loading={waBusy} onClick={handleCheckWaTemplates}>
            Check WA Templates
          </Button>
        }
      >
        {waError && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs font-semibold text-amber-800 dark:text-amber-200 break-words">
            {waError}
          </div>
        )}
        {waTemplates && waTemplates.length === 0 && (
          <p className="text-xs text-[var(--erp-text-muted)] m-0">No templates returned by Meta for this WABA ID.</p>
        )}
        {waTemplates && waTemplates.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {waTemplates.map((t) => (
              <div
                key={t.key || t.envVar || t.name}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[var(--erp-text-primary)] truncate">{t.name || t.envVar}</div>
                  <div className="text-[10.5px] text-[var(--erp-text-muted)]">
                    {t.key} · Lang: {t.language || '—'}
                  </div>
                </div>
                <StatusBadge size="xs" status={t.status} label={t.status} />
              </div>
            ))}
          </div>
        )}
        {!waTemplates && !waError && (
          <p className="text-xs text-[var(--erp-text-muted)] m-0">
            Read-only check — sends zero messages to customers. Tap <strong>Check WA Templates</strong> to inspect live Meta status.
          </p>
        )}
      </Card>

      {/* Audit Log Preview */}
      <Card title="Recent Admin Audit Log" subtitle="Tracked locks, reminders, and Drive mirror actions.">
        {auditLogs.length === 0 ? (
          <EmptyState compact icon={ShieldCheck} title="No audit events yet" description="Actions recorded after the schema update will appear here." />
        ) : (
          <>
            {/* Mobile Flutter ListTile Cards */}
            <div className="md:hidden divide-y divide-[var(--erp-border)] -mx-4 px-4">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge size="xs" status={log.action} label={log.action} />
                    <span className="num text-[10.5px] text-[var(--erp-text-muted)] shrink-0">
                      {new Date(log.createdAt).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="m-0 text-xs text-[var(--erp-text-primary)] font-medium leading-snug break-words">
                    {log.detail || log.entityId || '—'}
                  </p>
                  <span className="text-[10.5px] text-[var(--erp-text-muted)]">
                    By {log.actor || 'system'}
                  </span>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--erp-border)] text-[var(--erp-text-muted)]">
                    <th className="py-2 pr-3 font-semibold">Time</th>
                    <th className="py-2 pr-3 font-semibold">Actor</th>
                    <th className="py-2 pr-3 font-semibold">Action</th>
                    <th className="py-2 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--erp-border)]">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 num whitespace-nowrap text-[var(--erp-text-muted)]">
                        {new Date(log.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </td>
                      <td className="py-2 pr-3 font-medium text-[var(--erp-text-primary)]">{log.actor || 'system'}</td>
                      <td className="py-2 pr-3">
                        <StatusBadge size="xs" status={log.action} label={log.action} />
                      </td>
                      <td className="py-2 text-[var(--erp-text-secondary)]">{log.detail || log.entityId || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
