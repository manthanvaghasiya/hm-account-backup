'use client';

import { useState, useMemo } from 'react';
import { Building2, Car, ArrowDownRight, ArrowUpRight, TrendingUp, Receipt, Wallet, BookOpen, Search, X, CheckCircle2, ChevronDown, Clock, MessageSquare, Share2 } from 'lucide-react';
import TransactionActions from '../expenses/TransactionActions';
import TransactionDetailModal from '@/components/TransactionDetailModal';
import { updateExpense, deleteExpense } from '@/actions/expenses';
import { openWhatsAppQuery } from '@/lib/shareHelper';

const formatDate = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  });
};

const formatTime = (timeVal) => {
  if (!timeVal) return '';
  const d = new Date(timeVal);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata'
  });
};

import { calculateCashBasisExpense, calculateCashBasisIncome } from '@/lib/cashBasis';

const PaymentSource = ({ source, accounts, inline = false }) => {
  if (!source) return <span className="text-slate-300 dark:text-slate-600 font-bold">-</span>;
  
  try {
    if (typeof source === 'string' && source.startsWith('{') && source.includes('"payments"')) {
      const parsed = JSON.parse(source);
      if (parsed.payments && Array.isArray(parsed.payments)) {
        if (inline) {
          return (
            <span className="text-slate-700 dark:text-slate-300 font-bold tracking-wider inline-flex gap-1 items-center">
              {parsed.payments.map((p, i) => {
                const accName = accounts?.find(a => a.id === p.accountId)?.name || p.mode;
                const displayName = accName === 'UGHRANI' ? 'MARKET PLACE' : accName;
                return (
                  <span key={i}>
                    {displayName} {parsed.payments.length > 1 && <span className="opacity-70">(₹{Number(p.amount || 0).toLocaleString('en-IN')})</span>}
                    {i < parsed.payments.length - 1 ? ', ' : ''}
                  </span>
                );
              })}
            </span>
          );
        }
        
        return (
          <div className="flex flex-wrap gap-1">
            {parsed.payments.map((p, i) => {
              const accName = accounts?.find(a => a.id === p.accountId)?.name || p.mode;
              const displayName = accName === 'UGHRANI' ? 'MARKET PLACE' : accName;
              return (
                <span key={i} className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider text-[9px] whitespace-nowrap inline-flex items-center gap-1">
                  {displayName} {parsed.payments.length > 1 && <span className="opacity-70">(₹{Number(p.amount || 0).toLocaleString('en-IN')})</span>}
                </span>
              );
            })}
          </div>
        );
      }
    }
  } catch(e) {
    console.error('Error parsing payment source:', e);
  }
  
  const displayName = source === 'UGHRANI' ? 'MARKET PLACE' : source;
  
  if (inline) {
    return <span className="text-slate-700 dark:text-slate-300">{displayName}</span>;
  }
  
  return (
    <span className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 px-2 py-1 rounded font-bold uppercase tracking-wider text-[10px] inline-block">
      {displayName}
    </span>
  );
};



