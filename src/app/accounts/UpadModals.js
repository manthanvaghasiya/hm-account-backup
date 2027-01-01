'use client';

function getLocalDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, ArrowDownRight, X, AlertCircle } from 'lucide-react';
import { giveAdvance, settleBill, receiveAdvancePayment } from '@/actions/upad';
import TransactionReceiptModal from '@/components/TransactionReceiptModal';

const formatIndianNumber = (val) => {
  let numericString = val.replace(/[^0-9.]/g, '');
  const parts = numericString.split('.');
  if (parts.length > 2) numericString = parts[0] + '.' + parts.slice(1).join('');
  if (!numericString) return '';
  if (parts.length === 2) return Number(parts[0]).toLocaleString('en-IN') + '.' + parts[1];
  return Number(numericString).toLocaleString('en-IN');
};

export default function UpadModals({ upadAccounts, ledgerAccounts = [] }) {
  const [activeModal, setActiveModal] = useState(null); // 'advance' | 'settle' | 'receive' | null
  const [amount, setAmount] = useState('');
  
  const [advancePayMode, setAdvancePayMode] = useState('CASH');
  const [billPayMode, setBillPayMode] = useState('CASH');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [mounted, setMounted] = useState(false);
  
  const [selectedBillAccountId, setSelectedBillAccountId] = useState('');
  const [selectedAdvanceAccountId, setSelectedAdvanceAccountId] = useState('');
  const [billAgentSettleMode, setBillAgentSettleMode] = useState('CASH');
  const [advanceAgentSettleMode, setAdvanceAgentSettleMode] = useState('CASH');

  const [receiptData, setReceiptData] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);

  const isSubmittingRef = useRef(false);

  useEffect(() => setMounted(true), []);

  const handleAmountChange = (e) => setAmount(formatIndianNumber(e.target.value));

  const handleAdvanceSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    const form = e.currentTarget;
    const formData = new FormData(form);
    const accountId = formData.get('accountId');
    const amountVal = formData.get('amount');
    const dateVal = formData.get('date');
    const descVal = formData.get('description');
    const sourceAccId = formData.get('sourceAccountId');
    const isSalaryVal = formData.get('isSalary') === 'true';

    setIsSubmitting(true);
    setError(null);
    try {
      const result = await giveAdvance(formData);
      
      if (result && !result.success) {
        setError(result.error);
      } else {
        const selectedAcc = upadAccounts.find(a => a.id === accountId);
        const sourceAcc = ledgerAccounts.find(a => a.id === sourceAccId);
        const parsedAmt = parseFloat((amountVal || '0').replace(/,/g, ''));

        setActiveModal(null);
        setAmount('');
        form.reset();

        setReceiptData({
          accountId,
          partyName: selectedAcc?.name || 'Party',
          partyType: selectedAcc?.type ? formatAccountType(selectedAcc.type) : '',
          phone: selectedAcc?.phone || '',
          amount: parsedAmt,
          date: dateVal,
          type: 'DEBIT', // We gave money ("Aene Apiye")
          transactionMode: advancePayMode,
          paymentAccountName: sourceAcc?.name || '',
          description: descVal || (isSalaryVal ? 'Salary Payment' : 'Advance (Upad) Given')
        });
        setShowReceipt(true);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSettleSubmit = async (e) => {
    e.preventDefault();
    
    const form = e.currentTarget;
    const accountId = form.accountId.value;
    const payAmount = Number(form.amount.value.replace(/,/g, ''));
    const selectedAcc = upadAccounts.find(a => a.id === accountId);
    const pendingOwed = Math.abs(selectedAcc?.currentBalance || 0);
    
    if (selectedAcc && selectedAcc.currentBalance !== 0 && payAmount > pendingOwed) {
      setError(`Payment amount (₹${payAmount.toLocaleString('en-IN')}) cannot exceed the pending amount owed (₹${pendingOwed.toLocaleString('en-IN')}).`);
      return;
    }
    
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    const formData = new FormData(form);
    const dateVal = formData.get('date');
    const descVal = formData.get('description');
    const sourceAccId = formData.get('sourceAccountId');

    setIsSubmitting(true);
    setError(null);
    try {
      const result = await settleBill(formData);
      
      if (result && !result.success) {
        setError(result.error);
      } else {
        const sourceAcc = ledgerAccounts.find(a => a.id === sourceAccId);

        setActiveModal(null);
        setAmount('');
        setSelectedBillAccountId('');
        form.reset();

        setReceiptData({
          accountId,
          partyName: selectedAcc?.name || 'Vendor / Person',
          partyType: selectedAcc?.type ? formatAccountType(selectedAcc.type) : '',
          phone: selectedAcc?.phone || '',
          amount: payAmount,
          date: dateVal,
          type: 'DEBIT',
          transactionMode: billPayMode,
          paymentAccountName: sourceAcc?.name || '',
          description: descVal || 'Bill Payment / Settlement'
        });
        setShowReceipt(true);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleReceiveSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    const formData = new FormData(e.currentTarget);
    setIsSubmitting(true);
    setError(null);
    try {
      const result = await receiveAdvancePayment(formData);
      
      if (result && !result.success) {
        setError(result.error);
      } else {
        setActiveModal(null);
        setAmount('');
        e.target.reset();
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };
  const formatAccountType = (type) => {
    if (type === 'UGHRANI') return 'Marketplace';
    if (type === 'UCHAK') return 'Uchak';
    if (type === 'STAFF') return 'Staff';
    if (type === 'PARTNER') return 'Partner';
    if (type === 'FINANCIER' || type === 'DSA_AGENT') return 'Loan Agent';
    return type;
  };


  return (
    <>
      <>
        <button 
          onClick={() => setActiveModal('advance')}
          className="flex-shrink-0 flex items-center justify-center gap-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 py-2 md:py-2.5 px-3 md:px-4 rounded-lg font-bold shadow-sm transition-colors text-[13px] md:text-sm border border-blue-200 dark:border-blue-800/60 whitespace-nowrap"
        >
          <ArrowUpRight size={16} />
          Give Advance
        </button>
        <button 
          onClick={() => setActiveModal('settle')}
          className="flex-shrink-0 flex items-center justify-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 py-2 md:py-2.5 px-3 md:px-4 rounded-lg font-bold shadow-sm transition-colors text-[13px] md:text-sm border border-emerald-200 dark:border-emerald-800/60 whitespace-nowrap"
        >
          <ArrowUpRight size={16} />
          Pay Bill
        </button>
      </>

      {activeModal === 'advance' && mounted && createPortal(
        <div 
          className="fixed inset-0 z-[100] flex flex-col justify-end md:justify-center md:items-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-sm mobile-sheet-wrapper"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 28px)' }}
        >
          <div className="absolute inset-0" onClick={() => setActiveModal(null)}></div>
          <div 
            className="bg-white dark:bg-slate-900 border-t md:border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl shadow-xl w-full max-w-sm h-[85vh] md:h-auto md:max-h-[85vh] overflow-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full md:slide-in-from-bottom-4 duration-300"
            style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top, 44px) - 28px)' }}
          >
            <div className="md:hidden flex justify-center pt-4 pb-2 bg-slate-50 dark:bg-slate-900 shrink-0">
              <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
            </div>
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between sticky top-0 z-10 shrink-0">
              <div className="flex items-center gap-2">
                <ArrowUpRight size={18} className="text-blue-600 dark:text-blue-400" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 m-0">Give Advance</h2>
              </div>
              <button 
                onClick={() => { setActiveModal(null); setAmount(''); setError(null); }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent border-none cursor-pointer p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleAdvanceSubmit} className="overflow-y-auto overflow-x-hidden min-w-0 w-full max-w-full p-4 md:p-6 pt-2 md:pt-4 flex flex-col gap-5">
              {error && (
                <div className="bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 p-4 rounded-xl text-sm font-bold flex items-center gap-2 shadow-sm">
                  <AlertCircle size={18} />
                  {error}
                </div>
              )}

              <div className="bg-slate-50/50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 flex flex-col gap-4">
                <div>
                  <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Select Person</label>
                  <select 
                    name="accountId" 
                    required 
                    value={selectedAdvanceAccountId}
                    onChange={(e) => {
                       const val = e.target.value;
                       setSelectedAdvanceAccountId(val);
                       const selected = upadAccounts.find(a => a.id === val);
                       if (selected && selected.type === 'STAFF') {
                          document.getElementById('salary-checkbox-container').classList.remove('hidden');
                       } else {
                          document.getElementById('salary-checkbox-container').classList.add('hidden');
                       }
                    }}
                    className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer"
                  >
                    <option value="">Select Account...</option>
                    {upadAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name} ({formatAccountType(acc.type)})</option>
                    ))}
                  </select>
                </div>
                
                <div id="salary-checkbox-container" className="hidden bg-blue-50/50 dark:bg-blue-950/30 p-3 rounded-xl border border-blue-100 dark:border-blue-900/50">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" name="isSalary" value="true" className="w-5 h-5 rounded border-blue-300 dark:border-blue-700 text-blue-600 focus:ring-blue-500 bg-white dark:bg-slate-800" />
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-blue-900 dark:text-blue-300">Mark as Salary Payment</span>
                      <span className="text-[10px] font-medium text-blue-600/80 dark:text-blue-400/80">Check this if you are paying salary (does not affect Upad/Advance balance)</span>
                    </div>
                  </label>
                </div>

                <div>
                  <label className="text-[11px] uppercase tracking-wider font-bold text-blue-700 dark:text-blue-400 mb-1.5 block">Amount (₹)</label>
                  <input 
                    type="text" 
                    inputMode="decimal"
                    name="amount" 
                    required 
                    value={amount}
                    onChange={handleAmountChange}
                    placeholder="e.g. 5,000" 
                    className="w-full p-4 rounded-xl border border-blue-100 dark:border-blue-900/60 bg-white dark:bg-slate-800 shadow-[0_2px_10px_-4px_rgba(37,99,235,0.15)] text-blue-950 dark:text-blue-200 text-[16px] font-black outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all placeholder:text-blue-200 dark:placeholder:text-blue-400" 
                  />
                </div>
                
                {(() => {
                  const selectedAcc = upadAccounts.find(a => a.id === selectedAdvanceAccountId);
                  if (selectedAcc && (selectedAcc.type === 'DSA_AGENT' || selectedAcc.type === 'FINANCIER')) {
                    return (
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-3 mt-1">
                        <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Settle Agent&apos;s Pending Balance In:</label>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setAdvanceAgentSettleMode('CASH')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${advanceAgentSettleMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>💵 Cash Balance</button>
                          <button type="button" onClick={() => setAdvanceAgentSettleMode('BANK')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${advanceAgentSettleMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>🏦 Bank Balance</button>
                        </div>
                        <input type="hidden" name="agentBalanceType" value={advanceAgentSettleMode} />
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              <div className="bg-slate-50/50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Date</label>
                    <input type="date" name="date" required defaultValue={getLocalDateString()} className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-700 dark:text-slate-200 text-[15px] font-bold outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer" />
                  </div>
                  
                  <div>
                    <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Payment Account</label>
                    <div className="flex gap-2 mb-2">
                      <button type="button" onClick={() => setAdvancePayMode('CASH')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${advancePayMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>💵 Cash</button>
                      <button type="button" onClick={() => setAdvancePayMode('BANK')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${advancePayMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>🏦 Bank</button>
                    </div>
                    {advancePayMode === 'CASH' ? (
                      <>
                        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-sm font-bold text-emerald-700 dark:text-emerald-300">💵 Cash Account (Auto-selected)</div>
                        <input type="hidden" name="sourceAccountId" value={ledgerAccounts.find(a => a.type === 'CASH')?.id || ''} />
                      </>
                    ) : (
                      <select name="sourceAccountId" required className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer">
                        <option value="">Select Bank Account...</option>
                        {ledgerAccounts.filter(acc => acc.type === 'BANK').map(acc => (
                          <option key={acc.id} value={acc.id}>{acc.name}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Description / Note</label>
                  <input type="text" name="description" placeholder="e.g. Advance given" className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-700 transition-all" />
                </div>
              </div>
              
              <button 
                type="submit" 
                disabled={isSubmitting}
                className="mt-2 w-full bg-blue-600 hover:bg-blue-700 text-white font-black text-[15px] py-4 px-4 rounded-xl shadow-[0_8px_20px_-8px_rgba(37,99,235,0.5)] transition-all focus:ring-4 focus:ring-blue-500/20 disabled:opacity-70"
              >
                {isSubmitting ? 'Processing...' : 'Give Advance'}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}

      {activeModal === 'settle' && mounted && createPortal(
        <div 
          className="fixed inset-0 z-[100] flex flex-col justify-end md:justify-center md:items-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-sm mobile-sheet-wrapper"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 28px)' }}
        >
          <div className="absolute inset-0" onClick={() => setActiveModal(null)}></div>
          <div 
            className="bg-white dark:bg-slate-900 border-t md:border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl shadow-xl w-full max-w-sm h-[85vh] md:h-auto md:max-h-[85vh] overflow-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full md:slide-in-from-bottom-4 duration-300"
            style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top, 44px) - 28px)' }}
          >
            <div className="md:hidden flex justify-center pt-4 pb-2 bg-slate-50 dark:bg-slate-900 shrink-0">
              <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
            </div>
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between sticky top-0 z-10 shrink-0">
              <div className="flex items-center gap-2">
                <ArrowUpRight size={18} className="text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 m-0">Pay Bill</h2>
              </div>
              <button 
                onClick={() => { setActiveModal(null); setAmount(''); setError(null); setSelectedBillAccountId(''); }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent border-none cursor-pointer p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleSettleSubmit} className="overflow-y-auto overflow-x-hidden min-w-0 w-full max-w-full p-4 md:p-6 pt-2 md:pt-4 flex flex-col gap-5">
              {error && (
                <div className="bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 p-4 rounded-xl text-sm font-bold flex items-center gap-2 shadow-sm">
                  <AlertCircle size={18} />
                  {error}
                </div>
              )}

              <div className="bg-slate-50/50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 flex flex-col gap-4">
                <div>
                  <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Select Person / Vendor</label>
                  <select 
                    name="accountId" 
                    required 
                    value={selectedBillAccountId}
                    onChange={(e) => setSelectedBillAccountId(e.target.value)}
                    className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-emerald-500/15 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer"
                  >
                    <option value="">Select Account...</option>
                    {upadAccounts.filter(acc => acc.type !== 'STAFF').map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name} ({formatAccountType(acc.type)})</option>
                    ))}
                  </select>
                  {selectedBillAccountId && (() => {
                    const acc = upadAccounts.find(a => a.id === selectedBillAccountId);
                    const bal = acc?.currentBalance || 0;
                    const pendingAmount = Math.abs(bal);
                    return (
                      <div className="mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider px-1">
                        Pending Amount Owed:{' '}
                        <span className="text-[13px] font-black text-rose-600 dark:text-rose-400">
                          ₹{pendingAmount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className="text-[11px] uppercase tracking-wider font-bold text-emerald-700 dark:text-emerald-400 mb-1.5 block">Amount (₹)</label>
                  <input 
                    type="text" 
                    inputMode="decimal"
                    name="amount" 
                    required 
                    value={amount}
                    onChange={handleAmountChange}
                    placeholder="e.g. 1,500" 
                    className="w-full p-4 rounded-xl border border-emerald-100 dark:border-emerald-900/60 bg-white dark:bg-slate-800 shadow-[0_2px_10px_-4px_rgba(16,185,129,0.15)] text-emerald-950 dark:text-emerald-200 text-[16px] font-black outline-none focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-emerald-200 dark:placeholder:text-emerald-500" 
                  />
                </div>
                
                {(() => {
                  const selectedAcc = upadAccounts.find(a => a.id === selectedBillAccountId);
                  if (selectedAcc && (selectedAcc.type === 'DSA_AGENT' || selectedAcc.type === 'FINANCIER')) {
                    return (
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-3 mt-1">
                        <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Settle Agent&apos;s Pending Balance In:</label>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setBillAgentSettleMode('CASH')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${billAgentSettleMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>💵 Cash Balance</button>
                          <button type="button" onClick={() => setBillAgentSettleMode('BANK')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${billAgentSettleMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>🏦 Bank Balance</button>
                        </div>
                        <input type="hidden" name="agentBalanceType" value={billAgentSettleMode} />
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              <div className="bg-slate-50/50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Date</label>
                    <input 
                      type="date" 
                      name="date" 
                      required
                      defaultValue={getLocalDateString()}
                      className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-700 dark:text-slate-200 text-[15px] font-bold outline-none focus:ring-4 focus:ring-emerald-500/15 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer" 
                    />
                  </div>

                  <div>
                    <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Pay From</label>
                    <div className="flex gap-2 mb-2">
                      <button type="button" onClick={() => setBillPayMode('CASH')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${billPayMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>💵 Cash</button>
                      <button type="button" onClick={() => setBillPayMode('BANK')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${billPayMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>🏦 Bank</button>
                    </div>
                    {billPayMode === 'CASH' ? (
                      <>
                        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-sm font-bold text-emerald-700 dark:text-emerald-300">💵 Cash Account (Auto-selected)</div>
                        <input type="hidden" name="sourceAccountId" value={ledgerAccounts.find(a => a.type === 'CASH')?.id || ''} />
                      </>
                    ) : (
                      <select name="sourceAccountId" required className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-emerald-500/15 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer">
                        <option value="">Select Bank Account...</option>
                        {ledgerAccounts.filter(acc => acc.type === 'BANK').map(acc => (
                          <option key={acc.id} value={acc.id}>{acc.name}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 mb-1.5 block">Description / Note</label>
                  <input 
                    type="text" 
                    name="description" 
                    placeholder="e.g. Paid for repair bill" 
                    className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-emerald-500/15 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-700 transition-all" 
                  />
                </div>
              </div>
              
              <button 
                type="submit" 
                disabled={isSubmitting}
                className="mt-2 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[15px] py-4 px-4 rounded-xl shadow-[0_8px_20px_-8px_rgba(16,185,129,0.5)] transition-all focus:ring-4 focus:ring-emerald-500/20 disabled:opacity-70"
              >
                {isSubmitting ? 'Processing...' : 'Pay Bill'}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}

      {receiptData && (
        <TransactionReceiptModal
          isOpen={showReceipt}
          onClose={() => {
            setShowReceipt(false);
            setReceiptData(null);
          }}
          receiptData={receiptData}
        />
      )}

    </>
  );
}
