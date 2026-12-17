'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Shield,
  BellRing,
  IndianRupee,
  PlusCircle,
  Search,
  Send,
  CheckCircle2,
  AlertTriangle,
  Clock,
  TrendingUp,
  BarChart3,
  X,
  Loader2,
  Phone,
  CarFront,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import toast from 'react-hot-toast';
import ThemeToggle from '@/components/ThemeToggle';
import {
  addManualInsurancePolicy,
  recordInsuranceRenewal,
  sendManualInsuranceReminder,
  triggerInsuranceReminderBatch,
} from '@/actions/insurance';

const FILTER_TABS = [
  { id: 'ALL', label: 'All Records' },
  { id: 'EXPIRING_SOON', label: 'Expiring <= 30d' },
  { id: 'EXPIRED', label: 'Expired' },
  { id: 'LEAD', label: 'Website Leads' },
  { id: 'RENEWED', label: 'Renewed' },
];

function getDaysBadge(expiryDate, status, serverNowMs) {
  if (status === 'LEAD' && !expiryDate) {
    return { label: 'Website Lead', cls: 'bg-purple-50 text-purple-700 border-purple-200' };
  }
  if (!expiryDate) {
    return { label: status || 'Active', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  const now = new Date(serverNowMs || 0);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const exp = new Date(expiryDate);
  const expDay = new Date(exp.getFullYear(), exp.getMonth(), exp.getDate()).getTime();
  const days = Math.round((expDay - today) / (1000 * 60 * 60 * 24));

  if (days < 0) {
    return {
      label: `Expired ${Math.abs(days)}d ago`,
      cls: 'bg-red-50 text-red-700 border-red-200',
    };
  }
  if (days === 0) {
    return { label: 'Expires Today', cls: 'bg-red-50 text-red-700 border-red-200' };
  }
  if (days <= 7) {
    return { label: `Due in ${days}d`, cls: 'bg-amber-50 text-amber-800 border-amber-300' };
  }
  if (days <= 30) {
    return { label: `${days}d left`, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  if (status === 'RENEWED') {
    return { label: `Renewed (${days}d)`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  return { label: `${days}d left`, cls: 'bg-blue-50 text-blue-700 border-blue-200' };
}

export default function InsuranceHubClient({ initialData }) {
  const router = useRouter();
  const [activeView, setActiveView] = useState('TRACKER'); // 'TRACKER' | 'INCOME'
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);
  const [renewTarget, setRenewTarget] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const [remindingId, setRemindingId] = useState(null);

  const {
    serverNowMs = 0,
    todayDateStr = '',
    policies = [],
    accounts = [],
    transactions = [],
    summary = {},
    incomeDashboard = {},
  } = initialData || {};

  const filteredPolicies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return policies.filter((p) => {
      if (filter === 'LEAD' && p.status !== 'LEAD') return false;
      if (filter === 'RENEWED' && p.status !== 'RENEWED') return false;
      if (filter === 'EXPIRED') {
        if (!p.expiryDate) return false;
        const diff = new Date(p.expiryDate).getTime() - serverNowMs;
        if (diff >= 0 && p.status !== 'EXPIRED') return false;
      }
      if (filter === 'EXPIRING_SOON') {
        if (!p.expiryDate) return false;
        const days = Math.round((new Date(p.expiryDate).getTime() - serverNowMs) / 86400000);
        if (days < 0 || days > 30) return false;
      }

      if (!q) return true;
      return (
        (p.customerName || '').toLowerCase().includes(q) ||
        (p.customerMobile || '').toLowerCase().includes(q) ||
        (p.registration || '').toLowerCase().includes(q) ||
        (p.makeModel || '').toLowerCase().includes(q)
      );
    });
  }, [policies, filter, search, serverNowMs]);

  const handleRunReminders = async () => {
    setIsRunningBatch(true);
    try {
      const res = await triggerInsuranceReminderBatch();
      if (res?.success) {
        toast.success(
          `Checked ${res.checked} policies · Sent ${res.remindersSent} reminder(s)`
        );
        router.refresh();
      } else {
        toast.error(res?.error || 'Could not run reminders');
      }
    } finally {
      setIsRunningBatch(false);
    }
  };

  const handleSendSingleReminder = async (policy, channel) => {
    setRemindingId(policy.id);
    try {
      const res = await sendManualInsuranceReminder({ policyId: policy.id, channel });
      if (res?.success && !res?.isMock) {
        toast.success(`Reminder sent via ${channel}`);
        router.refresh();
      } else if (res?.fallbackUrl) {
        window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success(`Opened ${channel} reminder for ${policy.customerName}`);
        router.refresh();
      } else {
        toast.error(res?.error || 'Could not send reminder');
      }
    } finally {
      setRemindingId(null);
    }
  };

  const handleAddPolicySubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const fd = new FormData(e.currentTarget);
      const res = await addManualInsurancePolicy(fd);
      if (res?.success) {
        toast.success('Insurance record added!');
        setShowAddModal(false);
        e.target.reset();
        router.refresh();
      } else {
        toast.error(res?.error || 'Failed to add policy');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRenewalSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const fd = new FormData(e.currentTarget);
      const res = await recordInsuranceRenewal(fd);
      if (res?.success) {
        toast.success('Policy renewed & Insurance Income recorded!');
        setRenewTarget(null);
        router.refresh();
      } else {
        toast.error(res?.error || 'Failed to record renewal');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 pt-1 md:p-8 flex flex-col gap-5 text-slate-900 dark:text-slate-100 pb-24 md:pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:justify-between items-start md:items-end gap-3 border-b border-slate-200 dark:border-slate-800 pb-4 sticky top-0 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-xl z-30 pt-1 md:pt-0 -mx-4 px-4 md:mx-0 md:px-0">
        <div className="flex items-center justify-between w-full md:w-auto">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 md:w-10 md:h-10 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl flex items-center justify-center border border-blue-200 dark:border-blue-800">
              <Shield size={20} />
            </div>
            <div>
              <h1 className="text-xl md:text-3xl font-semibold tracking-tight m-0">
                Insurance Hub &amp; Income
              </h1>
              <p className="hidden md:block text-xs text-slate-500 m-0 font-medium">
                Sold vehicle sync, website leads, automated expiry reminders &amp; separate insurance commission ledger
              </p>
            </div>
          </div>
          <div className="md:hidden">
            <ThemeToggle compact={true} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <button
            type="button"
            disabled={isRunningBatch}
            onClick={handleRunReminders}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition-colors disabled:opacity-60"
          >
            {isRunningBatch ? <Loader2 size={14} className="animate-spin" /> : <BellRing size={14} />}
            <span>Run Auto-Reminders</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors"
          >
            <PlusCircle size={15} />
            <span>Add Policy</span>
          </button>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 w-max">
        <button
          type="button"
          onClick={() => setActiveView('TRACKER')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeView === 'TRACKER'
              ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Shield size={14} />
          <span>Policies &amp; Leads ({summary.totalCount || 0})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('INCOME')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeView === 'INCOME'
              ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <BarChart3 size={14} />
          <span>Insurance Income Dashboard</span>
        </button>
      </div>

      {activeView === 'TRACKER' ? (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900">
              <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 text-red-600">
                <AlertTriangle size={12} /> Expired
              </div>
              <div className="text-2xl font-black mt-1">{summary.expiredCount || 0}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
              <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 text-amber-700">
                <Clock size={12} /> Expiring &lt;= 30d
              </div>
              <div className="text-2xl font-black mt-1">{summary.expiringSoonCount || 0}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-900">
              <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 text-purple-700">
                <Sparkles size={12} /> Website Leads
              </div>
              <div className="text-2xl font-black mt-1">{summary.leadsCount || 0}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900">
              <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 text-blue-700">
                <Shield size={12} /> Active
              </div>
              <div className="text-2xl font-black mt-1">{summary.activeCount || 0}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 col-span-2 lg:col-span-1">
              <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 text-emerald-700">
                <CheckCircle2 size={12} /> Renewed
              </div>
              <div className="text-2xl font-black mt-1">{summary.renewedCount || 0}</div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="flex flex-wrap gap-1.5">
              {FILTER_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    filter === t.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative md:w-72">
              <Search size={15} className="absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, mobile, reg no..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Policy Cards / Table */}
          {filteredPolicies.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 font-medium">
              No insurance policies or leads match this filter yet. Vehicle sales and website quotes appear here automatically.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredPolicies.map((p) => {
                const badge = getDaysBadge(p.expiryDate, p.status, serverNowMs);
                return (
                  <div
                    key={p.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm text-slate-900 dark:text-white">
                            {p.customerName}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {p.source?.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex items-center gap-3 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Phone size={12} /> {p.customerMobile}
                          </span>
                          <span className="flex items-center gap-1 font-semibold text-slate-700">
                            <CarFront size={12} /> {p.makeModel || 'Car'}{' '}
                            {p.registration ? `(${p.registration})` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px]">
                      <div>
                        <div className="text-slate-400 uppercase font-bold text-[9px]">Expiry</div>
                        <div className="font-bold text-slate-800">
                          {p.expiryDate
                            ? new Date(p.expiryDate).toLocaleDateString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : 'Not Set'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400 uppercase font-bold text-[9px]">Insurer</div>
                        <div className="font-bold text-slate-800 truncate">
                          {p.insurerName || p.policyType || 'Comprehensive'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400 uppercase font-bold text-[9px]">Commission</div>
                        <div className="font-bold text-emerald-700">
                          {p.commissionAmount ? `₹${p.commissionAmount.toLocaleString('en-IN')}` : '—'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={remindingId === p.id}
                          onClick={() => handleSendSingleReminder(p, 'WHATSAPP')}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-50 hover:bg-green-100 text-green-800 border border-green-200 text-[11px] font-bold transition-colors disabled:opacity-50"
                        >
                          <Send size={12} /> WhatsApp
                        </button>
                        <button
                          type="button"
                          disabled={remindingId === p.id}
                          onClick={() => handleSendSingleReminder(p, 'SMS')}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors disabled:opacity-50"
                        >
                          <BellRing size={12} /> SMS
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setRenewTarget(p)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition-colors"
                      >
                        <IndianRupee size={12} /> Renew &amp; Log Income
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* SEPARATE INSURANCE INCOME DASHBOARD */
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-md">
              <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-100">
                This Month Insurance Income
              </div>
              <div className="text-2xl md:text-3xl font-black mt-1">
                ₹{(incomeDashboard.monthCommissionIncome || 0).toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-emerald-100 mt-1">
                Separate from Car Sales Profit
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                Policies Renewed (Month)
              </div>
              <div className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white mt-1">
                {incomeDashboard.monthPoliciesRenewed || 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                All-time: {incomeDashboard.allTimePoliciesRenewed || 0} policies
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                Gross Premium (Month)
              </div>
              <div className="text-2xl md:text-3xl font-black text-blue-700 mt-1">
                ₹{(incomeDashboard.monthPremiumTotal || 0).toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                All-time: ₹{(incomeDashboard.allTimePremiumTotal || 0).toLocaleString('en-IN')}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                All-Time Insurance Income
              </div>
              <div className="text-2xl md:text-3xl font-black text-emerald-700 mt-1 flex items-center gap-1.5">
                <TrendingUp size={22} />
                ₹{(incomeDashboard.allTimeCommissionIncome || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* 6-Month Chart */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-4">
              Monthly Insurance Commission Trend (Last 6 Months)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={incomeDashboard.monthlyTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => `₹${Number(val || 0).toLocaleString('en-IN')}`} />
                  <Bar dataKey="income" name="Insurance Income" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Recent Insurance Income Entries */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">
              Insurance Commission Ledger Entries
            </div>
            {transactions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No insurance commission transactions logged yet. Use &quot;Renew &amp; Log Income&quot; on any policy.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((t) => (
                  <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-800 dark:text-slate-100">
                        {t.description}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {new Date(t.date).toLocaleDateString('en-GB')} · {t.account?.name || t.transactionMode}
                      </div>
                    </div>
                    <div className="font-black text-sm text-emerald-600">
                      +₹{Number(t.amount).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Manual Policy Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900 m-0">Add Insurance Policy</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleAddPolicySubmit} className="space-y-3 text-xs">
              <input name="customerName" required placeholder="Customer Name *" className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
              <input name="customerMobile" required maxLength={10} pattern="[0-9]{10}" placeholder="10-Digit Mobile *" className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
              <div className="grid grid-cols-2 gap-2">
                <input name="registration" placeholder="Reg No (GJ05...)" className="w-full p-3 rounded-xl border border-slate-200 font-semibold uppercase" />
                <input name="makeModel" placeholder="Car Make & Model" className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input name="insurerName" placeholder="Insurer (HDFC/Tata)" className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
                <select name="policyType" className="w-full p-3 rounded-xl border border-slate-200 font-semibold">
                  <option value="Comprehensive">Comprehensive</option>
                  <option value="Zero Dep">Zero Depreciation</option>
                  <option value="Third-Party">Third-Party</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Expiry Date</label>
                <input type="date" name="expiryDate" className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm"
              >
                {isSaving ? 'Saving...' : 'Save Insurance Policy'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Renew & Log Income Modal */}
      {renewTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRenewTarget(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-slate-900 m-0">Renew Policy &amp; Log Income</h3>
                <p className="text-xs text-slate-500 m-0">
                  {renewTarget.customerName} · {renewTarget.registration || renewTarget.makeModel}
                </p>
              </div>
              <button type="button" onClick={() => setRenewTarget(null)} className="text-slate-400">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleRenewalSubmit} className="space-y-3 text-xs">
              <input type="hidden" name="policyId" value={renewTarget.id} />
              <div className="grid grid-cols-2 gap-2">
                <input name="insurerName" defaultValue={renewTarget.insurerName || ''} placeholder="Insurer Name" className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
                <input name="policyNumber" defaultValue={renewTarget.policyNumber || ''} placeholder="Policy Number" className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">New Expiry Date *</label>
                  <input type="date" name="newExpiryDate" required className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Renewed Date</label>
                  <input type="date" name="renewedDate" defaultValue={todayDateStr} className="w-full p-3 rounded-xl border border-slate-200 font-semibold" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Total Premium (₹)</label>
                  <input type="number" name="premiumAmount" placeholder="e.g. 14500" className="w-full p-3 rounded-xl border border-slate-200 font-bold" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-emerald-700 block mb-1">Commission / Income (₹)</label>
                  <input type="number" name="commissionAmount" placeholder="e.g. 2200" className="w-full p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 font-bold text-emerald-900" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select name="paymentMode" className="w-full p-3 rounded-xl border border-slate-200 font-semibold">
                  <option value="BANK">Bank / UPI</option>
                  <option value="CASH">Cash</option>
                </select>
                <select name="paymentAccountId" className="w-full p-3 rounded-xl border border-slate-200 font-semibold">
                  <option value="">Deposit Account...</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
              >
                {isSaving ? 'Recording...' : 'Save Renewal & Record Income'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