export default function LedgerTabs({ income, expenses, totalIncome, totalExpenses, accounts = [], vehicles = [], soldVehicles = [] }) {
  const [activeTab, setActiveTab] = useState('INCOME');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('ALL');
  const [showCarMarginBreakdown, setShowCarMarginBreakdown] = useState(false);
  const [selectedTx, setSelectedTx] = useState(null);
  const [editingTx, setEditingTx] = useState(null);
  const [deletingTx, setDeletingTx] = useState(null);
  const [page, setPage] = useState(1);
  const ITEMS_PER_PAGE = 50;

  // Reset page on filter or tab change
  useMemo(() => {
    setPage(1);
  }, [activeTab, filterType, searchQuery]); // 'ALL', 'CASH', 'BANK', 'TRANSFERS'

  const applyFilters = (data) => {
    if (!data) return [];
    
    let filtered = data;

    // Apply Chip Filter
    if (filterType === 'CASH') {
      filtered = filtered.filter(item => {
        if (typeof item.paymentSource === 'string' && item.paymentSource.startsWith('{') && item.paymentSource.includes('"payments"')) {
          try {
            const parsed = JSON.parse(item.paymentSource);
            return parsed.payments.some(p => p.mode === 'CASH');
          } catch(e) {}
        }
        return item.paymentSource === 'CASH' || item.paymentSource?.toLowerCase().includes('cash') || item.transactionMode === 'CASH';
      });
    } else if (filterType === 'BANK') {
      filtered = filtered.filter(item => {
        if (typeof item.paymentSource === 'string' && item.paymentSource.startsWith('{') && item.paymentSource.includes('"payments"')) {
          try {
            const parsed = JSON.parse(item.paymentSource);
            return parsed.payments.some(p => p.mode === 'BANK');
          } catch(e) {}
        }
        const isCash = item.paymentSource === 'CASH' || item.paymentSource?.toLowerCase().includes('cash') || item.transactionMode === 'CASH';
        const isBank = item.paymentSource === 'BANK' || item.paymentSource?.toLowerCase().includes('bank') || item.transactionMode === 'BANK';
        return !isCash && !item.isTransfer && item.paymentSource !== 'UNKNOWN' && (isBank || (!isCash && item.paymentSource !== 'PENDING' && item.paymentSource));
      });
    } else if (filterType === 'TRANSFERS') {
      filtered = filtered.filter(item => item.isTransfer);
    } else if (filterType === 'CAR_EXPENSE') {
      filtered = filtered.filter(item => item.expenseType === 'CAR_EXPENSE');
    } else if (filterType === 'OFFICE_EXPENSE') {
      filtered = filtered.filter(item => item.expenseType === 'OFFICE_EXPENSE');
    } else if (filterType === 'ADVANCE') {
      filtered = filtered.filter(item => item.isStaffAdvance || item.accountType === 'STAFF');
    } else if (['STAFF', 'PARTNER'].includes(filterType)) {
      filtered = filtered.filter(item => item.accountType === filterType);
    } else if (filterType === 'VEHICLE_SALE') {
      filtered = filtered.filter(item => item.rawCategory === 'VEHICLE_SALE');
    } else if (filterType === 'CAPITAL_INJECTION') {
      filtered = filtered.filter(item => item.rawCategory === 'CAPITAL_INJECTION' || item.description?.includes('Capital'));
    } else if (filterType === 'GENERAL') {
      filtered = filtered.filter(item => item.rawCategory === 'GENERAL' || (!item.rawCategory && item.expenseType === 'INCOME'));
    }

    // Apply Text Search
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase().trim();
      filtered = filtered.filter(item => {
        const descMatch = item.description?.toLowerCase().includes(q);
        const recipientMatch = item.recipient?.toLowerCase().includes(q);
        const amountMatch = item.amount?.toString().includes(q);
        const carMatch = item.vehicle ? `${item.vehicle.make} ${item.vehicle.model} ${item.vehicle.registration}`.toLowerCase().includes(q) : false;
        
        const dateStr = formatDate(item.date).toLowerCase();
        const timeStr = formatTime(item.createdAt || item.date).toLowerCase();
        const dateTimeMatch = dateStr.includes(q) || timeStr.includes(q);

        return descMatch || recipientMatch || amountMatch || carMatch || dateTimeMatch;
      });
    }

    return filtered;
  };

  const filteredIncome = useMemo(() => applyFilters(income), [income, filterType, searchQuery]);
  const filteredExpenses = useMemo(() => applyFilters(expenses), [expenses, filterType, searchQuery]);

  const netProfit = totalIncome - totalExpenses;

  const paginatedIncome = filteredIncome.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const paginatedExpenses = filteredExpenses.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const totalPagesIncome = Math.ceil((filteredIncome?.length || 0) / ITEMS_PER_PAGE);
  const totalPagesExpenses = Math.ceil((filteredExpenses?.length || 0) / ITEMS_PER_PAGE);


  const handleAmountFormat = (val) => {
    const rawValue = val.replace(/[^0-9.]/g, '');
    if (!rawValue) return '';
    const parts = rawValue.split('.');
    parts[0] = Number(parts[0]).toLocaleString('en-IN');
    return parts.join('.');
  };

  return (
    <div className="flex flex-col gap-4 md:gap-8 mt-1 md:mt-2">
      {/* Summary Cards acting as Toggle Buttons */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-4 md:gap-6">
        {/* Income Card Toggle */}
        <div 
          onClick={() => {
            setActiveTab('INCOME');
            setFilterType('ALL');
          }}
          className={`rounded-xl p-2.5 sm:p-4 md:p-6 flex flex-col md:flex-row items-start md:items-center justify-between relative overflow-hidden cursor-pointer transition-all duration-300 ease-out transform ${
            activeTab === 'INCOME' 
              ? 'bg-white dark:bg-slate-900 border-2 border-emerald-400 dark:border-emerald-500 shadow-[0_4px_20px_rgb(16,185,129,0.15)] scale-[1.01] md:scale-[1.02]' 
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs hover:border-emerald-300 hover:shadow-md opacity-75 hover:opacity-100 scale-100'
          }`}
        >
          {activeTab === 'INCOME' && <div className="absolute -right-4 -top-4 w-14 h-14 md:w-24 md:h-24 bg-emerald-50 dark:bg-emerald-950/40 rounded-full blur-lg md:blur-2xl opacity-100"></div>}
          <div className="relative z-10 w-full text-left">
            <p className={`text-[9px] sm:text-[10px] md:text-[11px] font-bold uppercase tracking-widest mb-0.5 md:mb-1 ${activeTab === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>Total Income</p>
            <h2 className={`text-[15px] sm:text-xl md:text-3xl font-black tracking-tight m-0 ${activeTab === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>₹{Number(totalIncome).toLocaleString('en-IN')}</h2>
            {soldVehicles && soldVehicles.length > 0 && (
              <span className="text-[9px] sm:text-[10px] font-semibold text-emerald-600/80 dark:text-emerald-400/80 mt-0.5 md:mt-1 block truncate">
                {soldVehicles.length} {soldVehicles.length === 1 ? 'car' : 'cars'} sold • Margin: ₹{soldVehicles.reduce((s, c) => s + c.grossProfit, 0).toLocaleString('en-IN')}
              </span>
            )}
          </div>
          <div className={`hidden md:flex w-12 h-12 rounded-full items-center justify-center relative z-10 transition-colors flex-shrink-0 ${
            activeTab === 'INCOME' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
          }`}>
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>
        
        {/* Expense Card Toggle */}
        <div 
          onClick={() => {
            setActiveTab('EXPENSE');
            setFilterType('ALL');
          }}
          className={`rounded-xl p-2.5 sm:p-4 md:p-6 flex flex-col md:flex-row items-start md:items-center justify-between relative overflow-hidden cursor-pointer transition-all duration-300 ease-out transform ${
            activeTab === 'EXPENSE' 
              ? 'bg-white dark:bg-slate-900 border-2 border-red-400 dark:border-rose-500 shadow-[0_4px_20px_rgb(239,68,68,0.15)] scale-[1.01] md:scale-[1.02]' 
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs hover:border-red-300 hover:shadow-md opacity-75 hover:opacity-100 scale-100'
          }`}
        >
          {activeTab === 'EXPENSE' && <div className="absolute -right-4 -top-4 w-14 h-14 md:w-24 md:h-24 bg-red-50 dark:bg-rose-950/40 rounded-full blur-lg md:blur-2xl opacity-100"></div>}
          <div className="relative z-10 w-full text-left">
            <p className={`text-[9px] sm:text-[10px] md:text-[11px] font-bold uppercase tracking-widest mb-0.5 md:mb-1 ${activeTab === 'EXPENSE' ? 'text-red-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>Total Expenses</p>
            <h2 className={`text-[15px] sm:text-xl md:text-3xl font-black tracking-tight m-0 ${activeTab === 'EXPENSE' ? 'text-red-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>₹{Number(totalExpenses).toLocaleString('en-IN')}</h2>
          </div>
          <div className={`hidden md:flex w-12 h-12 rounded-full items-center justify-center relative z-10 transition-colors flex-shrink-0 ${
            activeTab === 'EXPENSE' ? 'bg-red-100 dark:bg-rose-950/60 text-red-600 dark:text-rose-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
          }`}>
            <Receipt className="w-6 h-6" />
          </div>
        </div>
        {/* Net Profit Card (Desktop Only) */}
        <div 
          className="hidden md:flex rounded-xl p-3 md:p-6 flex-col md:flex-row items-start md:items-center justify-between relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm opacity-90 scale-100 cursor-default"
        >
          <div className="relative z-10 w-full text-center md:text-left">
            <p className="text-[10px] md:text-[11px] font-bold uppercase tracking-widest mb-0.5 md:mb-1 text-slate-500 dark:text-slate-400">Net Profit (Income - Expenses)</p>
            <h2 className={`text-[17px] sm:text-xl md:text-3xl font-black tracking-tight m-0 ${netProfit >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {netProfit < 0 ? '-' : ''}₹{Math.abs(netProfit).toLocaleString('en-IN')}
            </h2>
          </div>
          <div className={`hidden md:flex w-12 h-12 rounded-full items-center justify-center relative z-10 transition-colors flex-shrink-0 ${netProfit >= 0 ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'}`}>
            <Wallet className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Premium Search & Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl md:rounded-[1.5rem] p-1.5 md:p-2 shadow-[0_4px_20px_rgb(0,0,0,0.04)] border border-slate-200/80 dark:border-slate-800 relative z-20">
        <div className="flex flex-row items-center gap-1.5 md:gap-2">
          {/* Search Input (Left side) */}
          <div className="relative group flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 md:pl-4 flex items-center pointer-events-none text-slate-400 group-focus-within:text-indigo-500 transition-colors">
              <Search className="w-4 h-4 md:w-5 md:h-5" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search history..."
              className="w-full pl-9 md:pl-11 pr-8 md:pr-11 py-2 md:py-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 md:border-2 rounded-lg md:rounded-[1.25rem] focus:outline-none focus:border-indigo-500 focus:ring-2 md:focus:ring-4 focus:ring-indigo-500/20 focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs md:text-[15px] font-semibold transition-all"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute inset-y-0 right-0 pr-2.5 md:pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
              >
                <div className="bg-slate-200/60 dark:bg-slate-700 p-1 md:p-1.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors">
                  <X className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                </div>
              </button>
            )}
          </div>
          
          {/* Filter Dropdown (Right side) */}
          <div className="relative shrink-0 w-28 sm:w-36 md:w-48">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full appearance-none bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 md:border-2 rounded-lg md:rounded-[1.25rem] py-2 md:py-3.5 pl-2.5 sm:pl-4 pr-7 sm:pr-10 text-[11px] sm:text-[13px] md:text-[14px] font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-indigo-500 focus:ring-2 md:focus:ring-4 focus:ring-indigo-500/20 focus:bg-white dark:focus:bg-slate-800 transition-all cursor-pointer truncate"
            >
              {(activeTab === 'EXPENSE' ? [
                { id: 'ALL', label: 'All' },
                { id: 'CASH', label: 'Cash' },
                { id: 'BANK', label: 'Bank' },
                { id: 'TRANSFERS', label: 'Transfers' },
                { id: 'CAR_EXPENSE', label: 'Car Expenses' },
                { id: 'OFFICE_EXPENSE', label: 'Office Expenses' },
                { id: 'ADVANCE', label: 'Advances' },
                { id: 'STAFF', label: 'Staff' },
                { id: 'PARTNER', label: 'Partner' }
              ] : [
                { id: 'ALL', label: 'All' },
                { id: 'CASH', label: 'Cash' },
                { id: 'BANK', label: 'Bank' },
                { id: 'TRANSFERS', label: 'Transfers' },
                { id: 'VEHICLE_SALE', label: 'Vehicle Sales' },
                { id: 'CAPITAL_INJECTION', label: 'Capital / Investment' },
                { id: 'GENERAL', label: 'General Income' }
              ]).map(chip => (
                <option key={chip.id} value={chip.id}>{chip.label}</option>
              ))}
            </select>
            <div className="absolute inset-y-0 right-0 flex items-center pr-2 sm:pr-3 pointer-events-none text-slate-400 dark:text-slate-500">
              <ChevronDown className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Content Area - Full Width */}
      <div className="w-full">
        {activeTab === 'INCOME' && (
          <div className="flex flex-col gap-4">
            {/* Car Sales Profit Margin Breakdown Banner (Click to toggle) */}
            {soldVehicles && soldVehicles.length > 0 && (
              <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-indigo-50 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-indigo-950/40 border border-emerald-200/80 dark:border-emerald-800/60 rounded-2xl shadow-sm overflow-hidden transition-all duration-300">
                <button
                  type="button"
                  onClick={() => setShowCarMarginBreakdown(prev => !prev)}
                  className="w-full p-3.5 md:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-emerald-100/40 dark:hover:bg-emerald-900/30 transition-colors cursor-pointer outline-none group"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-sm group-hover:scale-105 transition-transform">
                      <Car size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm md:text-base font-bold text-slate-900 dark:text-slate-100 m-0">
                          Car Sales Trading Margin ({soldVehicles.length} {soldVehicles.length === 1 ? 'Car' : 'Cars'} Sold)
                        </h3>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60">
                          {showCarMarginBreakdown ? 'Hide details' : 'Click to show'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0 mt-0.5">
                        Primary source of monthly Total Income (Sale Price minus Purchase Cost)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-left sm:text-right">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Total Trading Margin</div>
                      <div className="text-xl md:text-2xl font-black text-emerald-700 dark:text-emerald-300 leading-tight">
                        ₹{soldVehicles.reduce((s, c) => s + c.grossProfit, 0).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className={`w-8 h-8 rounded-full bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 flex items-center justify-center text-emerald-700 dark:text-emerald-300 transition-transform duration-300 ${showCarMarginBreakdown ? 'rotate-180' : ''}`}>
                      <ChevronDown size={16} />
                    </div>
                  </div>
                </button>

                {showCarMarginBreakdown && (
                  <div className="p-4 md:p-5 pt-0 border-t border-emerald-200/60 dark:border-emerald-800/60 animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                      {soldVehicles.map(car => (
                        <div key={car.id} className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-sm border border-emerald-100 dark:border-emerald-900/50 rounded-xl p-3 flex items-center justify-between shadow-xs hover:border-emerald-300 dark:hover:border-emerald-700 transition-all">
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {car.make} {car.model}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {car.registration || 'Unregistered'} • Sold on {new Date(car.saleDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                              Sold: ₹{car.salePrice.toLocaleString('en-IN')} − Bought: ₹{car.purchasePrice.toLocaleString('en-IN')}
                            </div>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">Margin</span>
                            <span className="text-sm md:text-base font-black text-emerald-600 dark:text-emerald-400">+₹{car.grossProfit.toLocaleString('en-IN')}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-emerald-200/50 dark:border-emerald-800/50 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0">ℹ️ Accounting Note:</span>
                      <span>
                        The transaction rows below record daily cash & bank movements (customer down-payments, loan agent receipts, and booking tokens). In standard business accounting, counting cash installments on top of the car trading profit would double-count your revenue. Total Income strictly reflects your true trading margins.
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
            {/* Mobile Card Layout */}
            <div className="flex flex-col gap-2.5 md:hidden">
              {(() => {
                if (!filteredIncome || filteredIncome.length === 0) return null;
                const grouped = paginatedIncome.reduce((acc, inc) => {
                  const dateStr = formatDate(inc.date);
                  if (!acc[dateStr]) acc[dateStr] = [];
                  acc[dateStr].push(inc);
                  return acc;
                }, {});
                return Object.entries(grouped).map(([dateStr, items]) => (
                  <div key={dateStr} className="mb-2">
                    <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-1.5 ml-1">{dateStr}</h3>
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200/80 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {items.map(inc => {
                        const timeStr = formatTime(inc.createdAt || inc.date);
                        return (
                          <div 
                            key={inc.id} 
                            onClick={() => setSelectedTx(inc)}
                            className="p-3 active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors flex items-center justify-between gap-3 cursor-pointer select-none"
                          >
                            <div className="flex items-center gap-2.5 flex-1 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/60 flex items-center justify-center shrink-0">
                                {inc.isTransfer ? <Wallet size={15} /> : <ArrowDownRight size={15} />}
                              </div>
                              <div className="flex flex-col flex-1 min-w-0">
                                <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate block">
                                  {inc.description || 'Incoming Funds'}
                                </span>
                                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 font-semibold truncate mt-0.5">
                                  <span className="truncate max-w-[120px]">
                                    <PaymentSource source={inc.paymentSource} accounts={accounts} inline={true} />
                                  </span>
                                  {inc.transferDetails && (
                                    <>
                                      <span>•</span>
                                      <span className="text-blue-600 dark:text-blue-400 font-bold uppercase truncate">{inc.transferDetails}</span>
                                    </>
                                  )}
                                  {timeStr && (
                                    <>
                                      <span>•</span>
                                      <span className="text-slate-400 dark:text-slate-500 flex items-center gap-0.5 shrink-0">
                                        <Clock size={8} /> {timeStr}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openWhatsAppQuery(inc, accounts);
                                }}
                                className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 active:scale-90 transition-all cursor-pointer"
                                title="Share on WhatsApp"
                              >
                                <MessageSquare size={15} />
                              </button>
                              <div className="text-right shrink-0">
                                <span className={`text-[13px] sm:text-[14px] font-black tracking-tight ${inc.isTransfer ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                  +₹{Number(inc.amount).toLocaleString('en-IN')}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block w-full overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Date & Time</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Description</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Source</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Amount</th>
                    <th className="py-4 px-5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredIncome?.map(inc => {
                    const timeStr = formatTime(inc.createdAt || inc.date);
                    return (
                    <tr key={inc.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors group">
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="text-[12px] font-bold text-slate-700 dark:text-slate-300">
                          {formatDate(inc.date)}
                        </div>
                        {timeStr && (
                          <div className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 flex items-center gap-1 mt-0.5">
                            <Clock size={11} className="text-slate-400 dark:text-slate-500 shrink-0" />
                            <span>{timeStr}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-lg border flex-shrink-0 ${inc.isTransfer ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-500 dark:text-blue-400 border-blue-100 dark:border-blue-900/50' : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-500 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50'}`}>
                            {inc.isTransfer ? <Wallet size={16} /> : <ArrowDownRight size={16} />}
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[14px] font-bold text-slate-900 dark:text-slate-100">{inc.description || 'Incoming Funds'}</span>
                            {inc.transferDetails && (
                              <span className="text-blue-600 dark:text-blue-400 text-[10px] font-bold uppercase tracking-wider">{inc.transferDetails}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-2">
                          {inc.paymentSource ? (
                            <PaymentSource source={inc.paymentSource} accounts={accounts} />
                          ) : <span className="text-slate-300 dark:text-slate-600 font-bold">-</span>}
                          {calculateCashBasisIncome(inc, accounts) > 0 && <CheckCircle2 size={14} className="text-emerald-500 shrink-0" title={`Counted: ₹${calculateCashBasisIncome(inc, accounts).toLocaleString('en-IN')} in Total Income`} />}
                        </div>
                      </td>
                      <td className="py-4 px-5 text-right font-black text-lg whitespace-nowrap">
                        <span className={inc.isTransfer ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          +₹{Number(inc.amount).toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openWhatsAppQuery(inc, accounts);
                            }}
                            className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg transition-colors cursor-pointer"
                            title="Share on WhatsApp"
                          >
                            <MessageSquare size={16} />
                          </button>
                          <TransactionActions expense={inc} updateExpenseAction={updateExpense} deleteExpenseAction={deleteExpense} isRawTx={inc.isRawTx} hideDelete={false} accounts={accounts} vehicles={vehicles} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>

            
  <div className="flex justify-between items-center bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 mt-4 shadow-sm">
    <button 
      onClick={() => setPage(p => Math.max(1, p - 1))}
      disabled={page === 1}
      className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
    >
      Previous
    </button>
    <span className="text-sm font-bold text-slate-500 dark:text-slate-400">
      Page {page} of {totalPagesIncome}
    </span>
    <button 
      onClick={() => setPage(p => Math.min(totalPagesIncome, p + 1))}
      disabled={page === totalPagesIncome || totalPagesIncome === 0}
      className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
    >
      Next
    </button>
  </div>

            {(!filteredIncome || filteredIncome.length === 0) && (
              <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4 text-slate-400 dark:text-slate-500">
                  <Search size={24} />
                </div>
                <p className="text-slate-600 dark:text-slate-300 text-lg font-bold m-0 mb-1">No income records found</p>
                <p className="text-slate-500 dark:text-slate-400 text-sm font-medium m-0">Try adjusting your search or filters.</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'EXPENSE' && (
          <div className="flex flex-col gap-3">
            {/* Mobile Card Layout */}
            <div className="flex flex-col gap-2.5 md:hidden">
              {(() => {
                if (!filteredExpenses || filteredExpenses.length === 0) return null;
                const grouped = paginatedExpenses.reduce((acc, exp) => {
                  const dateStr = formatDate(exp.date);
                  if (!acc[dateStr]) acc[dateStr] = [];
                  acc[dateStr].push(exp);
                  return acc;
                }, {});
                return Object.entries(grouped).map(([dateStr, items]) => (
                  <div key={dateStr} className="mb-2">
                    <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-1.5 ml-1">{dateStr}</h3>
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200/80 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {items.map(exp => {
                        const timeStr = formatTime(exp.createdAt || exp.date);
                        return (
                          <div 
                            key={exp.id} 
                            onClick={() => setSelectedTx(exp)}
                            className={`p-3 active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors flex items-center justify-between gap-3 cursor-pointer select-none ${exp.status === 'REJECTED' ? 'bg-red-50/30 dark:bg-red-950/20' : ''}`}
                          >
                            <div className="flex items-center gap-2.5 flex-1 min-w-0">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                exp.expenseType === 'ADVANCE' 
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/60' 
                                  : exp.expenseType === 'OFFICE_EXPENSE' 
                                    ? 'bg-red-50 dark:bg-rose-950/60 text-red-600 dark:text-rose-400 border border-red-100 dark:border-rose-900/60' 
                                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/60'
                              }`}>
                                {exp.expenseType === 'ADVANCE' ? <Wallet size={14} /> : exp.expenseType === 'OFFICE_EXPENSE' ? <Building2 size={14} /> : <Car size={14} />}
                              </div>
                              <div className="flex flex-col flex-1 min-w-0">
                                <span className={`text-[13px] font-bold truncate block ${exp.status === 'REJECTED' ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100'}`}>
                                  {exp.description}
                                </span>
                                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 font-semibold truncate mt-0.5">
                                  {exp.vehicle ? (
                                    <span className="truncate max-w-[130px] text-slate-600 dark:text-slate-300 font-bold">
                                      {exp.vehicle.make} {exp.vehicle.model}
                                    </span>
                                  ) : (
                                    <span className="truncate max-w-[130px]">
                                      <PaymentSource source={exp.paymentSource} accounts={accounts} inline={true} />
                                    </span>
                                  )}
                                  {exp.transferDetails && (
                                    <>
                                      <span>•</span>
                                      <span className="text-blue-600 dark:text-blue-400 font-bold uppercase truncate">{exp.transferDetails}</span>
                                    </>
                                  )}
                                  {timeStr && (
                                    <>
                                      <span>•</span>
                                      <span className="text-slate-400 dark:text-slate-500 flex items-center gap-0.5 shrink-0">
                                        <Clock size={8} /> {timeStr}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openWhatsAppQuery(exp, accounts);
                                }}
                                className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 active:scale-90 transition-all cursor-pointer"
                                title="Share on WhatsApp"
                              >
                                <MessageSquare size={15} />
                              </button>
                              <div className="text-right shrink-0">
                                <span className={`text-[13px] sm:text-[14px] font-black tracking-tight ${exp.status === 'REJECTED' ? 'text-slate-400 dark:text-slate-500 line-through' : (exp.expenseType === 'OFFICE_EXPENSE' ? 'text-red-600 dark:text-rose-400' : 'text-indigo-600 dark:text-indigo-400')}`}>
                                  -₹{Number(exp.amount).toLocaleString('en-IN')}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block w-full overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Date & Time</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Description</th>
                    {/* Paid To column removed */}
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Source</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Amount</th>
                    <th className="py-4 px-5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredExpenses?.map(exp => {
                    const timeStr = formatTime(exp.createdAt || exp.date);
                    return (
                    <tr key={exp.id} className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors group ${exp.status === 'REJECTED' ? 'bg-red-50/30 dark:bg-red-950/20' : ''}`}>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="text-[12px] font-bold text-slate-700 dark:text-slate-300">
                          {formatDate(exp.date)}
                        </div>
                        {timeStr && (
                          <div className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 flex items-center gap-1 mt-0.5">
                            <Clock size={11} className="text-slate-400 dark:text-slate-500 shrink-0" />
                            <span>{timeStr}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-lg border flex-shrink-0 ${exp.expenseType === 'ADVANCE' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-500 dark:text-blue-400 border-blue-100 dark:border-blue-900/50' : exp.expenseType === 'OFFICE_EXPENSE' ? 'bg-red-50 dark:bg-rose-950/50 text-red-500 dark:text-rose-400 border-red-100 dark:border-rose-900/50' : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-500 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/50'}`}>
                            {exp.expenseType === 'ADVANCE' ? <Wallet size={16} /> : exp.expenseType === 'OFFICE_EXPENSE' ? <Building2 size={16} /> : <Car size={16} />}
                          </div>
                          <div className="flex flex-col">
                            <span className={`text-[14px] font-bold ${exp.status === 'REJECTED' ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'}`}>{exp.description}</span>
                            {exp.transferDetails && (
                              <span className="text-blue-600 dark:text-blue-400 text-[10px] font-bold uppercase tracking-wider">{exp.transferDetails}</span>
                            )}
                            {exp.vehicle && (
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">Linked to: <span className="font-bold text-slate-700 dark:text-slate-300">{exp.vehicle.make} {exp.vehicle.model} ({exp.vehicle.registration})</span></span>
                            )}
                          </div>
                        </div>
                      </td>
                      {/* Paid To column removed */}
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-2">
                          <PaymentSource source={exp.paymentSource} accounts={accounts} />
                          {calculateCashBasisExpense(exp, accounts) > 0 && <CheckCircle2 size={14} className="text-emerald-500 shrink-0" title={`Counted: ₹${calculateCashBasisExpense(exp, accounts).toLocaleString('en-IN')} in Total Expenses`} />}
                        </div>
                      </td>
                      <td className="py-4 px-5 text-right font-black text-lg whitespace-nowrap">
                        <span className={exp.status === 'REJECTED' ? 'text-slate-400 dark:text-slate-500 line-through' : (exp.expenseType === 'OFFICE_EXPENSE' ? 'text-red-600 dark:text-rose-400' : 'text-indigo-600 dark:text-indigo-400')}>
                          -₹{Number(exp.amount).toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openWhatsAppQuery(exp, accounts);
                            }}
                            className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg transition-colors cursor-pointer"
                            title="Share on WhatsApp"
                          >
                            <MessageSquare size={16} />
                          </button>
                          <TransactionActions expense={exp} updateExpenseAction={updateExpense} deleteExpenseAction={deleteExpense} isRawTx={exp.isRawTx} hideDelete={false} accounts={accounts} vehicles={vehicles} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>

            
  <div className="flex justify-between items-center bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 mt-4 shadow-sm">
    <button 
      onClick={() => setPage(p => Math.max(1, p - 1))}
      disabled={page === 1}
      className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
    >
      Previous
    </button>
    <span className="text-sm font-bold text-slate-500 dark:text-slate-400">
      Page {page} of {totalPagesExpenses}
    </span>
    <button 
      onClick={() => setPage(p => Math.min(totalPagesExpenses, p + 1))}
      disabled={page === totalPagesExpenses || totalPagesExpenses === 0}
      className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
    >
      Next
    </button>
  </div>

            {(!filteredExpenses || filteredExpenses.length === 0) && (
              <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4 text-slate-400 dark:text-slate-500">
                  <Search size={24} />
                </div>
                <p className="text-slate-600 dark:text-slate-300 text-lg font-bold m-0 mb-1">No expense records found</p>
                <p className="text-slate-500 dark:text-slate-400 text-sm font-medium m-0">Try adjusting your search or filters.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Transaction Detail Modal for Native Flutter-like Inspection */}
      <TransactionDetailModal
        transaction={selectedTx}
        isOpen={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        onEdit={(tx) => {
          setSelectedTx(null);
          setEditingTx(tx);
        }}
        onDelete={(tx) => {
          setSelectedTx(null);
          setDeletingTx(tx);
        }}
        accounts={accounts}
      />

      {/* Trigger Edit Action from Modal */}
      {editingTx && (
        <TransactionActions
          expense={editingTx}
          updateExpenseAction={updateExpense}
          deleteExpenseAction={deleteExpense}
          isRawTx={editingTx.isRawTx}
          hideDelete={false}
          accounts={accounts}
          vehicles={vehicles}
          initialEdit={true}
          onCloseEdit={() => setEditingTx(null)}
        />
      )}

      {/* Trigger Delete Action from Modal */}
      {deletingTx && (
        <TransactionActions
          expense={deletingTx}
          updateExpenseAction={updateExpense}
          deleteExpenseAction={deleteExpense}
          isRawTx={deletingTx.isRawTx}
          hideDelete={false}
          accounts={accounts}
          vehicles={vehicles}
          initialDelete={true}
          onCloseDelete={() => setDeletingTx(null)}
        />
      )}
    </div>
  );
}
