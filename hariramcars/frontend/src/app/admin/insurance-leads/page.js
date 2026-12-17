'use client';

import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Phone,
  Trash2,
  Search,
  Car,
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles,
  MessageCircle,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/api';

const STATUS_TABS = ['all', 'new', 'contacted', 'renewed', 'closed'];

function getBadgeStyle(status) {
  switch (status) {
    case 'new':
      return { icon: Sparkles, cls: 'text-purple-400 bg-purple-400/10 border-purple-400/20' };
    case 'contacted':
      return { icon: Clock, cls: 'text-blue-400 bg-blue-400/10 border-blue-400/20' };
    case 'renewed':
      return { icon: CheckCircle2, cls: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20' };
    case 'closed':
      return { icon: XCircle, cls: 'text-zinc-400 bg-zinc-400/10 border-zinc-400/20' };
    default:
      return { icon: Clock, cls: 'text-zinc-400 bg-zinc-400/10 border-zinc-400/20' };
  }
}

export default function AdminInsuranceLeadsPage() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');

  useEffect(() => {
    let active = true;
    const loadLeads = async () => {
      try {
        const res = await api.get('/insurance-leads?limit=100');
        if (active) setLeads(res.data?.leads || []);
      } catch {
        if (active) toast.error('Failed to load insurance leads');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadLeads();
    return () => {
      active = false;
    };
  }, []);

  const updateStatus = async (id, status) => {
    try {
      await api.put(`/insurance-leads/${id}`, { status });
      setLeads((prev) => prev.map((l) => (l._id === id ? { ...l, status } : l)));
      toast.success(`Status updated to ${status}`);
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this insurance lead?')) return;
    try {
      await api.delete(`/insurance-leads/${id}`);
      setLeads((prev) => prev.filter((l) => l._id !== id));
      toast.success('Lead deleted');
    } catch {
      toast.error('Failed to delete lead');
    }
  };

  const filtered = leads.filter((l) => {
    const matchesStatus = filterStatus === 'all' || l.status === filterStatus;
    const hay = `${l.ownerName || ''} ${l.phone || ''} ${l.registrationNumber || ''} ${l.carBrand || ''} ${l.carModel || ''}`.toLowerCase();
    return matchesStatus && hay.includes(searchTerm.toLowerCase());
  });

  return (
    <div className="min-h-screen pb-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white tracking-tight flex items-center gap-2.5" style={{ fontFamily: 'var(--font-outfit)' }}>
            <ShieldCheck className="text-blue-400" size={28} />
            Insurance Leads
          </h1>
          <p className="text-gray-400 mt-1 text-sm">
            Website quote &amp; renewal inquiries (auto-synced with Accounting Insurance Hub).
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 justify-between mb-6">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilterStatus(s)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider border transition-colors ${
                filterStatus === s
                  ? 'bg-purple-600 text-white border-purple-500'
                  : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <Search size={16} className="absolute left-3 top-2.5 text-zinc-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search name, phone, reg no..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white outline-none focus:border-purple-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <div className="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-12 text-center text-zinc-400">
          No insurance leads found.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((lead) => {
            const badge = getBadgeStyle(lead.status);
            const BadgeIcon = badge.icon;
            return (
              <div
                key={lead._id}
                className="rounded-2xl border border-white/10 bg-[var(--color-bg-card)] p-5 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-lg font-bold text-white">{lead.ownerName}</h3>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${badge.cls}`}>
                        <BadgeIcon size={12} /> {lead.status}
                      </span>
                      {lead.syncedToAccounting && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          Synced to Accounting
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400 mt-1 flex items-center gap-3 flex-wrap">
                      <span className="flex items-center gap-1 text-zinc-200 font-semibold">
                        <Phone size={12} /> {lead.phone}
                      </span>
                      {(lead.carBrand || lead.carModel || lead.registrationNumber) && (
                        <span className="flex items-center gap-1">
                          <Car size={12} />
                          {[lead.carBrand, lead.carModel, lead.registrationNumber].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(lead._id)}
                    className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete Lead"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs p-3 rounded-xl bg-white/[0.03] border border-white/5">
                  <div>
                    <div className="text-zinc-500 uppercase text-[10px] font-bold">Policy Type</div>
                    <div className="text-zinc-200 font-semibold">{lead.policyType || 'Comprehensive'}</div>
                  </div>
                  <div>
                    <div className="text-zinc-500 uppercase text-[10px] font-bold flex items-center gap-1">
                      <Calendar size={10} /> Expiry Date
                    </div>
                    <div className="text-zinc-200 font-semibold">
                      {lead.expiryDate ? new Date(lead.expiryDate).toLocaleDateString('en-GB') : 'Not provided'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <a
                      href={`tel:+91${lead.phone}`}
                      className="px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-300 border border-blue-500/30 text-xs font-bold hover:bg-blue-600/30 flex items-center gap-1"
                    >
                      <Phone size={12} /> Call
                    </a>
                    <a
                      href={`https://wa.me/91${lead.phone}?text=${encodeURIComponent(
                        `Namaste ${lead.ownerName}, regarding your car insurance quote from Hariram Motors...`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold hover:bg-emerald-600/30 flex items-center gap-1"
                    >
                      <MessageCircle size={12} /> WhatsApp
                    </a>
                  </div>

                  <select
                    value={lead.status}
                    onChange={(e) => updateStatus(lead._id, e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-bold text-white outline-none"
                  >
                    <option value="new" className="bg-[#15121b]">New</option>
                    <option value="contacted" className="bg-[#15121b]">Contacted</option>
                    <option value="renewed" className="bg-[#15121b]">Renewed</option>
                    <option value="closed" className="bg-[#15121b]">Closed</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
