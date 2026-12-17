'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  ShieldCheck,
  PhoneCall,
  MessageCircle,
  Search,
  Trash2,
  Plus,
  RefreshCw,
  Edit3,
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  XCircle,
  Send,
  X,
  ArrowRightCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import toast from 'react-hot-toast';
import api from '@/lib/api';

const LEAD_STATUSES = ['all', 'new', 'contacted', 'quoted', 'converted', 'closed'];
const POLICY_FILTERS = [
  { key: 'all', label: 'All Policies' },
  { key: 'expiring_7', label: 'Expiring in 7 Days (Urgent)' },
  { key: 'expiring_30', label: 'Expiring in 30 Days' },
  { key: 'expired', label: 'Expired' },
  { key: 'renewed', label: 'Renewed' },
  { key: 'active', label: 'Active (30d+)' },
];

function getLeadBadge(status) {
  switch (status) {
    case 'new':
      return { icon: Sparkles, cls: 'text-purple-400 bg-purple-500/10 border-purple-500/25' };
    case 'contacted':
      return { icon: Clock, cls: 'text-blue-400 bg-blue-500/10 border-blue-500/25' };
    case 'quoted':
      return { icon: IndianRupee, cls: 'text-amber-400 bg-amber-500/10 border-amber-500/25' };
    case 'converted':
      return { icon: CheckCircle2, cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25' };
    default:
      return { icon: XCircle, cls: 'text-zinc-400 bg-zinc-500/10 border-zinc-500/25' };
  }
}

function getPolicyBadge(effectiveStatus, daysRemaining) {
  if (effectiveStatus === 'EXPIRED' || (typeof daysRemaining === 'number' && daysRemaining < 0)) {
    return 'text-red-400 bg-red-500/10 border-red-500/25';
  }
  if (effectiveStatus === 'EXPIRING_SOON' || (typeof daysRemaining === 'number' && daysRemaining <= 30)) {
    return 'text-amber-400 bg-amber-500/10 border-amber-500/25';
  }
  if (effectiveStatus === 'RENEWED') {
    return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25';
  }
  return 'text-blue-400 bg-blue-500/10 border-blue-500/25';
}

function formatDateInput(dt) {
  if (!dt) return '';
  const d = new Date(dt);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

function plusOneYearInput(dt) {
  const base = dt ? new Date(dt) : new Date();
  const safeBase = Number.isNaN(base.getTime()) || base < new Date() ? new Date() : base;
  const next = new Date(safeBase);
  next.setFullYear(next.getFullYear() + 1);
  return next.toISOString().split('T')[0];
}

function InsuranceHubContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const initialTab = ['leads', 'policies', 'dashboard'].includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'leads';
  const initialPolicyFilter = POLICY_FILTERS.some((f) => f.key === searchParams.get('filter'))
    ? searchParams.get('filter')
    : 'all';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [leads, setLeads] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [dashboard, setDashboard] = useState(null);

  const [loadingLeads, setLoadingLeads] = useState(true);
  const [loadingPolicies, setLoadingPolicies] = useState(true);
  const [loadingDashboard, setLoadingDashboard] = useState(true);

  const [leadStatusFilter, setLeadStatusFilter] = useState('all');
  const [policyFilter, setPolicyFilter] = useState(initialPolicyFilter);
  const [searchTerm, setSearchTerm] = useState('');

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [renewTarget, setRenewTarget] = useState(null);
  const [convertTarget, setConvertTarget] = useState(null);
  const [savingModal, setSavingModal] = useState(false);
  const [remindingId, setRemindingId] = useState(null);

  const loadLeads = useCallback(async () => {
    setLoadingLeads(true);
    try {
      const res = await api.get('/insurance-leads?limit=200');
      setLeads(res.data?.leads || []);
    } catch {
      toast.error('Failed to load insurance leads');
    } finally {
      setLoadingLeads(false);
    }
  }, []);

  const loadPolicies = useCallback(async () => {
    setLoadingPolicies(true);
    try {
      const res = await api.get(`/insurance-policies?status=${encodeURIComponent(policyFilter)}`);
      setPolicies(res.data?.policies || []);
    } catch {
      toast.error('Failed to load insurance policies');
    } finally {
      setLoadingPolicies(false);
    }
  }, [policyFilter]);

  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const res = await api.get('/insurance-policies/dashboard');
      setDashboard(res.data || null);
    } catch {
      toast.error('Failed to load insurance income dashboard');
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [leadsRes, dashRes] = await Promise.all([
          api.get('/insurance-leads?limit=200'),
          api.get('/insurance-policies/dashboard'),
        ]);
        if (active) {
          setLeads(leadsRes.data?.leads || []);
          setDashboard(dashRes.data || null);
        }
      } catch {
        if (active) toast.error('Failed to load initial insurance data');
      } finally {
        if (active) {
          setLoadingLeads(false);
          setLoadingDashboard(false);
        }
      }
    };
    init();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const fetchFilteredPolicies = async () => {
      try {
        const res = await api.get(`/insurance-policies?status=${encodeURIComponent(policyFilter)}`);
        if (active) setPolicies(res.data?.policies || []);
      } catch {
        if (active) toast.error('Failed to load insurance policies');
      } finally {
        if (active) setLoadingPolicies(false);
      }
    };
    fetchFilteredPolicies();
    return () => {
      active = false;
    };
  }, [policyFilter]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', tab);
    router.replace(`/admin/insurance?${params.toString()}`);
  };

  // Lead Actions
  const handleLeadStatusChange = async (id, status) => {
    try {
      await api.put(`/insurance-leads/${id}`, { status });
      setLeads((prev) => prev.map((l) => (l._id === id ? { ...l, status } : l)));
      toast.success(`Lead marked as ${status}`);
    } catch {
      toast.error('Failed to update lead status');
    }
  };

  const handleDeleteLead = async (id) => {
    if (!confirm('Delete this website insurance lead?')) return;
    try {
      await api.delete(`/insurance-leads/${id}`);
      setLeads((prev) => prev.filter((l) => l._id !== id));
      toast.success('Lead deleted');
      loadDashboard();
    } catch {
      toast.error('Failed to delete lead');
    }
  };

  // Policy Actions
  const handleDeletePolicy = async (id) => {
    if (!confirm('Delete this insurance policy permanently?')) return;
    try {
      await api.delete(`/insurance-policies/${id}`);
      setPolicies((prev) => prev.filter((p) => p._id !== id));
      toast.success('Policy deleted');
      loadDashboard();
    } catch {
      toast.error('Failed to delete policy');
    }
  };

  const handleSendReminder = async (policy, channel = 'WHATSAPP') => {
    setRemindingId(policy._id);
    try {
      const res = await api.post(`/insurance-policies/${policy._id}/remind`, { channel });
      const data = res.data;
      if (data?.success && !data?.isDryRun) {
        toast.success(`Reminder sent via ${channel}!`);
      } else if (data?.fallbackUrl) {
        window.open(data.fallbackUrl, '_blank', 'noopener,noreferrer');
        toast.success('Opened WhatsApp reminder (DRY_RUN logged)');
      } else {
        toast.error(data?.error || 'Could not send reminder');
      }
      loadPolicies();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to dispatch reminder');
    } finally {
      setRemindingId(null);
    }
  };

  // Filtered lists
  const filteredLeads = leads.filter((l) => {
    const matchStatus = leadStatusFilter === 'all' || l.status === leadStatusFilter;
    const hay = `${l.ownerName || ''} ${l.phone || ''} ${l.registrationNumber || ''} ${l.carBrand || ''} ${l.carModel || ''}`.toLowerCase();
    return matchStatus && hay.includes(searchTerm.toLowerCase());
  });

  const filteredPolicies = policies.filter((p) => {
    const hay = `${p.customerName || ''} ${p.customerMobile || ''} ${p.registrationNumber || ''} ${p.carBrand || ''} ${p.carModel || ''} ${p.insurerName || ''}`.toLowerCase();
    return hay.includes(searchTerm.toLowerCase());
  });

  const kpis = dashboard?.kpis || {};

  return (
    <div className="min-h-screen pb-12 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5"
            style={{ fontFamily: 'var(--font-outfit)' }}
          >
            <ShieldCheck className="text-emerald-400" size={28} />
            Insurance Hub
          </h1>
          <p className="text-gray-400 mt-1 text-sm">
            Website insurance leads, policy renewals, automated WhatsApp alerts &amp; commission analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadLeads();
              loadPolicies();
              loadDashboard();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 transition-colors"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingPolicy(null);
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 transition-colors"
          >
            <Plus size={15} /> Add Policy
          </button>
        </div>
      </div>

      {/* Top 3-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => switchTab('leads')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
              activeTab === 'leads'
                ? 'bg-purple-600 text-white border-purple-500 shadow-md shadow-purple-600/25'
                : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
            }`}
          >
            Website Leads ({leads.length})
          </button>
          <button
            type="button"
            onClick={() => switchTab('policies')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              activeTab === 'policies'
                ? 'bg-purple-600 text-white border-purple-500 shadow-md shadow-purple-600/25'
                : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
            }`}
          >
            <span>Policies &amp; Renewals</span>
            {(kpis.expiring7Count || 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500 text-black font-black">
                {kpis.expiring7Count} urgent
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => switchTab('dashboard')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              activeTab === 'dashboard'
                ? 'bg-purple-600 text-white border-purple-500 shadow-md shadow-purple-600/25'
                : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
            }`}
          >
            <TrendingUp size={14} /> Income Dashboard
          </button>
        </div>

        {activeTab !== 'dashboard' && (
          <div className="relative w-full sm:w-72">
            <Search size={15} className="absolute left-3 top-2.5 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, phone, GJ reg..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white outline-none focus:border-purple-500"
            />
          </div>
        )}
      </div>

      {/* ═══════════════ TAB 1: WEBSITE LEADS ═══════════════ */}
      {activeTab === 'leads' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {LEAD_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setLeadStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider border transition-colors ${
                  leadStatusFilter === st
                    ? 'bg-purple-600/30 text-purple-200 border-purple-500'
                    : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {loadingLeads ? (
            <div className="py-16 flex justify-center">
              <div className="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full" />
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-10 text-center text-zinc-400 text-sm">
              No website insurance leads found.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredLeads.map((lead) => {
                const badge = getLeadBadge(lead.status);
                const BadgeIcon = badge.icon;
                const cleanPhone = String(lead.phone || '').replace(/[^\d]/g, '').slice(-10);
                const waMsg = `Namaste ${lead.ownerName}, thank you for requesting a ${lead.policyType || 'Car Insurance'} quote with Hariram Motors Surat${lead.registrationNumber ? ` for ${lead.registrationNumber}` : ''}.`;
                return (
                  <div
                    key={lead._id}
                    className="rounded-2xl border border-white/10 bg-[#12121a] p-5 flex flex-col justify-between gap-4 hover:border-purple-500/40 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-white m-0">{lead.ownerName}</h3>
                          <p className="text-xs text-zinc-400 mt-0.5">{lead.phone}</p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase border ${badge.cls}`}
                        >
                          <BadgeIcon size={12} /> {lead.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-white/[0.03] border border-white/5 rounded-xl p-3">
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Car / Reg</span>
                          <span className="text-zinc-200 font-semibold">
                            {[lead.carBrand, lead.carModel].filter(Boolean).join(' ') || 'Car'}{' '}
                            {lead.registrationNumber ? `(${lead.registrationNumber})` : ''}
                          </span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Cover</span>
                          <span className="text-zinc-200 font-semibold">{lead.policyType || 'Comprehensive'}</span>
                        </div>
                        {lead.expiryDate && (
                          <div className="col-span-2">
                            <span className="text-zinc-500 text-[10px] uppercase mr-1.5">Expiry:</span>
                            <span className="text-amber-300 font-semibold">
                              {new Date(lead.expiryDate).toLocaleDateString('en-IN')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`tel:+91${cleanPhone}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 text-xs font-bold border border-blue-500/30"
                        >
                          <PhoneCall size={13} /> Call
                        </a>
                        <a
                          href={`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(waMsg)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 text-xs font-bold border border-emerald-500/30"
                        >
                          <MessageCircle size={13} /> WhatsApp
                        </a>
                        {lead.status !== 'converted' && (
                          <button
                            type="button"
                            onClick={() => setConvertTarget(lead)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-colors"
                          >
                            <ArrowRightCircle size={13} /> Convert to Policy
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={lead.status}
                          onChange={(e) => handleLeadStatusChange(lead._id, e.target.value)}
                          className="bg-[#0d0d14] border border-white/10 rounded-lg px-2 py-1 text-xs text-zinc-200 outline-none"
                        >
                          {LEAD_STATUSES.filter((s) => s !== 'all').map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteLead(lead._id)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════ TAB 2: POLICIES & RENEWALS ═══════════════ */}
      {activeTab === 'policies' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {POLICY_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setPolicyFilter(f.key)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                  policyFilter === f.key
                    ? 'bg-purple-600/30 text-purple-200 border-purple-500'
                    : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loadingPolicies ? (
            <div className="py-16 flex justify-center">
              <div className="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full" />
            </div>
          ) : filteredPolicies.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-10 text-center text-zinc-400 text-sm">
              No policies match this filter. Use &quot;Add Policy&quot; or convert a Website Lead.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPolicies.map((pol) => {
                const days = pol.daysRemaining;
                const badgeCls = getPolicyBadge(pol.effectiveStatus || pol.status, days);
                const cleanPhone = String(pol.customerMobile || '').replace(/[^\d]/g, '').slice(-10);
                const dayLabel =
                  typeof days === 'number'
                    ? days < 0
                      ? `Expired ${Math.abs(days)}d ago`
                      : days === 0
                      ? 'Expires TODAY'
                      : `Due in ${days}d`
                    : pol.status;

                return (
                  <div
                    key={pol._id}
                    className="rounded-2xl border border-white/10 bg-[#12121a] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-purple-500/35 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-white">{pol.customerName}</span>
                        <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${badgeCls}`}>
                          {dayLabel}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/5 text-zinc-400 border border-white/10">
                          {pol.policyType} · {pol.source}
                        </span>
                      </div>

                      <div className="text-xs text-zinc-400 flex flex-wrap gap-x-3 gap-y-1">
                        <span>📱 {pol.customerMobile}</span>
                        <span>
                          🚗 {[pol.carBrand, pol.carModel].filter(Boolean).join(' ') || 'Car'}
                          {pol.registrationNumber ? ` (${pol.registrationNumber})` : ''}
                        </span>
                        <span>
                          📅 Expiry:{' '}
                          <strong className="text-zinc-200">
                            {pol.expiryDate ? new Date(pol.expiryDate).toLocaleDateString('en-IN') : '—'}
                          </strong>
                        </span>
                        {pol.insurerName && <span>🏢 {pol.insurerName}</span>}
                        {Number(pol.commissionAmount || 0) > 0 && (
                          <span className="text-emerald-400 font-semibold">
                            Commission: ₹{Number(pol.commissionAmount).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={`tel:+91${cleanPhone}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 text-xs font-bold border border-blue-500/30"
                      >
                        <PhoneCall size={13} /> Call
                      </a>
                      <button
                        type="button"
                        disabled={remindingId === pol._id}
                        onClick={() => handleSendReminder(pol, 'WHATSAPP')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 text-xs font-bold border border-emerald-500/30 disabled:opacity-50"
                      >
                        <Send size={13} /> {remindingId === pol._id ? 'Sending...' : 'Remind'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenewTarget(pol)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-black transition-colors"
                      >
                        <CheckCircle2 size={13} /> Mark Renewed
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPolicy(pol);
                          setShowAddModal(true);
                        }}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                        title="Edit Policy"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePolicy(pol._id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
                        title="Delete Policy"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════ TAB 3: INCOME DASHBOARD ═══════════════ */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {loadingDashboard ? (
            <div className="py-16 flex justify-center">
              <div className="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="rounded-2xl bg-[#12121a] border border-emerald-500/25 p-5">
                  <div className="text-[11px] uppercase font-bold text-zinc-400">Monthly Commission Income</div>
                  <div className="text-2xl sm:text-3xl font-black text-emerald-400 mt-1">
                    ₹{Number(kpis.monthlyCommission || 0).toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    All-time: ₹{Number(kpis.allTimeCommission || 0).toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#12121a] border border-white/10 p-5">
                  <div className="text-[11px] uppercase font-bold text-zinc-400">Policies Renewed (This Month)</div>
                  <div className="text-2xl sm:text-3xl font-black text-white mt-1">
                    {kpis.totalPoliciesRenewed || 0}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    All-time renewals: {kpis.allTimeRenewals || 0}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#12121a] border border-white/10 p-5">
                  <div className="text-[11px] uppercase font-bold text-zinc-400">Gross Premium Handled</div>
                  <div className="text-2xl sm:text-3xl font-black text-blue-400 mt-1">
                    ₹{Number(kpis.grossPremiumHandled || 0).toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    All-time: ₹{Number(kpis.allTimePremium || 0).toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#12121a] border border-white/10 p-5">
                  <div className="text-[11px] uppercase font-bold text-zinc-400">Active Policies</div>
                  <div className="text-2xl font-black text-white mt-1">{kpis.activePolicies || 0}</div>
                  <div className="text-[11px] text-red-400 mt-1">Expired: {kpis.expiredCount || 0}</div>
                </div>

                <div className="rounded-2xl bg-[#12121a] border border-amber-500/25 p-5">
                  <div className="text-[11px] uppercase font-bold text-zinc-400">Pending Renewals (This Month)</div>
                  <div className="text-2xl font-black text-amber-400 mt-1">{kpis.pendingRenewalsThisMonth || 0}</div>
                  <div className="text-[11px] text-amber-300/80 mt-1 flex items-center gap-1">
                    <AlertTriangle size={11} /> Next 7 days: {kpis.expiring7Count || 0}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#12121a] border border-purple-500/25 p-5">
                  <div className="text-[11px] uppercase font-bold text-zinc-400">Lead-to-Policy Conversion</div>
                  <div className="text-2xl font-black text-purple-400 mt-1">{kpis.leadConversionRate || 0}%</div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    {kpis.convertedLeads || 0} of {kpis.totalLeads || 0} website leads
                  </div>
                </div>
              </div>

              {/* Monthly Commission Chart */}
              <div className="rounded-2xl bg-[#12121a] border border-white/10 p-5">
                <h2 className="text-base font-bold text-white mb-4 flex items-center gap-2">
                  <TrendingUp size={17} className="text-emerald-400" />
                  6-Month Insurance Commission Trend
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dashboard?.monthlyTrend || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="month" stroke="#a1a1aa" fontSize={12} />
                      <YAxis stroke="#a1a1aa" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#12121a',
                          borderColor: 'rgba(255,255,255,0.1)',
                          borderRadius: '12px',
                          color: '#fff',
                        }}
                      />
                      <Bar dataKey="commission" name="Commission (₹)" fill="#10b981" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Recent Renewal Income Entries */}
              <div className="rounded-2xl bg-[#12121a] border border-white/10 overflow-hidden">
                <div className="px-5 py-4 border-b border-white/10 font-bold text-white text-sm">
                  Recent Insurance Renewal Income
                </div>
                {(dashboard?.recentRenewals || []).length === 0 ? (
                  <div className="p-8 text-center text-xs text-zinc-500">
                    No policy renewals recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white/[0.03] text-zinc-400 uppercase text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4">Vehicle</th>
                          <th className="py-3 px-4">Insurer</th>
                          <th className="py-3 px-4 text-right">Premium</th>
                          <th className="py-3 px-4 text-right">Commission</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {dashboard.recentRenewals.map((r, idx) => (
                          <tr key={`${r.policyId}-${idx}`} className="hover:bg-white/[0.02]">
                            <td className="py-3 px-4 text-zinc-400">
                              {new Date(r.renewedAt).toLocaleDateString('en-IN')}
                            </td>
                            <td className="py-3 px-4 font-bold text-white">{r.customerName}</td>
                            <td className="py-3 px-4 text-zinc-300">
                              {r.carLabel || 'Vehicle'} {r.registrationNumber ? `(${r.registrationNumber})` : ''}
                            </td>
                            <td className="py-3 px-4 text-zinc-400">{r.insurerName || '—'}</td>
                            <td className="py-3 px-4 text-right text-zinc-300">
                              ₹{Number(r.premiumAmount || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-4 text-right font-bold text-emerald-400">
                              ₹{Number(r.commissionAmount || 0).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ═══════════════ MODAL: ADD / EDIT POLICY ═══════════════ */}
      {showAddModal && (
        <PolicyFormModal
          initialPolicy={editingPolicy}
          saving={savingModal}
          onClose={() => {
            setShowAddModal(false);
            setEditingPolicy(null);
          }}
          onSubmit={async (payload) => {
            setSavingModal(true);
            try {
              if (editingPolicy) {
                await api.put(`/insurance-policies/${editingPolicy._id}`, payload);
                toast.success('Policy updated!');
              } else {
                await api.post('/insurance-policies', payload);
                toast.success('Policy added!');
              }
              setShowAddModal(false);
              setEditingPolicy(null);
              loadPolicies();
              loadDashboard();
            } catch (err) {
              toast.error(err?.response?.data?.error || 'Failed to save policy');
            } finally {
              setSavingModal(false);
            }
          }}
        />
      )}

      {/* ═══════════════ MODAL: CONVERT LEAD TO POLICY ═══════════════ */}
      {convertTarget && (
        <PolicyFormModal
          title="Convert Website Lead to Policy"
          submitLabel="Create Policy & Mark Lead Converted"
          initialPolicy={{
            customerName: convertTarget.ownerName,
            customerMobile: convertTarget.phone,
            registrationNumber: convertTarget.registrationNumber || '',
            carBrand: convertTarget.carBrand || '',
            carModel: convertTarget.carModel || '',
            policyType: convertTarget.policyType === 'Zero Dep' ? 'Zero-Dep' : convertTarget.policyType || 'Comprehensive',
            expiryDate: convertTarget.expiryDate || plusOneYearInput(),
            notes: convertTarget.notes || '',
          }}
          saving={savingModal}
          onClose={() => setConvertTarget(null)}
          onSubmit={async (payload) => {
            setSavingModal(true);
            try {
              await api.post(`/insurance-policies/from-lead/${convertTarget._id}`, payload);
              toast.success('Lead converted to Insurance Policy!');
              setConvertTarget(null);
              loadLeads();
              loadPolicies();
              loadDashboard();
            } catch (err) {
              toast.error(err?.response?.data?.error || 'Conversion failed');
            } finally {
              setSavingModal(false);
            }
          }}
        />
      )}

      {/* ═══════════════ MODAL: MARK RENEWED ═══════════════ */}
      {renewTarget && (
        <RenewPolicyModal
          policy={renewTarget}
          saving={savingModal}
          onClose={() => setRenewTarget(null)}
          onSubmit={async (payload) => {
            setSavingModal(true);
            try {
              await api.post(`/insurance-policies/${renewTarget._id}/renew`, payload);
              toast.success('Policy marked Renewed & commission logged!');
              setRenewTarget(null);
              loadPolicies();
              loadDashboard();
            } catch (err) {
              toast.error(err?.response?.data?.error || 'Renewal failed');
            } finally {
              setSavingModal(false);
            }
          }}
        />
      )}
    </div>
  );
}

function PolicyFormModal({ initialPolicy, title, submitLabel, saving, onClose, onSubmit }) {
  const [form, setForm] = useState({
    source: initialPolicy?.source || 'MANUAL',
    customerName: initialPolicy?.customerName || '',
    customerMobile: initialPolicy?.customerMobile || '',
    registrationNumber: initialPolicy?.registrationNumber || '',
    carBrand: initialPolicy?.carBrand || '',
    carModel: initialPolicy?.carModel || '',
    insurerName: initialPolicy?.insurerName || '',
    policyType: initialPolicy?.policyType || 'Comprehensive',
    policyNumber: initialPolicy?.policyNumber || '',
    expiryDate: formatDateInput(initialPolicy?.expiryDate) || plusOneYearInput(),
    premiumAmount: initialPolicy?.premiumAmount || '',
    commissionAmount: initialPolicy?.commissionAmount || '',
    notes: initialPolicy?.notes || '',
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#15121b] border border-white/10 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white m-0">
            {title || (initialPolicy?._id ? 'Edit Insurance Policy' : 'Add Insurance Policy')}
          </h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Customer Name *</label>
              <input
                required
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Mobile (10-digit) *</label>
              <input
                required
                maxLength={10}
                value={form.customerMobile}
                onChange={(e) => setForm({ ...form, customerMobile: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Registration Number</label>
              <input
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value.toUpperCase() })}
                placeholder="GJ05AB1234"
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Source</label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-[#0d0d14] border border-white/10 text-white outline-none focus:border-purple-500"
              >
                <option value="CAR_SALE">Sold Car Customer</option>
                <option value="MANUAL">Walk-in / Manual</option>
                <option value="WEBSITE_LEAD">Website Lead</option>
              </select>
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Car Brand</label>
              <input
                value={form.carBrand}
                onChange={(e) => setForm({ ...form, carBrand: e.target.value })}
                placeholder="e.g. Hyundai"
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Car Model</label>
              <input
                value={form.carModel}
                onChange={(e) => setForm({ ...form, carModel: e.target.value })}
                placeholder="e.g. Creta SX"
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Expiry Date *</label>
              <input
                type="date"
                required
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Policy Type</label>
              <select
                value={form.policyType}
                onChange={(e) => setForm({ ...form, policyType: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-[#0d0d14] border border-white/10 text-white outline-none focus:border-purple-500"
              >
                <option value="Comprehensive">Comprehensive</option>
                <option value="Zero-Dep">Zero-Dep</option>
                <option value="Third-Party">Third-Party</option>
              </select>
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Insurer</label>
              <input
                value={form.insurerName}
                onChange={(e) => setForm({ ...form, insurerName: e.target.value })}
                placeholder="HDFC ERGO / ICICI"
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Policy Number</label>
              <input
                value={form.policyNumber}
                onChange={(e) => setForm({ ...form, policyNumber: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Premium (₹)</label>
              <input
                type="number"
                value={form.premiumAmount}
                onChange={(e) => setForm({ ...form, premiumAmount: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Commission Earned (₹)</label>
              <input
                type="number"
                value={form.commissionAmount}
                onChange={(e) => setForm({ ...form, commissionAmount: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-purple-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/5 text-zinc-300 font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50"
            >
              {saving ? 'Saving...' : submitLabel || 'Save Policy'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RenewPolicyModal({ policy, saving, onClose, onSubmit }) {
  const [form, setForm] = useState({
    newExpiryDate: plusOneYearInput(policy.expiryDate),
    insurerName: policy.insurerName || '',
    policyNumber: policy.policyNumber || '',
    policyType: policy.policyType || 'Comprehensive',
    premiumAmount: '',
    commissionAmount: '',
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#15121b] border border-white/10 rounded-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white m-0">Mark Policy Renewed</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {policy.customerName} · {policy.registrationNumber || policy.carModel || 'Car'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="text-zinc-400 font-bold block mb-1">New Expiry Date *</label>
            <input
              type="date"
              required
              value={form.newExpiryDate}
              onChange={(e) => setForm({ ...form, newExpiryDate: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Insurer</label>
              <input
                value={form.insurerName}
                onChange={(e) => setForm({ ...form, insurerName: e.target.value })}
                placeholder="HDFC ERGO"
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Policy Type</label>
              <select
                value={form.policyType}
                onChange={(e) => setForm({ ...form, policyType: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-[#0d0d14] border border-white/10 text-white outline-none focus:border-emerald-500"
              >
                <option value="Comprehensive">Comprehensive</option>
                <option value="Zero-Dep">Zero-Dep</option>
                <option value="Third-Party">Third-Party</option>
              </select>
            </div>
            <div>
              <label className="text-zinc-400 font-bold block mb-1">Premium Paid (₹) *</label>
              <input
                type="number"
                required
                value={form.premiumAmount}
                onChange={(e) => setForm({ ...form, premiumAmount: e.target.value })}
                placeholder="14500"
                className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="text-emerald-400 font-bold block mb-1">Commission Earned (₹) *</label>
              <input
                type="number"
                required
                value={form.commissionAmount}
                onChange={(e) => setForm({ ...form, commissionAmount: e.target.value })}
                placeholder="2200"
                className="w-full p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 text-zinc-300 font-bold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black disabled:opacity-50"
            >
              {saving ? 'Logging...' : 'Confirm Renewal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminInsuranceHubPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full" />
        </div>
      }
    >
      <InsuranceHubContent />
    </Suspense>
  );
}
