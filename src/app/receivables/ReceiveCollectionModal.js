'use client';

import { useState } from 'react';
import { 
  X, 
  IndianRupee, 
  Calendar, 
  CheckCircle2, 
  Wallet, 
  Building2, 
  Car, 
  User, 
  Phone, 
  ArrowDownRight,
  HandCoins
} from 'lucide-react';
import { receiveAgentCarPayment } from '@/actions/upad';
import toast from 'react-hot-toast';
import { useRouter } from 'next/navigation';

export default function ReceiveCollectionModal({ 
  vehicle, 
  accounts = [], 
  isOpen, 
  onClose,
  onSuccess
}) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [amount, setAmount] = useState('');
  const [depositMode, setDepositMode] = useState('BANK'); // 'CASH' | 'BANK'
  const [selectedBankId, setSelectedBankId] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().split('T')[0];
  });

  if (!isOpen || !vehicle) return null;

  const cashAccounts = accounts.filter(a => a.type === 'CASH');
  const bankAccounts = accounts.filter(a => a.type === 'BANK');
  const primaryCash = cashAccounts[0];
  const primaryBank = bankAccounts[0];

  const pendingAmount = Number(vehicle.salePendingBalance || 0);

  const handleAmountChange = (e) => {
    const val = e.target.value.replace(/[^0-9.]/g, '');
    setAmount(val);
  };

  const handleQuickFill = (val) => {
    setAmount(String(val));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const numAmount = parseFloat(amount.replace(/,/g, ''));
    if (!numAmount || numAmount <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    const destinationId = depositMode === 'CASH' ? primaryCash?.id : (selectedBankId || primaryBank?.id);
    if (!destinationId) {
      toast.error('Please select destination Cash Drawer or Bank Account');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('vehicleId', vehicle.id);
      formData.append('amount', String(numAmount));
      formData.append('date', date);
      formData.append('ledgerAccountId', destinationId);
      formData.append('isDirectCustomer', 'true');
      formData.append('customerName', vehicle.customerName || 'Direct Customer');
      if (vehicle.customerMobile) {
        formData.append('customerMobile', vehicle.customerMobile);
      }
      formData.append('description', description.trim() || `Customer Car Pending Settlement (${vehicle.make} ${vehicle.model})`);

      const res = await receiveAgentCarPayment(formData);
      if (res?.success) {
        toast.success(`Successfully received ₹${numAmount.toLocaleString('en-IN')}!`);
        onClose();
        if (onSuccess) onSuccess();
        router.refresh();
      } else {
        toast.error(res?.error || 'Failed to receive payment');
      }
    } catch (err) {
      console.error(err);
      toast.error('An unexpected error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="w-full max-w-lg bg-white rounded-t-[28px] sm:rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[92vh] animate-in slide-in-from-bottom duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Indicator */}
        <div className="pt-3 pb-1 flex justify-center sm:hidden">
          <div className="w-12 h-1.5 rounded-full bg-slate-200" />
        </div>

        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-indigo-500/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
              <HandCoins size={18} />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 block leading-tight">
                Market Collection / ઉઘરાણી જમા
              </span>
              <h3 className="text-sm sm:text-base font-black text-slate-900 m-0 leading-tight">
                Receive Car Payment
              </h3>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Vehicle Highlights Banner */}
        <div className="p-4 bg-slate-50 border-b border-slate-200/70 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                <Car size={14} className="text-indigo-600 shrink-0" />
                <span>{vehicle.make} {vehicle.model}</span>
                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 uppercase">
                  {vehicle.registration || 'UNREGISTERED'}
                </span>
              </div>
              {vehicle.customerName && (
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 mt-1">
                  <User size={12} className="text-slate-400" />
                  <span>{vehicle.customerName}</span>
                  {vehicle.customerMobile && (
                    <span className="text-slate-400">• {vehicle.customerMobile}</span>
                  )}
                </div>
              )}
            </div>

            <div className="text-right shrink-0">
              <span className="text-[9px] font-black uppercase tracking-wider text-amber-600 block">
                Pending Balance (બાકી)
              </span>
              <span className="text-lg font-black text-amber-700 tracking-tight">
                ₹{pendingAmount.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 pt-1 border-t border-slate-200/60">
            <span>Sale Price: ₹{Number(vehicle.salePrice || 0).toLocaleString('en-IN')}</span>
            <span className="text-emerald-700 font-bold">
              Received So Far: ₹{Number(vehicle.receivedAmount || 0).toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Amount Field with Quick Presets */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                Receiving Amount (જમા રકમ) *
              </label>
              <button
                type="button"
                onClick={() => handleQuickFill(pendingAmount)}
                className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/60 px-2 py-0.5 rounded-md transition-colors"
              >
                Fill Full Balance (₹{pendingAmount.toLocaleString('en-IN')})
              </button>
            </div>
            <div className="relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-black">
                ₹
              </div>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="e.g. 50000"
                value={amount}
                onChange={handleAmountChange}
                className="w-full pl-8 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-slate-900 font-black text-lg outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
              />
            </div>

            {/* Quick Amount Pills */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[25000, 50000, 100000, 200000].filter(v => v < pendingAmount).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleQuickFill(preset)}
                  className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                >
                  +₹{preset.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </div>

          {/* Deposit Mode Toggle: Cash vs Bank */}
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1.5">
              Deposit Into (જમા ખાતું) *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDepositMode('CASH')}
                className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                  depositMode === 'CASH'
                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  depositMode === 'CASH' ? 'bg-emerald-500 text-white shadow-xs' : 'bg-slate-100 text-slate-500'
                }`}>
                  <Wallet size={16} />
                </div>
                <div>
                  <span className="text-xs font-black block">Cash Drawer</span>
                  <span className="text-[9px] font-semibold text-slate-500">
                    {primaryCash ? `Balance: ₹${primaryCash.currentBalance.toLocaleString('en-IN')}` : 'રોકડા'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDepositMode('BANK')}
                className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                  depositMode === 'BANK'
                    ? 'border-indigo-500 bg-indigo-50/70 text-indigo-900 ring-2 ring-indigo-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  depositMode === 'BANK' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-slate-100 text-slate-500'
                }`}>
                  <Building2 size={16} />
                </div>
                <div>
                  <span className="text-xs font-black block">Bank Account</span>
                  <span className="text-[9px] font-semibold text-slate-500">
                    {bankAccounts.length} Banks available
                  </span>
                </div>
              </button>
            </div>

            {/* If Bank Mode, select Bank Account */}
            {depositMode === 'BANK' && (
              <div className="mt-2">
                <select
                  value={selectedBankId || (primaryBank?.id || '')}
                  onChange={(e) => setSelectedBankId(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 font-bold text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                >
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (Balance: ₹{b.currentBalance.toLocaleString('en-IN')})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Date & Note Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                Receipt Date *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                style={{ colorScheme: 'light' }}
                className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-slate-800 font-semibold text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                Note / Description (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. 2nd Installment"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-slate-800 font-medium text-xs outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="bg-indigo-50/60 border border-indigo-100 rounded-xl p-3 flex items-start gap-2 text-[11px] text-slate-600">
            <CheckCircle2 size={14} className="text-indigo-600 shrink-0 mt-0.5" />
            <span>
              <strong>Safe Accounting:</strong> This payment automatically clears the vehicle's pending balance and credits your cash/bank. It is recognized as asset collection, so it will <strong>NOT</strong> falsely inflate this month's operating profit!
            </span>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-indigo-600 to-purple-600 hover:from-amber-600 hover:to-indigo-700 text-white font-black text-sm shadow-lg shadow-indigo-600/25 active:scale-[0.99] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <span>Recording Payment...</span>
            ) : (
              <>
                <HandCoins size={16} />
                <span>
                  {amount ? `Receive ₹${Number(amount).toLocaleString('en-IN')}` : 'Receive Payment'}
                </span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
