'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, HandCoins, CheckCircle2, AlertCircle, Building2, Landmark, Wallet, Calendar, FileText, BriefcaseBusiness } from 'lucide-react';
import { payPendingBalance } from '@/actions/profit';
import { useRouter } from 'next/navigation';

export default function SettleCustomerPendingModal({ 
  isOpen, 
  onClose, 
  car, 
  accounts = [],
  onSuccess 
}) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('BANK');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [date, setDate] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const pendingAmount = car ? Number(car.salePendingBalance || 0) : 0;
  const isLoanAgentCar = car?.receivableAccount && ['DSA_AGENT', 'FINANCIER'].includes(car.receivableAccount.type);
  const customerName = car?.customerName || car?.receivableAccount?.name?.replace(/\s*\(Customer\)/i, '') || 'Customer';
  const customerMobile = car?.customerMobile || car?.receivableAccount?.phone || '';
  const vehicleTitle = car ? `${car.make} ${car.model} (${car.registration || 'UNREG'})` : '';

  const cashAccounts = accounts.filter(a => a.type === 'CASH');
  const bankAccounts = accounts.filter(a => a.type === 'BANK');
  const agentAccounts = accounts.filter(a => a.type === 'DSA_AGENT' || a.type === 'FINANCIER');

  useEffect(() => {
    if (isOpen && car) {
      setAmount(pendingAmount.toString());
      setDate(new Date().toISOString().split('T')[0]);
      setError(null);
      setSuccessMsg(null);

      if (isLoanAgentCar) {
        setDescription(`Received Loan Disbursement for ${vehicleTitle} from ${customerName}`);
      } else {
        setDescription(`Received Pending Payment for ${vehicleTitle} from ${customerName}`);
      }

      // Default to Kotak Bank or first Bank account, fallback to Cash
      const defaultBank = bankAccounts.find(a => a.name.includes('KOTAK')) || bankAccounts[0];
      if (defaultBank) {
        setMode('BANK');
        setPaymentAccountId(defaultBank.id);
      } else if (cashAccounts[0]) {
        setMode('CASH');
        setPaymentAccountId(cashAccounts[0].id);
      }
    }
  }, [isOpen, car]);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !car || !mounted) return null;

  const handleModeChange = (newMode) => {
    setMode(newMode);
    if (newMode === 'CASH') {
      const defaultCash = cashAccounts[0];
      setPaymentAccountId(defaultCash ? defaultCash.id : '');
      setDescription(isLoanAgentCar 
        ? `Received Loan Disbursement for ${vehicleTitle} from ${customerName}`
        : `Received Pending Payment for ${vehicleTitle} from ${customerName}`
      );
    } else if (newMode === 'BANK') {
      const defaultBank = bankAccounts.find(a => a.name.includes('KOTAK')) || bankAccounts[0];
      setPaymentAccountId(defaultBank ? defaultBank.id : '');
      setDescription(isLoanAgentCar 
        ? `Received Loan Disbursement for ${vehicleTitle} from ${customerName}`
        : `Received Pending Payment for ${vehicleTitle} from ${customerName}`
      );
    } else if (newMode === 'AGENT') {
      const defaultAgent = agentAccounts[0];
      setPaymentAccountId(defaultAgent ? defaultAgent.id : '');
      setDescription(`Transferred to Loan Agent (${defaultAgent ? defaultAgent.name : 'Agent'}) for ${vehicleTitle} [Customer: ${customerName}]`);
    }
  };

  const handleAgentChange = (agentId) => {
    setPaymentAccountId(agentId);
    const agent = agentAccounts.find(a => a.id === agentId);
    if (agent) {
      setDescription(`Transferred to Loan Agent (${agent.name}) for ${vehicleTitle} [Customer: ${customerName}]`);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const numAmount = parseFloat(amount.toString().replace(/,/g, ''));
    if (isNaN(numAmount) || numAmount <= 0) {
      setError('Please enter a valid amount.');
      return;
    }

    if (numAmount > pendingAmount + 1.0) {
      setError(`Amount cannot exceed the pending balance of ₹${pendingAmount.toLocaleString('en-IN')}`);
      return;
    }

    if (!paymentAccountId) {
      setError(mode === 'AGENT' ? 'Please select a Loan Agent / Financier.' : 'Please select a destination account.');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('vehicleId', car.id);
      formData.append('amount', numAmount.toString());
      formData.append('mode', mode);
      formData.append('paymentAccountId', paymentAccountId);
      formData.append('paymentType', 'RECEIVABLE');
      if (date) formData.append('date', date);
      if (description) formData.append('description', description);

      const res = await payPendingBalance(formData);
      if (res.success) {
        setSuccessMsg(
          mode === 'AGENT'
            ? `₹${numAmount.toLocaleString('en-IN')} transferred to Loan Agent successfully!`
            : `Payment of ₹${numAmount.toLocaleString('en-IN')} received successfully!`
        );
        if (onSuccess) {
          onSuccess({
            vehicleId: car.id,
            amount: numAmount,
            mode,
            newPending: Math.max(0, pendingAmount - numAmount)
          });
        }
        router.refresh();
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        setError(res.error || 'Failed to record payment.');
      }
    } catch (err) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div 
      onClick={onClose}
      className="fixed inset-0 z-[100002] flex items-center justify-center p-3 sm:p-4 bg-slate-950/40 backdrop-blur-[2px] animate-in fade-in duration-200"
    >
      <div 
        role="dialog"
        aria-modal="true"
        aria-label={isLoanAgentCar ? 'Settle Loan Agent Payment' : 'Settle Customer Payment'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-[#101726] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[92dvh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
              isLoanAgentCar 
                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                : (mode === 'AGENT' ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20')
            }`}>
              {isLoanAgentCar || mode === 'AGENT' ? <BriefcaseBusiness size={20} /> : <HandCoins size={20} />}
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white m-0 tracking-tight">
                {isLoanAgentCar ? 'Settle Loan Agent Payment' : 'Settle Customer Payment'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 font-medium">
                {isLoanAgentCar 
                  ? `Receive pending loan payout for ${vehicleTitle} into Bank or Cash`
                  : 'Receive payment into Cash/Bank or transfer bill to a Loan Agent'}
              </p>
            </div>
          </div>
          <button 
            type="button" 
            aria-label="Close settlement modal"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Vehicle & Customer Summary Card */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-amber-500/5 via-indigo-500/5 to-transparent border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-0.5">
                {isLoanAgentCar ? 'Vehicle & Loan Agent' : 'Vehicle & Customer'}
              </div>
              <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <span>{vehicleTitle}</span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-1 flex items-center gap-2">
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">{customerName}</span>
                {customerMobile && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <span className="text-slate-500 dark:text-slate-400">📞 {customerMobile}</span>
                  </>
                )}
              </div>
            </div>

            <div className="sm:text-right bg-amber-50 dark:bg-amber-950/40 p-2.5 sm:p-3 rounded-xl border border-amber-200 dark:border-amber-800/60">
              <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                Current Pending
              </div>
              <div className="text-lg sm:text-xl font-black text-amber-600 dark:text-amber-400">
                ₹{pendingAmount.toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden min-w-0 w-full max-w-full space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Amount Input */}
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {mode === 'AGENT' ? 'Amount to Transfer to Loan Agent (₹)' : 'Amount Received (₹)'} <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => setAmount(pendingAmount.toString())}
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Full Pending (₹{pendingAmount.toLocaleString('en-IN')})
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₹</span>
              <input 
                type="number"
                min="1"
                max={pendingAmount}
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full pl-8 pr-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-bold text-base focus:ring-2 focus:ring-amber-500 outline-none transition-all"
              />
            </div>
          </div>

          {/* Payment Mode Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Settlement Method <span className="text-red-500">*</span>
            </label>
            <div className={`grid ${isLoanAgentCar ? 'grid-cols-2' : 'grid-cols-3'} gap-2 sm:gap-2.5`}>
              <button
                type="button"
                onClick={() => handleModeChange('BANK')}
                className={`py-2 px-2.5 sm:py-2.5 rounded-xl text-xs font-bold border flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
                  mode === 'BANK'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Landmark size={15} />
                <span>Bank Account</span>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('CASH')}
                className={`py-2 px-2.5 sm:py-2.5 rounded-xl text-xs font-bold border flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
                  mode === 'CASH'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Wallet size={15} />
                <span>Cash Drawer</span>
              </button>

              {!isLoanAgentCar && (
                <button
                  type="button"
                  onClick={() => handleModeChange('AGENT')}
                  className={`py-2 px-2.5 sm:py-2.5 rounded-xl text-xs font-bold border flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
                    mode === 'AGENT'
                      ? 'bg-purple-600 text-white border-purple-600 shadow-md shadow-purple-600/20'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <BriefcaseBusiness size={15} />
                  <span>Loan Agent</span>
                </button>
              )}
            </div>
          </div>

          {/* Transfer to Loan Agent Information Banner */}
          {mode === 'AGENT' && (
            <div className="p-3 sm:p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60 text-purple-900 dark:text-purple-300 text-xs">
              <div className="font-bold flex items-center gap-1.5 mb-1 text-purple-700 dark:text-purple-300">
                <BriefcaseBusiness size={14} className="shrink-0" />
                <span>Settle via Loan Agent (Loan Money Received)</span>
              </div>
              <p className="text-[11px] text-purple-700/90 dark:text-purple-300/80 m-0 leading-relaxed">
                Customer <strong>{customerName}</strong> will be marked <strong>Fully Settled (₹0)</strong>. The loan payout of <strong>₹{(parseFloat(amount) || 0).toLocaleString('en-IN')}</strong> will be credited (+) to the selected Loan Agent&apos;s ledger, reducing their balance.
              </p>
            </div>
          )}

          {/* Destination / Agent Account Dropdown */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {mode === 'AGENT' ? 'Select Loan Agent / Financier' : 'Deposit Into Account'} <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={paymentAccountId}
              onChange={(e) => mode === 'AGENT' ? handleAgentChange(e.target.value) : setPaymentAccountId(e.target.value)}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-xs sm:text-sm font-semibold focus:ring-2 focus:ring-amber-500 outline-none transition-all"
            >
              <option value="">{mode === 'AGENT' ? 'Select Loan Agent / Financier...' : 'Select destination account...'}</option>
              {mode === 'AGENT' ? (
                agentAccounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    🏢 {acc.name} ({acc.type === 'FINANCIER' ? 'Financier' : 'DSA Agent'}{acc.phone ? ` • 📞 ${acc.phone}` : ''})
                  </option>
                ))
              ) : mode === 'BANK' ? (
                bankAccounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    🏦 {acc.name} (Balance: ₹{Number(acc.currentBalance ?? acc.openingBalance ?? 0).toLocaleString('en-IN')})
                  </option>
                ))
              ) : (
                cashAccounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    💵 {acc.name} (Balance: ₹{Number(acc.currentBalance ?? acc.openingBalance ?? 0).toLocaleString('en-IN')})
                  </option>
                ))
              )}
            </select>
            {mode === 'AGENT' && agentAccounts.length === 0 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1">
                ⚠️ No Loan Agent accounts found. Add a Loan Agent under Master Capital Dashboard.
              </p>
            )}
          </div>

          {/* Payment Date & Reference Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Calendar size={13} className="text-slate-400" />
                <span>Payment Date</span>
              </label>
              <input 
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-xs sm:text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <FileText size={13} className="text-slate-400" />
                <span>Description / Notes</span>
              </label>
              <input 
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Reference / note..."
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !amount || !paymentAccountId}
              className={`px-5 py-2.5 active:scale-95 disabled:opacity-50 font-bold text-xs sm:text-sm rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer ${
                mode === 'AGENT'
                  ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-600/20'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20'
              }`}
            >
              {mode === 'AGENT' ? <BriefcaseBusiness size={16} /> : <HandCoins size={16} />}
              <span>
                {isSubmitting 
                  ? 'Processing...' 
                  : mode === 'AGENT' 
                    ? `Settle ₹${(parseFloat(amount) || 0).toLocaleString('en-IN')} via Loan Agent`
                    : `Settle & Receive ₹${(parseFloat(amount) || 0).toLocaleString('en-IN')}`
                }
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
