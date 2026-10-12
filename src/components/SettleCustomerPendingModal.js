'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, HandCoins, CheckCircle2, AlertCircle, Building2, Landmark, Wallet, Calendar, FileText } from 'lucide-react';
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
  const customerName = car?.customerName || car?.receivableAccount?.name || 'Customer';
  const customerMobile = car?.customerMobile || car?.receivableAccount?.phone || '';
  const vehicleTitle = car ? `${car.make} ${car.model} (${car.registration || 'UNREG'})` : '';

  const cashAccounts = accounts.filter(a => a.type === 'CASH');
  const bankAccounts = accounts.filter(a => a.type === 'BANK');

  useEffect(() => {
    if (isOpen && car) {
      setAmount(pendingAmount.toString());
      setDate(new Date().toISOString().split('T')[0]);
      setDescription(`Received Pending Payment for ${vehicleTitle} from ${customerName}`);
      setError(null);
      setSuccessMsg(null);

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
    } else {
      const defaultBank = bankAccounts.find(a => a.name.includes('KOTAK')) || bankAccounts[0];
      setPaymentAccountId(defaultBank ? defaultBank.id : '');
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

    if (numAmount > pendingAmount) {
      setError(`Amount cannot exceed the pending balance of ₹${pendingAmount.toLocaleString('en-IN')}`);
      return;
    }

    if (!paymentAccountId) {
      setError('Please select a destination account.');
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
        setSuccessMsg(`Payment of ₹${numAmount.toLocaleString('en-IN')} received successfully!`);
        if (onSuccess) {
          onSuccess({
            vehicleId: car.id,
            amount: numAmount,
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
      className="fixed inset-0 z-[100000] flex items-center justify-center p-3 sm:p-4 bg-slate-950/40 backdrop-blur-[2px] animate-in fade-in duration-200"
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-[#101726] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[92vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/20">
              <HandCoins size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white m-0 tracking-tight">
                Settle Customer Payment
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 font-medium">
                Receive pending amount from buyer into Cash or Bank
              </p>
            </div>
          </div>
          <button 
            type="button" 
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
                Vehicle & Customer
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
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4">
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
                Amount Received (₹) <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => setAmount(pendingAmount.toString())}
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Pay Full (₹{pendingAmount.toLocaleString('en-IN')})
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
              Payment Mode <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleModeChange('BANK')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all ${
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
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all ${
                  mode === 'CASH'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Wallet size={15} />
                <span>Cash Drawer</span>
              </button>
            </div>
          </div>

          {/* Destination Account Dropdown */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Deposit Into Account <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={paymentAccountId}
              onChange={(e) => setPaymentAccountId(e.target.value)}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-xs sm:text-sm font-semibold focus:ring-2 focus:ring-amber-500 outline-none transition-all"
            >
              <option value="">Select destination account...</option>
              {mode === 'BANK' ? (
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
              className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !amount || !paymentAccountId}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 active:scale-95 disabled:opacity-50 text-slate-950 font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <HandCoins size={16} />
              <span>{isSubmitting ? 'Processing...' : `Settle & Receive ₹${(parseFloat(amount) || 0).toLocaleString('en-IN')}`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
