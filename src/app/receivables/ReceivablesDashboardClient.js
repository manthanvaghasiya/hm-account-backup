'use client';

import { useState, useMemo } from 'react';
import { 
  HandCoins, 
  Car, 
  User, 
  Phone, 
  MessageCircle, 
  Search, 
  Filter, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  ArrowDownRight, 
  Building2, 
  Wallet,
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldAlert
} from 'lucide-react';
import ReceiveCollectionModal from './ReceiveCollectionModal';

export default function ReceivablesDashboardClient({ 
  initialVehicles = [], 
  accounts = [] 
}) {
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('PENDING'); // 'PENDING' | 'DIRECT' | 'AGENT' | 'CLEARED'
  const [selectedVehicleForPayment, setSelectedVehicleForPayment] = useState(null);
  const [expandedHistoryVehicleId, setExpandedHistoryVehicleId] = useState(null);

  // Overall statistics calculation
  const pendingVehicles = useMemo(() => vehicles.filter(v => v.salePendingBalance > 0), [vehicles]);
  const clearedVehicles = useMemo(() => vehicles.filter(v => v.salePendingBalance <= 0), [vehicles]);

  const totalMarketPending = useMemo(() => {
    return pendingVehicles.reduce((sum, v) => sum + v.salePendingBalance, 0);
  }, [pendingVehicles]);

  const totalCollectedSoFar = useMemo(() => {
    return vehicles.reduce((sum, v) => sum + v.receivedAmount, 0);
  }, [vehicles]);

  const totalSaleValue = useMemo(() => {
    return vehicles.reduce((sum, v) => sum + v.salePrice, 0);
  }, [vehicles]);

  const recoveryRate = totalSaleValue > 0 
    ? Math.round((totalCollectedSoFar / totalSaleValue) * 100) 
    : 0;

  // Filtered List
  const filteredVehicles = useMemo(() => {
    let result = vehicles;

    // Tab filter
    if (filterTab === 'PENDING') {
      result = result.filter(v => v.salePendingBalance > 0);
    } else if (filterTab === 'DIRECT') {
      result = result.filter(v => v.salePendingBalance > 0 && !v.receivableAccount);
    } else if (filterTab === 'AGENT') {
      result = result.filter(v => v.salePendingBalance > 0 && Boolean(v.receivableAccount));
    } else if (filterTab === 'CLEARED') {
      result = result.filter(v => v.salePendingBalance <= 0);
    }

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(v => {
        const make = (v.make || '').toLowerCase();
        const model = (v.model || '').toLowerCase();
        const reg = (v.registration || '').toLowerCase();
        const custName = (v.customerName || '').toLowerCase();
        const custMobile = (v.customerMobile || '').toLowerCase();
        const agentName = (v.receivableAccount?.name || '').toLowerCase();

        return make.includes(q) || 
               model.includes(q) || 
               reg.includes(q) || 
               custName.includes(q) || 
               custMobile.includes(q) ||
               agentName.includes(q);
      });
    }

    return result;
  }, [vehicles, filterTab, searchQuery]);

  const formatDate = (dateVal) => {
    if (!dateVal) return 'Unknown Date';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return 'Unknown Date';
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  const getDaysAgo = (dateVal) => {
    if (!dateVal) return '';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return '';
    const diffTime = Math.abs(new Date() - d);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return 'Sold today';
    if (diffDays === 1) return 'Sold yesterday';
    return `${diffDays} days ago`;
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 md:px-8 pt-2 pb-24 md:pb-8 flex flex-col gap-5 text-slate-900">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
              <HandCoins size={20} />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black tracking-tight text-slate-900 m-0">
                Pending Car Receivables (બાકી ઉઘરાણી)
              </h1>
              <p className="text-xs md:text-sm text-slate-500 font-medium m-0">
                Live market collections, pending customer car balances, and 1-click settlements
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 font-black text-xs inline-flex items-center gap-1.5 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            {pendingVehicles.length} Cars Awaiting Payment
          </span>
        </div>
      </div>

      {/* KPI Highlight Hero Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {/* Card 1: Total Market Pending (Glowing Amber Card) */}
        <div className="col-span-2 sm:col-span-1 bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-white border-2 border-amber-300/80 rounded-2xl p-4 shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 flex items-center gap-1">
              <HandCoins size={14} className="text-amber-600" />
              Total Pending (કુલ બાકી)
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
              Market
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-900 tracking-tight">
            ₹{totalMarketPending.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] font-bold text-amber-700 mt-2 flex items-center gap-1">
            Across {pendingVehicles.length} sold vehicles
          </div>
        </div>

        {/* Card 2: Total Collected */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <CheckCircle2 size={14} className="text-emerald-500" />
              Recovered (જમા થયેલ)
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-600 tracking-tight">
            ₹{totalCollectedSoFar.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 mt-2">
            {recoveryRate}% Recovery Rate
          </div>
        </div>

        {/* Card 3: Pending Cars Count */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Car size={14} className="text-indigo-500" />
              Pending Cars
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {pendingVehicles.length}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 mt-2">
            {clearedVehicles.length} already cleared
          </div>
        </div>

        {/* Card 4: Total Sold Volume */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Building2 size={14} className="text-purple-500" />
              Total Sales Volume
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-purple-900 tracking-tight">
            ₹{totalSaleValue.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 mt-2">
            {vehicles.length} Total Sold Cars
          </div>
        </div>
      </div>

      {/* Search and Tabs Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search car make, registration, customer, mobile..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 focus:bg-white text-slate-800 text-xs sm:text-sm font-semibold outline-none focus:border-indigo-500 transition-all"
          />
        </div>

        {/* Tab Chips */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
          <button
            onClick={() => setFilterTab('PENDING')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all shrink-0 ${
              filterTab === 'PENDING'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Pending ({pendingVehicles.length})
          </button>

          <button
            onClick={() => setFilterTab('DIRECT')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              filterTab === 'DIRECT'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Direct Customers
          </button>

          <button
            onClick={() => setFilterTab('AGENT')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              filterTab === 'AGENT'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Loan Agents
          </button>

          <button
            onClick={() => setFilterTab('CLEARED')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              filterTab === 'CLEARED'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Fully Cleared ({clearedVehicles.length})
          </button>
        </div>
      </div>

      {/* Main List of Vehicle Receivables */}
      <div className="flex flex-col gap-3.5">
        {filteredVehicles.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center text-center shadow-xs">
            <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mb-3 text-slate-400">
              <CheckCircle2 size={24} />
            </div>
            <h3 className="text-base font-bold text-slate-800 m-0 mb-1">
              No matching receivables found
            </h3>
            <p className="text-xs text-slate-500 max-w-sm m-0">
              {filterTab === 'PENDING' 
                ? 'All car collections are up to date! There are no pending car receivables matching your filter.'
                : 'Try adjusting your search query or switching tabs.'}
            </p>
          </div>
        ) : (
          filteredVehicles.map((car) => {
            const hasPending = car.salePendingBalance > 0;
            const percentPaid = car.salePrice > 0 
              ? Math.min(100, Math.round((car.receivedAmount / car.salePrice) * 100)) 
              : 100;
            const isHistoryExpanded = expandedHistoryVehicleId === car.id;

            return (
              <div 
                key={car.id}
                className={`bg-white rounded-2xl border transition-all duration-200 shadow-sm overflow-hidden ${
                  hasPending 
                    ? 'border-amber-200/90 hover:border-amber-300 hover:shadow-md' 
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Vehicle Header Bar */}
                <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                      hasPending 
                        ? 'bg-amber-50 text-amber-600 border-amber-200 shadow-xs' 
                        : 'bg-emerald-50 text-emerald-600 border-emerald-200'
                    }`}>
                      <Car size={22} />
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-black text-slate-900 m-0">
                          {car.make} {car.model}
                        </h3>
                        <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 tracking-wider">
                          {car.registration || 'UNREGISTERED'}
                        </span>
                        {hasPending ? (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                            Awaiting Collection
                          </span>
                        ) : (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                            <CheckCircle2 size={11} /> Fully Paid
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 mt-1">
                        <span className="flex items-center gap-1">
                          <Calendar size={12} className="text-slate-400" />
                          Sold on {formatDate(car.saleDate)}
                        </span>
                        {car.saleDate && (
                          <>
                            <span>•</span>
                            <span className="text-slate-400">{getDaysAgo(car.saleDate)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Direct Action Button */}
                  <div className="flex items-center gap-2 shrink-0">
                    {hasPending && (
                      <button
                        type="button"
                        onClick={() => setSelectedVehicleForPayment(car)}
                        className="w-full sm:w-auto py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-600 hover:to-indigo-700 text-white font-black text-xs sm:text-sm shadow-md shadow-indigo-600/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <HandCoins size={16} />
                        <span>Receive Payment (પૈસા જમા કરો)</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Main Details Grid */}
                <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Left Column: Financials & Highlights (7 cols) */}
                  <div className="lg:col-span-7 flex flex-col justify-between gap-3">
                    {/* Big Numbers Grid */}
                    <div className="grid grid-cols-3 gap-2.5">
                      {/* Sale Price */}
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                          Total Sale Price
                        </span>
                        <span className="text-sm sm:text-base font-black text-slate-800">
                          ₹{car.salePrice.toLocaleString('en-IN')}
                        </span>
                      </div>

                      {/* Collected */}
                      <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-0.5">
                          Received So Far
                        </span>
                        <span className="text-sm sm:text-base font-black text-emerald-700">
                          ₹{car.receivedAmount.toLocaleString('en-IN')}
                        </span>
                      </div>

                      {/* Pending Baki (Highlighted) */}
                      <div className={`p-3 rounded-xl border ${
                        hasPending 
                          ? 'bg-amber-50 border-amber-300/80 ring-2 ring-amber-400/20' 
                          : 'bg-slate-50 border-slate-200'
                      }`}>
                        <span className={`text-[10px] font-black uppercase tracking-wider block mb-0.5 ${
                          hasPending ? 'text-amber-700' : 'text-slate-400'
                        }`}>
                          Pending Baki (બાકી)
                        </span>
                        <span className={`text-sm sm:text-lg font-black tracking-tight ${
                          hasPending ? 'text-amber-700' : 'text-slate-600'
                        }`}>
                          ₹{car.salePendingBalance.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-slate-500">
                        <span>Collection Progress</span>
                        <span>{percentPaid}% Cleared</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div 
                          className={`h-full transition-all duration-500 rounded-full ${
                            percentPaid === 100 
                              ? 'bg-emerald-500' 
                              : 'bg-gradient-to-r from-amber-500 to-indigo-600'
                          }`}
                          style={{ width: `${percentPaid}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Customer & Contact (5 cols) */}
                  <div className="lg:col-span-5 flex flex-col justify-between p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70 gap-2.5">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                        Payer / Customer Details (ગ્રાહક વિગત)
                      </span>

                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-black text-xs shrink-0">
                          <User size={15} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-xs sm:text-sm font-black text-slate-900 block truncate">
                            {car.customerName || 'Direct Customer (ગ્રાહક)'}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 block truncate">
                            {car.receivableAccount ? `Linked Party: ${car.receivableAccount.name}` : 'Direct Vehicle Sale'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick Call & WhatsApp Action Buttons */}
                    {car.customerMobile ? (
                      <div className="flex items-center gap-2 pt-1 border-t border-slate-200/60">
                        <a
                          href={`tel:${car.customerMobile}`}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 hover:text-indigo-600 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                        >
                          <Phone size={13} className="text-indigo-600" />
                          <span>Call ({car.customerMobile})</span>
                        </a>

                        <a
                          href={`https://wa.me/91${car.customerMobile.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                            `નમસ્તે ${car.customerName || ''}, હરિરામ મોટર્સ માંથી. તમારી ગાડી (${car.make} ${car.model} ${car.registration || ''}) નું બાકી પેમેન્ટ ₹${car.salePendingBalance.toLocaleString('en-IN')} લેવાનું બાકી છે. કૃપા કરીને જમા કરાવવા વિનંતી. આભાર!`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                          title="Send WhatsApp Reminder"
                        >
                          <MessageCircle size={14} />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 font-medium italic">
                        No phone number recorded
                      </div>
                    )}
                  </div>
                </div>

                {/* Collapsible Payment History Accordion */}
                {car.collections && car.collections.length > 0 && (
                  <div className="border-t border-slate-100 bg-slate-50/50">
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryVehicleId(isHistoryExpanded ? null : car.id)}
                      className="w-full px-4 sm:px-5 py-2.5 flex items-center justify-between text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors"
                    >
                      <span className="flex items-center gap-1.5">
                        <ArrowDownRight size={14} className="text-emerald-600" />
                        <span>Payment Installments Received ({car.collections.length} entries)</span>
                      </span>
                      {isHistoryExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>

                    {isHistoryExpanded && (
                      <div className="px-4 sm:px-5 pb-3 pt-1 space-y-1.5">
                        {car.collections.map((tx) => (
                          <div 
                            key={tx.id} 
                            className="p-2.5 rounded-xl bg-white border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center font-bold text-[10px]">
                                ₹
                              </span>
                              <div>
                                <span className="font-bold text-slate-800 block leading-tight">
                                  {tx.description}
                                </span>
                                <span className="text-[10px] font-medium text-slate-400">
                                  {formatDate(tx.date)} • Deposited to {tx.accountName}
                                </span>
                              </div>
                            </div>

                            <span className="font-black text-emerald-600 text-sm">
                              +₹{tx.amount.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Receive Payment Modal */}
      {selectedVehicleForPayment && (
        <ReceiveCollectionModal
          vehicle={selectedVehicleForPayment}
          accounts={accounts}
          isOpen={Boolean(selectedVehicleForPayment)}
          onClose={() => setSelectedVehicleForPayment(null)}
          onSuccess={() => {
            // Auto-refresh list
            if (typeof window !== 'undefined') {
              window.location.reload();
            }
          }}
        />
      )}
    </div>
  );
}
