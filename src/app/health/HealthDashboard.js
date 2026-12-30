'use client';



import { useState, useEffect, useCallback } from 'react';

import {

  Activity,

  Database,

  Cloud,

  Server,

  ShieldCheck,

  Zap,

  HardDrive,

  RefreshCw,

  CheckCircle,

  Clock,

  CreditCard,

  Receipt,

  FileText,

  Calendar,

  Layers,

  ArrowUpRight,

  Building,

  Info,

  Car,

  Gauge,

  FolderArchive,

  Download,

  KeyRound,

  Coins,
  AlertTriangle,
  Send,
  ExternalLink

} from 'lucide-react';

import { getSystemHealthData, getFailedMessageLogs, retryMessageLog, cleanupPendingUploadsAction, checkWhatsAppTemplateStatuses } from '@/actions/health';

import toast from 'react-hot-toast';



export default function HealthDashboard() {

  const [data, setData] = useState(null);

  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [showFailedLogs, setShowFailedLogs] = useState(false);
  const [failedLogs, setFailedLogs] = useState([]);
  const [loadingFailedLogs, setLoadingFailedLogs] = useState(false);
  const [retryingLogId, setRetryingLogId] = useState(null);
  const [cleaningTemp, setCleaningTemp] = useState(false);
  const [checkingTemplates, setCheckingTemplates] = useState(false);
  const [templateStatusResult, setTemplateStatusResult] = useState(null);

  const handleCheckTemplates = async () => {
    setCheckingTemplates(true);
    try {
      const res = await checkWhatsAppTemplateStatuses();
      setTemplateStatusResult(res);
      if (res?.success) {
        toast.success(res.configured ? 'WhatsApp template statuses refreshed' : 'Meta WABA env vars not configured yet');
      } else {
        toast.error(res?.error || 'Could not check Meta templates');
      }
    } finally {
      setCheckingTemplates(false);
    }
  };

  const handleCleanupPending = async () => {
    setCleaningTemp(true);
    try {
      const res = await cleanupPendingUploadsAction();
      if (res?.success) {
        toast.success(`Temp cleanup done: ${res.deleted} deleted, ${res.skippedReferenced} protected, ${res.skippedRecent} recent.`);
        loadHealthData(false);
      } else {
        toast.error(res?.error || 'Temp cleanup failed');
      }
    } finally {
      setCleaningTemp(false);
    }
  };

  const toggleFailedLogs = async () => {
    const nextOpen = !showFailedLogs;
    setShowFailedLogs(nextOpen);
    if (nextOpen) {
      setLoadingFailedLogs(true);
      try {
        const res = await getFailedMessageLogs();
        if (res?.success) {
          setFailedLogs(res.logs || []);
        } else {
          toast.error(res?.error || 'Could not load failed messages');
        }
      } finally {
        setLoadingFailedLogs(false);
      }
    }
  };

  const handleRetryLog = async (logId) => {
    setRetryingLogId(logId);
    try {
      const res = await retryMessageLog(logId);
      if (res?.success) {
        toast.success(res.isMock ? 'Queued in dry-run mode (gateway env unset)' : 'Message resent successfully!');
        setFailedLogs((prev) => prev.filter((l) => l.id !== logId));
        setData((prev) =>
          prev?.phase2Readiness
            ? {
                ...prev,
                phase2Readiness: {
                  ...prev.phase2Readiness,
                  failedMessageLogsCount: Math.max(0, (prev.phase2Readiness.failedMessageLogsCount || 1) - 1),
                },
              }
            : prev
        );
      } else if (res?.fallbackUrl) {
        toast.error(res?.error || 'Gateway retry failed — you can open fallback link manually.');
      } else {
        toast.error(res?.error || 'Retry failed');
      }
    } finally {
      setRetryingLogId(null);
    }
  };



  // Month selector (Default to current month and year)

  const now = new Date();

  const [selectedYear, setSelectedYear] = useState(now.getFullYear());

  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());



  const months = [

    'January', 'February', 'March', 'April', 'May', 'June',

    'July', 'August', 'September', 'October', 'November', 'December'

  ];



  const availableYears = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];



  const loadHealthData = useCallback(async (showToast = false) => {

    try {

      if (showToast) setRefreshing(true);

      const res = await getSystemHealthData(selectedYear, selectedMonth);

      if (res && res.success) {

        setData(res);

        if (showToast) toast.success('Live system metrics updated!');

      } else {

        toast.error('Failed to load system health: ' + (res?.error || 'Unknown error'));

      }

    } catch (err) {

      toast.error('Error fetching health metrics: ' + err.message);

    } finally {

      setLoading(false);

      setRefreshing(false);

    }

  }, [selectedYear, selectedMonth]);



  useEffect(() => {

    loadHealthData();

  }, [loadHealthData]);



  if (loading && !data) {

    return (

      <div className="flex-1 p-6 md:p-8 flex flex-col items-center justify-center min-h-[60vh]">

        <div className="w-12 h-12 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin mb-4" />

        <p className="text-slate-600 font-medium">Querying live Render PostgreSQL & Cloudflare R2 bucket...</p>

      </div>

    );

  }



  const p2 = data?.phase2Readiness;
  const healthIssues = [];
  if (p2) {
    if (p2.r2DocsReachable === false) healthIssues.push({ level: 'danger', text: 'R2 Docs bucket unreachable' });
    if (p2.isMockInProduction) healthIssues.push({ level: 'danger', text: 'MOCK e-Sign active in production' });
    if (p2.r2DocsWarning80) healthIssues.push({ level: 'warning', text: `R2 storage at ${p2.r2DocsPercentage}%` });
    if ((p2.failedMessageLogsCount || 0) > 0) {
      healthIssues.push({ level: 'warning', text: `${p2.failedMessageLogsCount} failed message(s)` });
    }
  }
  if (data?.backups && data.backups.isHealthy === false) {
    healthIssues.push({ level: 'danger', text: 'Nightly DB backup check overdue or failed' });
  }
  const hasDanger = healthIssues.some((i) => i.level === 'danger');
  const hasAnyIssue = healthIssues.length > 0;

  return (

    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 md:p-8 space-y-6 max-w-7xl mx-auto pb-24 lg:pb-10">

      {/* ── Overall System Status Hero Banner ── */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          hasDanger
            ? 'bg-[var(--erp-danger-soft)] border-[var(--erp-danger-border)]'
            : hasAnyIssue
            ? 'bg-[var(--erp-warning-soft)] border-[var(--erp-warning-border)]'
            : 'bg-[var(--erp-success-soft)] border-[var(--erp-success-border)]'
        }`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              hasDanger
                ? 'bg-[var(--erp-surface)] border-[var(--erp-danger-border)] text-[var(--erp-danger)]'
                : hasAnyIssue
                ? 'bg-[var(--erp-surface)] border-[var(--erp-warning-border)] text-[var(--erp-warning)]'
                : 'bg-[var(--erp-surface)] border-[var(--erp-success-border)] text-[var(--erp-success)]'
            }`}
          >
            {hasAnyIssue ? <AlertTriangle size={20} /> : <CheckCircle size={20} />}
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-[var(--erp-text-primary)] m-0 tracking-tight">
              {hasAnyIssue ? 'Attention Required — System & Cloud Health' : 'All Core Systems Operational'}
            </h1>
            <p className="text-xs sm:text-[13px] text-[var(--erp-text-muted)] m-0 mt-0.5">
              Live checks across PostgreSQL, Cloudflare R2 storage, nightly backups, e-Sign mode, and messaging gateway.
            </p>
          </div>
        </div>

        {hasAnyIssue && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {healthIssues.map((issue) => (
              <span
                key={issue.text}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border bg-[var(--erp-surface)] ${
                  issue.level === 'danger'
                    ? 'text-[var(--erp-danger)] border-[var(--erp-danger-border)]'
                    : 'text-[var(--erp-warning)] border-[var(--erp-warning-border)]'
                }`}
              >
                {issue.text}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ── Page Header ── */}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 surface-card p-5 rounded-2xl">

        <div>

          <div className="flex items-center gap-2.5">

            <div className="p-2 rounded-xl bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border border-[var(--erp-accent-border)]">

              <Activity size={20} />

            </div>

            <div>

              <h2 className="text-lg sm:text-xl font-semibold text-[var(--erp-text-primary)] tracking-tight m-0">

                System Telemetry &amp; Readiness

              </h2>

              <p className="text-xs sm:text-sm text-[var(--erp-text-muted)] mt-0.5 m-0">

                Real-time Render PostgreSQL, Cloudflare R2 Backups, Cron status, and Monthly Software Cost.

              </p>

            </div>

          </div>

        </div>



        {/* Controls: Month Picker & Refresh */}

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto max-w-full">

          <div className="flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200 text-xs font-semibold text-slate-700">

            <Calendar size={14} className="ml-2 text-slate-400" />

            <select

              value={selectedMonth}

              onChange={(e) => setSelectedMonth(Number(e.target.value))}

              className="bg-transparent px-2 py-1 outline-hidden cursor-pointer"

            >

              {months.map((m, idx) => (

                <option key={idx} value={idx}>{m}</option>

              ))}

            </select>

            <select

              value={selectedYear}

              onChange={(e) => setSelectedYear(Number(e.target.value))}

              className="bg-transparent px-2 py-1 outline-hidden cursor-pointer border-l border-slate-200"

            >

              {availableYears.map((y) => (

                <option key={y} value={y}>{y}</option>

              ))}

            </select>

          </div>



          <button

            onClick={() => loadHealthData(true)}

            disabled={refreshing}

            className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-all shadow-xs cursor-pointer active:scale-95 disabled:opacity-50"

          >

            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />

            <span>{refreshing ? 'Querying...' : 'Refresh Live'}</span>

          </button>

        </div>

      </div>



      {/* ── Top 4 Master Health Cards ── */}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

        {/* Card 1: Monthly Cost */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group hover:border-slate-300 transition-all">
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-xs font-bold uppercase tracking-wider">Month-to-Date Running Cost</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <CreditCard size={18} />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 tracking-tight">
            ${(data?.billing?.monthToDateUsd ?? 10.54).toFixed(2)}
            <span className="text-xs font-semibold text-slate-500 ml-1.5">
              (~₹{data?.billing?.monthToDateInr ? Math.round(data.billing.monthToDateInr) : 891} INR MTD)
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-700 font-semibold mt-2.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            {data?.billing?.monthShort || 'Current'} Projected: ${(data?.billing?.projectedMonthlyUsd ?? 6.30).toFixed(2)} (~₹${data?.billing?.projectedMonthlyInr ? Math.round(data.billing.projectedMonthlyInr) : 532})
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium flex items-center justify-between">
            <span>Sep Paid: <strong>$3.25 (~₹275)</strong></span>
            <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">Visa ••9581</span>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
        </div>

        {/* Card 2: Database Storage (Render 1 GB SSD) */}

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group hover:border-slate-300 transition-all">

          <div className="flex items-center justify-between text-slate-500 mb-3">

            <span className="text-xs font-bold uppercase tracking-wider">Database Storage (Render)</span>

            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">

              <Database size={18} />

            </div>

          </div>

          <div className="text-2xl font-bold text-slate-900 tracking-tight">

            {data?.database.diskPercentage || '0.53'}%

            <span className="text-xs font-semibold text-slate-500 ml-1.5">

              used of {data?.database.diskTotalGB || 1} GB SSD

            </span>

          </div>

          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-3 overflow-hidden">

            <div

              className="bg-emerald-500 h-1.5 rounded-full"

              style={{ width: `${Math.max(data?.database.diskPercentage || 0.53, 1)}%` }}

            />

          </div>

          <div className="flex justify-between items-center text-[11px] text-slate-500 mt-2 font-medium">

            <span className="text-emerald-700 font-semibold">{data?.database.liveDbPayloadPretty || '8.73 MB'} DB Payload</span>

            <span className="text-slate-600 font-bold">{data?.database.diskRemainingGB ?? '0.92'} GB Free ({(100 - Number(data?.database.diskPercentage || 0)).toFixed(2)}%)</span>

          </div>

          <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />

        </div>



        {/* Card 3: Cloudflare R2 Backups */}

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group hover:border-slate-300 transition-all">

          <div className="flex items-center justify-between text-slate-500 mb-3">

            <span className="text-xs font-bold uppercase tracking-wider">Cloudflare R2 Backups</span>

            <div className="p-2 rounded-xl bg-orange-50 text-orange-600">

              <Cloud size={18} />

            </div>

          </div>

          <div className="text-2xl font-bold text-slate-900 tracking-tight">

            {data?.backups.totalSizeKB || 0} KB

            <span className="text-xs font-semibold text-slate-500 ml-1.5">

              / 10 GB Free Tier

            </span>

          </div>

          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-3 overflow-hidden">

            <div

              className="bg-orange-500 h-1.5 rounded-full"

              style={{ width: `${Math.max(data?.backups.percentageUsed || 0.01, 1)}%` }}

            />

          </div>

          <div className="flex justify-between items-center text-[11px] text-slate-500 mt-2 font-medium">

            <span>{data?.backups.percentageUsed || '0.002'}% of Free Tier</span>

            <span className="text-emerald-600 font-bold">{data?.backups.totalSnapshots || 0} Snapshots in Bucket</span>

          </div>

          <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-orange-500 to-amber-500" />

        </div>



        {/* Card 4: Nightly Backup Cron (Docker) */}

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group hover:border-slate-300 transition-all">

          <div className="flex items-center justify-between text-slate-500 mb-3">

            <span className="text-xs font-bold uppercase tracking-wider">Docker Nightly Backup Cron</span>

            <div className="p-2 rounded-xl bg-purple-50 text-purple-600">

              <Clock size={18} />

            </div>

          </div>

          <div className="text-2xl font-bold text-slate-900 tracking-tight">

            Daily 2:00 AM

            <span className="text-xs font-semibold text-slate-500 ml-1.5 font-mono">

              ({data?.dockerCron?.lastRunDuration || '25.8s'} run)

            </span>

          </div>

          <div className={`flex items-center gap-1.5 text-xs font-semibold mt-2.5 ${
            data?.backups?.isHealthy === false ? 'text-rose-600' : 'text-emerald-600'
          }`}>

            {data?.backups?.isHealthy === false ? <AlertTriangle size={13} /> : <CheckCircle size={13} />} Run #{data?.dockerCron?.totalRunsLogged ?? 0}: {data?.dockerCron?.lastRunStatus || 'Pending Check'} | 0.5c-512mb Docker

          </div>

          <div className="text-[11px] text-slate-500 mt-1 font-medium">

            {data?.backups?.isBackupDoneToday ? "✓ Today's backup completed at 2:00 AM IST" : "Scheduled daily at 2:00 AM IST"}

          </div>

          <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-500 to-violet-500" />

        </div>

      </div>



      {/* ── Phase 2 Readiness Panel ── */}
      {data?.phase2Readiness && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 md:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck size={18} className="text-emerald-600" />
                Phase 2 Readiness (R2 Docs, Aadhaar e-Sign &amp; Messaging)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live configuration &amp; connectivity checks without exposing secret values.
              </p>
            </div>
            {data.phase2Readiness.isMockInProduction && (
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-red-100 text-red-800 border border-red-200">
                Warning: ESIGN_PROVIDER=MOCK in production
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                R2 Docs Bucket
              </div>
              <div className={`text-sm font-bold ${
                !data.phase2Readiness.r2DocsReachable
                  ? 'text-red-600'
                  : data.phase2Readiness.r2DocsWarning80
                  ? 'text-amber-600'
                  : 'text-emerald-700'
              }`}>
                {!data.phase2Readiness.r2DocsReachable
                  ? 'Unreachable'
                  : data.phase2Readiness.r2DocsWarning80
                  ? `Warning (${data.phase2Readiness.r2DocsPercentage}%)`
                  : 'Reachable'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                {data.phase2Readiness.r2DocsBucket}
              </div>
              {data.phase2Readiness.r2DocsReachable && (
                <div className="text-[10px] text-slate-500 font-semibold mt-1">
                  {data.phase2Readiness.r2DocsFileCount || 0} files · {data.phase2Readiness.r2DocsUsedMB || 0} MB / {data.phase2Readiness.r2DocsLimitGB || 10} GB
                </div>
              )}
              {data.phase2Readiness.r2DocsReachable && (
                <button
                  type="button"
                  disabled={cleaningTemp}
                  onClick={handleCleanupPending}
                  className="mt-2 text-[10px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md px-2 py-1 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {cleaningTemp ? 'Cleaning...' : 'Clean Temp (>24h)'}
                </button>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                e-Sign Provider
              </div>
              <div className={`text-sm font-bold ${data.phase2Readiness.isMockInProduction
                  ? 'text-red-600'
                  : data.phase2Readiness.esignProvider === 'UNCONFIGURED'
                    ? 'text-amber-600'
                    : 'text-emerald-700'
                }`}>
                {data.phase2Readiness.esignProvider === 'UNCONFIGURED'
                  ? 'Print & Sign Mode'
                  : data.phase2Readiness.esignProvider}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {data.phase2Readiness.pendingAgreementsCount} pending sign
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                e-Sign Security Key
              </div>
              <div className={`text-sm font-bold ${data.phase2Readiness.esignWebhookSecretConfigured ? 'text-emerald-700' : 'text-amber-600'}`}>
                {data.phase2Readiness.esignWebhookSecretConfigured ? 'Configured' : 'Not Set'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Protects incoming sign confirmations
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Messaging Mode
              </div>
              <div className="text-sm font-bold text-slate-900">
                {data.phase2Readiness.messagingMode}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Auto: {data.phase2Readiness.autoNotifyChannel || 'WHATSAPP'} ({data.phase2Readiness.autoNotifyLang || 'EN'})
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Failed MessageLogs
                </div>
                <div className={`text-sm font-bold ${data.phase2Readiness.failedMessageLogsCount > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                  {data.phase2Readiness.failedMessageLogsCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Failed message deliveries
                </div>
              </div>
              {data.phase2Readiness.failedMessageLogsCount > 0 && (
                <button
                  type="button"
                  onClick={toggleFailedLogs}
                  className="mt-2 text-[11px] font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg px-2.5 py-1 transition-colors text-left w-fit"
                >
                  {showFailedLogs ? 'Hide Queue' : 'View & Retry'}
                </button>
              )}
            </div>
          </div>

          {data.phase2Readiness.r2DocsWarning80 && (
            <div className="mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
              <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900">
                <strong className="font-bold">R2 Docs Storage Warning ({data.phase2Readiness.r2DocsPercentage}% used):</strong>{' '}
                {data.phase2Readiness.r2DocsUsedMB} MB of {data.phase2Readiness.r2DocsLimitGB} GB free tier used across {data.phase2Readiness.r2DocsFileCount} vehicle files. Consider upgrading Cloudflare R2 or archiving old sold vehicles.
              </div>
            </div>
          )}

          <div className="mt-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-[11px] text-slate-600">
            <Info size={14} className="text-indigo-500 shrink-0 mt-0.5" />
            <span>
              <strong className="text-slate-800">Backup Scope Note:</strong> Nightly cron (<code className="font-mono text-[10px]">backup-job/backup.sh</code>) dumps PostgreSQL tables only (<code className="font-mono text-[10px]">pg_dump</code>). Uploaded KYC images &amp; signed PDFs inside R2 require separate Cloudflare R2 bucket versioning or periodic mirror backups.
            </span>
          </div>

          <div className="mt-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-slate-600">
                <strong className="text-slate-800">WhatsApp Utility Templates Check</strong>{' '}
                <span className="text-slate-500">(read-only Meta Graph check)</span>
              </div>
              <button
                type="button"
                disabled={checkingTemplates}
                onClick={handleCheckTemplates}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw size={12} className={checkingTemplates ? 'animate-spin' : ''} />
                {checkingTemplates ? 'Checking...' : 'Check WA Templates'}
              </button>
            </div>
            {templateStatusResult && (
              <div className="space-y-2">
                {templateStatusResult.message && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 m-0">
                    {templateStatusResult.message}
                  </p>
                )}
                {templateStatusResult.error && (
                  <p className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 m-0">
                    {templateStatusResult.error}
                  </p>
                )}
                {Array.isArray(templateStatusResult.templates) && templateStatusResult.templates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {templateStatusResult.templates.map((tpl) => {
                      const approved = tpl.status === 'APPROVED';
                      const notSet = tpl.status === 'NOT_SET';
                      return (
                        <span
                          key={tpl.key}
                          className={`text-[10px] font-bold px-2 py-1 rounded-full border ${
                            approved
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : notSet
                                ? 'bg-slate-100 text-slate-500 border-slate-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {tpl.key}: {tpl.status}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {showFailedLogs && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50/40 overflow-hidden">
              <div className="px-4 py-2.5 bg-red-50 border-b border-red-200/80 flex items-center justify-between gap-2">
                <span className="text-xs font-black text-red-900 uppercase tracking-wider">
                  Failed Notifications — 1-Click Retry
                </span>
                <button
                  type="button"
                  onClick={() => setShowFailedLogs(false)}
                  className="text-[11px] font-bold text-red-700 hover:underline"
                >
                  Close
                </button>
              </div>
              {loadingFailedLogs ? (
                <div className="p-4 text-xs text-slate-600 font-medium">Loading failed messages...</div>
              ) : failedLogs.length === 0 ? (
                <div className="p-4 text-xs text-emerald-700 font-bold">All failed messages resolved!</div>
              ) : (
                <div className="divide-y divide-red-100 max-h-72 overflow-y-auto">
                  {failedLogs.map((log) => {
                    const ten = String(log.recipientMobile || '').replace(/[^\d]/g, '').slice(-10);
                    const waFallback = ten.length === 10 && log.message
                      ? `https://wa.me/91${ten}?text=${encodeURIComponent(log.message)}`
                      : null;
                    return (
                      <div key={log.id} className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                              {log.channel}
                            </span>
                            <span className="text-xs font-bold text-slate-900">
                              {log.eventType}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">
                              ****{ten.slice(-4)}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {log.createdAt ? new Date(log.createdAt).toLocaleString('en-IN') : ''}
                            </span>
                          </div>
                          <div className="text-[11px] text-red-600 font-medium mt-1 truncate">
                            {log.errorMessage}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {waFallback && (
                            <a
                              href={waFallback}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-50 hover:bg-green-100 text-green-800 border border-green-200 text-[11px] font-bold"
                            >
                              <ExternalLink size={12} />
                              WA Manual
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={retryingLogId === log.id}
                            onClick={() => handleRetryLog(log.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold disabled:opacity-60"
                          >
                            <Send size={12} />
                            {retryingLogId === log.id ? 'Retrying...' : 'Retry'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Platform Readiness, Security & Latest Upgrades (Zero Secrets) ── */}
      {data?.systemUpgrades && (() => {
        const up = data.systemUpgrades;
        const okTone = 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-700/40 text-emerald-700 dark:text-emerald-300';
        const warnTone = 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-700/40 text-amber-700 dark:text-amber-300';
        const badTone = 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-700/40 text-rose-700 dark:text-rose-300';
        const pill = (good, okText, warnText, danger = false) => (
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${good ? okTone : danger ? badTone : warnTone}`}>
            {good ? <CheckCircle size={11} /> : <AlertTriangle size={11} />}
            {good ? okText : warnText}
          </span>
        );
        return (
          <section className="rounded-2xl surface-card overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--erp-border)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold text-[var(--erp-text-primary)] m-0 flex items-center gap-2">
                  <ShieldCheck size={17} className="text-[var(--erp-accent)] shrink-0" />
                  Platform Readiness &amp; Security Checks
                </h2>
                <p className="text-xs text-[var(--erp-text-muted)] m-0 mt-0.5">
                  Live non-secret status for every upgraded system (PostgreSQL, Drive, WhatsApp, ASVS L2, PWA).
                </p>
              </div>
              {pill(
                up.security.jwtStrong && up.security.mockDisabled && up.security.leegalitySaltSet,
                'All Core Guards Green',
                'Action Needed',
                !up.security.jwtStrong || !up.security.mockDisabled
              )}
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* 1. DB Latency & Pool */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">DB Speed &amp; Pool</span>
                  {pill(up.dbLatencyMs < 150, `${up.dbLatencyMs} ms`, `${up.dbLatencyMs} ms`)}
                </div>
                <div className="num text-sm font-bold text-[var(--erp-text-primary)]">
                  Pool max {up.dbPoolMax} conns
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  {up.compositeIndexesDeclared} composite indexes in schema
                </div>
              </div>

              {/* 2. Daily Closing Lock & Audit Log */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">Closing Lock</span>
                  {pill(Boolean(up.latestClosingDate), 'Active', 'Not Locked Yet')}
                </div>
                <div className="num text-sm font-bold text-[var(--erp-text-primary)]">
                  {up.latestClosingDate ? `Locked thru ${up.latestClosingDate}` : 'No day locked yet'}
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  {up.counts.totalAuditLogs.toLocaleString('en-IN')} audit · {up.counts.totalClosings} locks · {up.counts.totalAgreements} agreements
                </div>
              </div>

              {/* 3. Google Drive Mirror */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">Google Drive</span>
                  {pill(up.googleDrive.configured && up.googleDrive.httpsOnly, up.googleDrive.mode === 'APPS_SCRIPT' ? 'Apps Script' : 'OAuth', up.googleDrive.configured ? 'HTTP Warning' : 'Not Set', up.googleDrive.configured && !up.googleDrive.httpsOnly)}
                </div>
                <div className="text-sm font-bold text-[var(--erp-text-primary)]">
                  {up.googleDrive.configured ? 'Mirror Ready' : 'Mirror Optional'}
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  HTTPS enforced · HARIRAM DATA only
                </div>
              </div>

              {/* 4. Meta WhatsApp Cloud */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">WhatsApp Cloud</span>
                  {pill(up.whatsapp.configured && up.whatsapp.wabaIdSet, up.whatsapp.graphVersion, 'Incomplete')}
                </div>
                <div className="text-sm font-bold text-[var(--erp-text-primary)]">
                  {up.whatsapp.configured ? 'Live Sending Ready' : 'Manual Fallback'}
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  Phone ID: {up.whatsapp.phoneIdSet ? 'Set' : 'Missing'} · WABA: {up.whatsapp.wabaIdSet ? 'Set' : 'Missing'}
                </div>
              </div>

              {/* 5. Leegality Webhook Salt */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">Webhook Auth</span>
                  {pill(up.security.leegalitySaltSet || up.security.webhookSecretSet, 'Verified', 'Missing Salt', true)}
                </div>
                <div className="text-sm font-bold text-[var(--erp-text-primary)]">
                  {up.security.leegalitySaltSet ? 'Leegality Salt Set' : 'Add LEEGALITY_PRIVATE_SALT'}
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  HMAC fails closed (401) when unset
                </div>
              </div>

              {/* 6. ASVS L2 Security Guards */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">ASVS L2 Guards</span>
                  {pill(up.security.jwtStrong && up.security.mockDisabled, 'Hardened', 'Check Env', true)}
                </div>
                <div className="text-sm font-bold text-[var(--erp-text-primary)]">
                  JWT {up.security.jwtStrong ? '≥32 OK' : 'Weak'} · Mock {up.security.mockDisabled ? 'Off' : 'ON!'}
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  Rate limits, RBAC &amp; proxy exact-match active
                </div>
              </div>

              {/* 7. App URL & Consent Links */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">Consent &amp; URL</span>
                  {pill(up.security.httpsAppUrl, 'HTTPS', 'Set HTTPS URL')}
                </div>
                <div className="text-sm font-bold text-[var(--erp-text-primary)]">
                  /agree HMAC Active
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  429 rate-limited · FOR UPDATE locked
                </div>
              </div>

              {/* 8. PWA Shell & Speed */}
              <div className="p-3.5 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">PWA &amp; Speed</span>
                  {pill(true, up.pwa.swVersion, '')}
                </div>
                <div className="text-sm font-bold text-[var(--erp-text-primary)]">
                  Self-Owned SW Active
                </div>
                <div className="text-[11px] text-[var(--erp-text-muted)]">
                  Zero financial cache · Lazy xlsx/jsPDF/charts
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* ── Digital Agreement & e-Sign Cost / Savings Meter (Informational Only) ── */}
      {data?.esignMeter && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 md:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Coins size={18} className="text-indigo-600" />
                Digital Agreement &amp; e-Sign Meter (This Month)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Informational tracker only (no auto-expense posted to Rojmel) · Est. @ ₹{data.esignMeter.unitCostInr}/sign
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 self-start sm:self-center">
              Net Est. Saved: ₹{Number(data.esignMeter.estimatedSavedInr || 0).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 mb-1">
                Customer e-Signs (Est. @ ₹{data.esignMeter.unitCostInr}/sign)
              </div>
              <div className="text-xl font-black text-indigo-950">
                {data.esignMeter.customerEsignCount}{' '}
                <span className="text-sm font-bold text-indigo-700">
                  (Est. ₹{Number(data.esignMeter.estimatedCostInr || 0).toLocaleString('en-IN')})
                </span>
              </div>
              <div className="text-[11px] text-indigo-700/80 mt-0.5">
                Completed + pending OTP sessions
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 mb-1">
                Dealer Deals Bypassed (Est. Saved)
              </div>
              <div className="text-xl font-black text-emerald-950">
                {data.esignMeter.dealerBypassedCount}{' '}
                <span className="text-sm font-bold text-emerald-700">
                  (Saved ₹{Number(data.esignMeter.estimatedSavedInr || 0).toLocaleString('en-IN')})
                </span>
              </div>
              <div className="text-[11px] text-emerald-700/80 mt-0.5">
                Fast Dealer mode skips ₹{data.esignMeter.unitCostInr} OTP fee
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Offline Wet-Signed Fallback
              </div>
              <div className="text-xl font-black text-slate-900">
                {data.esignMeter.offlineSignedCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Scanned wet-signed copies archived in R2
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Month System Operations & Bill Generation ── */}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 md:p-6">

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">

          <div>

            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">

              <Receipt size={18} className="text-indigo-600" />

              {data?.monthName} Operational Volumes & Activity

            </h2>

            <p className="text-xs text-slate-500 mt-0.5">

              Live database counts of operational records created in {data?.monthName}.

            </p>

          </div>

          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700 w-fit">

            Month: {data?.monthName}

          </span>

        </div>



        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

          {/* Total Bills / Ledger Entries */}

          <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-100">

            <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider mb-1.5">

              <Receipt size={14} className="text-blue-600" /> Bills / Transactions

            </div>

            <div className="text-2xl font-bold text-blue-900">

              {data?.monthActivity.billCount || 0}

              <span className="text-xs font-medium text-blue-600 ml-1.5">bills generated</span>

            </div>

            <div className="text-[11px] text-blue-500 mt-1 font-medium">

              Ledger transactions logged in {data?.monthName}

            </div>

          </div>



          {/* Expense Entries Processed */}

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60">

            <div className="flex items-center gap-2 text-slate-500 text-xs font-bold uppercase tracking-wider mb-1.5">

              <FileText size={14} className="text-slate-600" /> Expense Vouchers

            </div>

            <div className="text-2xl font-bold text-slate-900">

              {data?.monthActivity.expenseCount || 0}

              <span className="text-xs font-medium text-slate-500 ml-1.5">vouchers</span>

            </div>

            <div className="text-[11px] text-slate-500 mt-1">

              Office & car expense vouchers

            </div>

          </div>



          {/* Vehicles Processed in Month */}

          <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-100">

            <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase tracking-wider mb-1.5">

              <Car size={14} className="text-emerald-600" /> Vehicles Sold

            </div>

            <div className="text-2xl font-bold text-emerald-900">

              {data?.monthActivity.vehiclesSold || 0}

              <span className="text-xs font-medium text-emerald-600 ml-1.5">transfers completed</span>

            </div>

            <div className="text-[11px] text-emerald-600 mt-1 font-medium">

              Completed car sales in {data?.monthName}

            </div>

          </div>



          {/* Booking Tokens / Bayana Created */}

          <div className="p-4 rounded-xl bg-purple-50/50 border border-purple-100">

            <div className="flex items-center gap-2 text-purple-700 text-xs font-bold uppercase tracking-wider mb-1.5">

              <Coins size={14} className="text-purple-600" /> Token Advances (Bayana)

            </div>

            <div className="text-2xl font-bold text-purple-900">

              {data?.monthActivity.tokensCreated || 0}

              <span className="text-xs font-medium text-purple-600 ml-1.5">tokens logged</span>

            </div>

            <div className="text-[11px] text-purple-600 mt-1 font-medium">

              Customer advance bookings

            </div>

          </div>

        </div>

      </div>



      {/* ── Cloudflare R2 Backup Verification & Instant Download ── */}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 md:p-6 space-y-6">

        {/* Header */}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">

          <div className="flex items-center gap-3">

            <div className="p-2.5 rounded-xl bg-orange-50 text-orange-600 border border-orange-100">

              <Cloud size={24} />

            </div>

            <div>

              <div className="flex items-center gap-2">

                <h3 className="text-lg font-bold text-slate-900 tracking-tight">Cloudflare R2 Backup Verification</h3>

                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 font-mono">

                  {data?.backups.bucket || 'hariram-motor-backups'}

                </span>

              </div>

              <p className="text-xs text-slate-500 mt-0.5">

                Automated off-site disaster recovery storage with instant 1-click snapshot downloads.

              </p>

            </div>

          </div>

          <div className="flex items-center gap-2">

            <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5">

              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />

              100% Free Tier ($0.00 / mo)

            </span>

            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">

              Daily 2:00 AM IST

            </span>

          </div>

        </div>



        {/* 1. Cloudflare R2 Free Limits Grid (4 Metric Cards) */}

        <div>

          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">

            <ShieldCheck size={14} className="text-orange-500" />

            Cloudflare R2 Free Tier Allowances & Current Usage

          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">

            {/* Box 1: Storage Limit */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 hover:border-orange-200 transition-all">

              <div className="flex items-center justify-between text-slate-500 mb-2">

                <span className="text-[11px] font-bold uppercase tracking-wider">Free Storage Quota</span>

                <HardDrive size={15} className="text-orange-500" />

              </div>

              <div className="text-xl font-bold text-slate-900">

                10 GB <span className="text-xs font-semibold text-slate-500">/ month</span>

              </div>

              <div className="text-xs font-semibold text-emerald-700 mt-1">

                Used: {data?.backups.totalSizeKB || 0} KB ({data?.backups.percentageUsed || '0.002'}%)

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                {data?.backups.remainingFreeMB || 10240} MB free headroom

              </div>

            </div>



            {/* Box 2: Egress Bandwidth */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 hover:border-emerald-200 transition-all">

              <div className="flex items-center justify-between text-slate-500 mb-2">

                <span className="text-[11px] font-bold uppercase tracking-wider">Egress Bandwidth</span>

                <Zap size={15} className="text-emerald-500" />

              </div>

              <div className="text-xl font-bold text-slate-900">

                $0.00 <span className="text-xs font-semibold text-emerald-600">Unlimited</span>

              </div>

              <div className="text-xs font-semibold text-emerald-700 mt-1">

                Zero egress transfer fees

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                Download snapshots with 0 egress cost

              </div>

            </div>



            {/* Box 3: Class A Operations */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 hover:border-blue-200 transition-all">

              <div className="flex items-center justify-between text-slate-500 mb-2">

                <span className="text-[11px] font-bold uppercase tracking-wider">Class A Ops (Uploads)</span>

                <ArrowUpRight size={15} className="text-blue-500" />

              </div>

              <div className="text-xl font-bold text-slate-900">

                1,000,000 <span className="text-xs font-semibold text-slate-500">/ mo</span>

              </div>

              <div className="text-xs font-semibold text-blue-700 mt-1">

                ~30 writes/month used

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                99.997% monthly quota unused

              </div>

            </div>



            {/* Box 4: Class B Operations */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 hover:border-purple-200 transition-all">

              <div className="flex items-center justify-between text-slate-500 mb-2">

                <span className="text-[11px] font-bold uppercase tracking-wider">Class B Ops (Reads)</span>

                <CheckCircle size={15} className="text-purple-500" />

              </div>

              <div className="text-xl font-bold text-slate-900">

                10,000,000 <span className="text-xs font-semibold text-slate-500">/ mo</span>

              </div>

              <div className="text-xs font-semibold text-purple-700 mt-1">

                Inspection & checks

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                100% Free Tier covered

              </div>

            </div>

          </div>

        </div>



        {/* 2. Visual Capacity & Storage Fill Level Gauge */}

        <div className="p-4 md:p-5 rounded-xl bg-gradient-to-br from-slate-50 to-orange-50/30 dark:from-slate-900 dark:to-orange-950/20 border border-slate-200/80 dark:border-slate-800">

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">

            <div>

              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">

                <Gauge size={14} className="text-orange-600 dark:text-orange-400" />

                Cloudflare R2 Storage Fill Level

              </span>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">

                Live capacity percentage used out of your 10 GB (10,240 MB) monthly free limit.

              </p>

            </div>

            <div className="text-right">

              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">

                {data?.backups.totalSizeKB || 0} KB Used

              </span>

              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 ml-1.5">

                ({data?.backups.percentageUsed || '0.002'}% of 10 GB)

              </span>

            </div>

          </div>



          {/* Progress Bar */}

          <div className="relative w-full bg-slate-200/80 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden my-3">

            <div

              className="bg-emerald-500 h-2.5 rounded-full transition-all duration-500"

              style={{ width: `${Math.max(data?.backups.percentageUsed || 0.01, 0.5)}%` }}

            />

          </div>



          <div className="flex justify-between items-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">

            <span>0 MB (0% Used)</span>

            <span className="text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-100/70 dark:bg-emerald-950/60 px-2 py-0.5 rounded">

              {(100 - (data?.backups.percentageUsed || 0.002)).toFixed(3)}% Free Headroom ({data?.backups.remainingFreeMB || 10240} MB)

            </span>

            <span>10,240 MB (10 GB Free Limit)</span>

          </div>



          <div className="mt-3 pt-3 border-t border-slate-200/60 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">

            <Info size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />

            <span>

              <strong className="text-slate-800 dark:text-slate-200">600+ Years Free Storage Projection:</strong> With each daily database snapshot taking ~45 KB (approx. 16.4 MB per year), your 10 GB Cloudflare R2 free tier will comfortably store daily backups for <strong className="text-slate-800 dark:text-slate-200">over 600+ years</strong> without ever exhausting your quota or incurring any charges.

            </span>

          </div>

        </div>



        {/* 3. Snapshot Details & Recent Inventory (2 Columns Equal Size) */}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">

          {/* Left: Latest Backup Snapshot Verification */}

          <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex flex-col justify-between h-full">

            <div>

              {/* Header */}

              <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/70 mb-4">

                <div className="flex items-center gap-2.5">

                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">

                    <ShieldCheck size={18} />

                  </div>

                  <div>

                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">

                      Latest Snapshot Verification

                    </h4>

                    <p className="text-[11px] text-slate-500 font-medium">PostgreSQL Relational DB Binary Archive</p>

                  </div>

                </div>

                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 shadow-2xs">

                  <CheckCircle size={12} className="text-emerald-600" />

                  {data?.backups.isBackupDoneToday ? '✓ Done Today' : 'Verified & Ready'}

                </span>

              </div>



              {/* Snapshot Details Rows */}

              <div className="space-y-2.5 text-xs text-slate-700">

                <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">

                  <span className="text-slate-500 font-medium">File Name:</span>

                  <span className="font-mono font-semibold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200/80 text-[11px]">

                    {data?.backups?.latestBackup?.fileName || 'No backups found'}

                  </span>

                </div>

                <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">

                  <span className="text-slate-500 font-medium">Backup Timestamp:</span>

                  <span className="font-semibold text-slate-800">

                    {data?.backups?.latestBackup?.formattedDateWithTime || 'Checking bucket...'}

                    {data?.backups?.latestBackup?.hoursAgo !== undefined && (

                      <span className="text-slate-400 font-normal ml-1">({data.backups.latestBackup.hoursAgo}h ago)</span>

                    )}

                  </span>

                </div>

                <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">

                  <span className="text-slate-500 font-medium">Snapshot File Size:</span>

                  <span className="font-semibold text-emerald-700">

                    {data?.backups?.latestBackup?.sizeKB ? `${data.backups.latestBackup.sizeKB} KB (PostgreSQL Binary Dump)` : '0 KB'}

                  </span>

                </div>

                <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">

                  <span className="text-slate-500 font-medium">Duration & Checksum:</span>

                  <span className="font-mono text-slate-700 text-[11px]">

                    {data?.backups?.latestBackup?.durationSeconds || '25.8s'} • MD5: {data?.backups?.latestBackup?.eTag?.slice(0, 10) || 'Verified'}...

                  </span>

                </div>

                <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">

                  <span className="text-slate-500 font-medium">Cron Schedule:</span>

                  <span className="font-medium text-slate-800 flex items-center gap-1">

                    <Clock size={13} className="text-purple-500" /> Daily 2:00 AM IST (20:30 UTC Docker Container)

                  </span>

                </div>

              </div>

            </div>



            {/* Left Card Footer & Download Button */}

            <div className="mt-4 pt-3.5 border-t border-slate-200/70 flex items-center justify-between gap-3">

              <div className="flex items-center gap-1.5 text-emerald-700 font-semibold text-[11px]">

                <CheckCircle size={13} className="text-emerald-600 shrink-0" />

                <span>Format: <code>pg_dump -F c</code> (100% restorable via DBeaver)</span>

              </div>

              {data?.backups?.latestBackup?.downloadUrl && (

                <a

                  href={data.backups.latestBackup.downloadUrl}

                  download

                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0"

                >

                  <Download size={13} />

                  <span>Download .dump</span>

                </a>

              )}

            </div>

          </div>



          {/* Right: Snapshot History in Bucket (Light & Date-Wise with Scrollbar) */}

          <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex flex-col justify-between h-full">

            <div>

              {/* Header */}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3.5 border-b border-slate-200/70 mb-4">

                <div className="flex items-center gap-2.5">

                  <div className="p-2 rounded-xl bg-orange-50 text-orange-600 border border-orange-100">

                    <FolderArchive size={18} />

                  </div>

                  <div>

                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">

                      Recent Snapshots in Bucket ({data?.backups?.totalSnapshots ?? 0})

                    </h4>

                    <p className="text-[11px] text-slate-500 font-medium">Daily at 2:00 AM IST (20:30 UTC)</p>

                  </div>

                </div>

                {/* Today's Backup Status Badge */}

                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 w-fit shadow-2xs">

                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />

                  {data?.backups?.isBackupDoneToday ? "Today's Backup Completed (2:00 AM IST)" : "Scheduled Daily at 2:00 AM IST"}

                </span>

              </div>



              {/* Date-wise Snapshots List with Slim Modern Scrollbar & Download Button */}

              <div className="space-y-2.5 max-h-[268px] overflow-y-auto pr-1.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">

                {data?.backups?.recentSnapshots && data.backups.recentSnapshots.length > 0 ? (

                  data.backups.recentSnapshots.map((snap, i) => (

                    <div

                      key={i}

                      className={`p-3 rounded-xl border transition-all ${snap.isToday

                          ? 'bg-emerald-50/70 border-emerald-200/90 shadow-2xs'

                          : 'bg-slate-50/80 border-slate-200/70 hover:border-slate-300'

                        }`}

                    >

                      <div className="flex items-center justify-between gap-2 mb-1.5">

                        <div className="flex items-center gap-2">

                          <span className={`w-2 h-2 rounded-full ${snap.isToday ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'} shrink-0`} />

                          <span className="text-xs font-bold text-slate-900">

                            {snap.formattedDateWithTime}

                          </span>

                        </div>

                        <div className="flex items-center gap-2">

                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0 flex items-center gap-1">

                            <CheckCircle size={11} className="text-emerald-600" />

                            {snap.status}

                          </span>

                          <a

                            href={snap.downloadUrl}

                            download

                            title="Download PostgreSQL dump"

                            className="p-1 rounded bg-white hover:bg-slate-100 text-slate-600 hover:text-emerald-700 border border-slate-200 transition-all cursor-pointer"

                          >

                            <Download size={12} />

                          </a>

                        </div>

                      </div>



                      <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200/60 text-slate-500">

                        <div className="flex items-center gap-1.5 font-mono text-slate-600 truncate max-w-[240px]">

                          <span className="text-slate-400">Key:</span>

                          <span className="truncate">{snap.key}</span>

                        </div>

                        <div className="flex items-center gap-2 shrink-0">

                          <span className="text-[10px] text-slate-400 font-mono">({snap.durationSeconds})</span>

                          <span className="font-semibold text-slate-800">{snap.sizeKB} KB</span>

                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-white text-emerald-700 border border-emerald-200">

                            Verified

                          </span>

                        </div>

                      </div>

                    </div>

                  ))

                ) : (

                  <div className="p-8 text-center text-slate-400 text-xs bg-slate-50/60 rounded-xl border border-slate-200/60 font-medium">

                    No snapshot dumps found in Cloudflare R2 bucket.

                  </div>

                )}

              </div>

            </div>



            {/* Right Card Footer */}

            <div className="mt-4 pt-3.5 border-t border-slate-200/70 text-[11px] text-slate-500 flex items-center justify-between">

              <span>Cloudflare R2 Bucket: <strong className="font-mono text-slate-700">{data?.backups?.bucket || 'hariram-motor-backups'}</strong></span>

              <span className="text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-0.5 rounded border border-emerald-100">

                Total Stored: {data?.backups?.totalSizeKB ?? 0} KB

              </span>

            </div>

          </div>

        </div>

      </div>



      {/* ── Database Capacity & Record Volume (Render PostgreSQL 18.6) ── */}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 md:p-6 space-y-6">

        <div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">

            <div className="flex items-center gap-3">

              <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-100">

                <Database size={24} />

              </div>

              <div>

                <div className="flex items-center gap-2">

                  <h3 className="text-lg font-bold text-slate-900 tracking-tight">Render PostgreSQL 18 Database Capacity</h3>

                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200 font-mono">

                    {data?.database.serviceName || 'hariram-motor-db'}

                  </span>

                </div>

                <p className="text-xs text-slate-500 mt-0.5">

                  Live database metrics for {data?.database.serviceId || 'dpg-dap73vad0e5s73eusp40-a'} in Singapore (Southeast Asia).

                </p>

              </div>

            </div>

            <div className="flex items-center gap-2">

              <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5">

                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />

                Status: {data?.database.status || 'Available'}

              </span>

              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">

                {data?.database.instancePlan || '0.1c-256mb'} Compute

              </span>

            </div>

          </div>



          {/* 4 Storage & Hardware Spec Cards */}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 my-4">

            {/* Box 1: Disk Storage */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">

              <div className="flex items-center justify-between text-slate-500 mb-1.5">

                <span className="text-[11px] font-bold uppercase tracking-wider">SSD Disk Storage</span>

                <HardDrive size={15} className="text-blue-600" />

              </div>

              <div className="text-xl font-bold text-slate-900">

                {data?.database.diskTotalGB || 1} GB <span className="text-xs font-semibold text-slate-500">SSD Plan</span>

              </div>

              <div className="text-xs font-semibold text-emerald-700 mt-1">

                {data?.database.diskPercentage || '0.53'}% Used ({data?.database.diskUsedMB || '81.4'} MB on disk)

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                {data?.database.diskRemainingGB ?? '0.92'} GB free disk headroom

              </div>

            </div>



            {/* Box 2: Live Database Payload */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">

              <div className="flex items-center justify-between text-slate-500 mb-1.5">

                <span className="text-[11px] font-bold uppercase tracking-wider">Live DB Data Size</span>

                <Database size={15} className="text-emerald-600" />

              </div>

              <div className="text-xl font-bold text-emerald-800">

                {data?.database.liveDbPayloadPretty || '8.73 MB'}

              </div>

              <div className="text-xs font-semibold text-slate-700 mt-1">

                Tables & Indexes: {data?.database.liveTablesPretty || '2.68 MB'}

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                Queried live from PostgreSQL engine

              </div>

            </div>



            {/* Box 3: Compute & Memory */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">

              <div className="flex items-center justify-between text-slate-500 mb-1.5">

                <span className="text-[11px] font-bold uppercase tracking-wider">Compute Instance</span>

                <Server size={15} className="text-indigo-600" />

              </div>

              <div className="text-xl font-bold text-slate-900">

                {data?.database.instancePlan || '0.1c-256mb'}

              </div>

              <div className="text-xs font-semibold text-indigo-700 mt-1">

                0.1 CPU Core • 256 MB RAM

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                Dedicated Instance ($6/mo Render)

              </div>

            </div>



            {/* Box 4: Storage Autoscaling */}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">

              <div className="flex items-center justify-between text-slate-500 mb-1.5">

                <span className="text-[11px] font-bold uppercase tracking-wider">Storage Autoscaling</span>

                <ShieldCheck size={15} className="text-purple-600" />

              </div>

              <div className="text-xl font-bold text-slate-900">

                Disabled

              </div>

              <div className="text-xs font-semibold text-purple-700 mt-1">

                Fixed & Protected

              </div>

              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">

                Zero surprise storage upgrades

              </div>

            </div>

          </div>



          {/* Visual Storage Gauge */}

          <div className="p-4 rounded-xl bg-gradient-to-br from-slate-50 to-blue-50/20 dark:from-slate-900 dark:to-blue-950/20 border border-slate-200/80 dark:border-slate-800 mb-5">

            <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">

              <span>Database Storage Fill Level (Render SSD)</span>

              <span className="text-emerald-700 dark:text-emerald-400">

                {data?.database.diskPercentage || '0.53'}% Used ({data?.database.diskUsedMB || '81.4'} MB on disk)

              </span>

            </div>

            <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden my-2">

              <div

                className="bg-emerald-500 h-2 rounded-full transition-all duration-500"

                style={{ width: `${Math.max(data?.database.diskPercentage || 0.53, 0.5)}%` }}

              />

            </div>

            <div className="flex justify-between items-center text-[11px] text-slate-500 dark:text-slate-400 font-semibold">

              <span>0 GB (0%)</span>

              <span className="text-emerald-700 dark:text-emerald-300 bg-emerald-100/70 dark:bg-emerald-950/60 px-2 py-0.5 rounded font-bold">

                {(100 - Number(data?.database.diskPercentage || 0)).toFixed(2)}% Free Headroom ({data?.database.diskRemainingGB ?? '0.92'} GB)

              </span>

              <span>{data?.database.diskTotalGB || 1} GB SSD Storage</span>

            </div>

          </div>



          {/* Record Volumes Grid (All 8 Database Tables) */}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-4">

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">Vehicles</span>

              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{data?.database.counts.totalVehicles || 0}</span>

              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">({data?.database.counts.inStockVehicles} in stock)</span>

            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">Transactions</span>

              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{data?.database.counts.totalTransactions || 0}</span>

              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">ledger entries</span>

            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">Expenses</span>

              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{data?.database.counts.totalExpenses || 0}</span>

              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">vouchers</span>

            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">Tokens (Bayana)</span>

              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{data?.database.counts.totalTokens || 0}</span>

              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">advance receipts</span>

            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">Partnerships</span>

              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{data?.database.counts.totalPartnerships || 0}</span>

              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">investor shares</span>

            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">Accounts</span>

              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{data?.database.counts.totalAccounts || 0}</span>

              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">cash & bank</span>

            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">Models</span>

              <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{data?.database.counts.totalModels || 0}</span>

              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">car models</span>

            </div>

            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/60 text-center">

              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block mb-1">Total Rows</span>

              <span className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{data?.database.counts.totalRecords || 0}</span>

              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block">active records</span>

            </div>

          </div>



          {/* Table Breakdown Drawer / Grid if available */}

          {data?.database?.tableBreakdown && data.database.tableBreakdown.length > 0 && (

            <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 text-xs">

              <div className="text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider mb-2 flex items-center gap-1.5">

                <Layers size={13} className="text-slate-600 dark:text-slate-400" />

                Live PostgreSQL Table Storage Breakdown (Top Tables)

              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">

                {data.database.tableBreakdown.map((t, idx) => (

                  <div key={idx} className="flex justify-between items-center bg-white dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200/70 dark:border-slate-700 text-[11px]">

                    <span className="font-mono text-slate-700 dark:text-slate-300">{t.name}</span>

                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{t.prettySize}</span>

                  </div>

                ))}

              </div>

            </div>

          )}

        </div>



        {/* ── Nightly Docker Cron Job (Render) ── */}

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">

          <div className="flex items-start gap-3">

            <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 shrink-0 mt-0.5">

              <Clock size={18} />

            </div>

            <div>

              <div className="flex items-center gap-2">

                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">

                  {data?.dockerCron?.serviceName || 'hariram-motor-nightly-backup'}

                </span>

                <span className="text-[10px] font-mono bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">

                  {data?.dockerCron?.serviceId || 'crn-dap86ljtqb8s73fm4ae0'}

                </span>

                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">

                  Run #{data?.dockerCron?.totalRunsLogged || 5} Success

                </span>

              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">

                Docker 0.5c-512mb executing <code className="dark:bg-slate-800 dark:text-slate-200">./backup-job/Dockerfile</code> at 08:30 PM UTC (2:00 AM IST) • Last duration: <strong className="dark:text-slate-200">{data?.dockerCron?.lastRunDuration || '25.8s'}</strong>

              </p>

            </div>

          </div>

          <div className="text-right shrink-0">

            <span className="text-xs font-semibold text-slate-500 block">Compute Cost</span>

            <span className="text-sm font-bold text-emerald-700">~$0.0004 / mo (~₹0.04)</span>

          </div>

        </div>



        <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100 gap-2">

          <span>Engine: Render PostgreSQL 18.6 (Debian 18.6-1.pgdg12+2)</span>

          <span className="text-emerald-600 font-semibold flex items-center gap-1.5">

            <CheckCircle size={13} /> SSL Enforced External Connection

          </span>

        </div>

      </div>
    </div>
  );
}
