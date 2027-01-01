'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { PlusCircle, X } from 'lucide-react';
import { createAccount } from '@/actions/accounts';
import IndianNumberInput from '@/components/IndianNumberInput';

export default function AddAccountModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accountType, setAccountType] = useState('CASH');
  const [mounted, setMounted] = useState(false);
  const [balanceSign, setBalanceSign] = useState('POSITIVE');
  const [rawOpeningBalance, setRawOpeningBalance] = useState('0');
  
  const handleAmountFormat = (val) => {
    const rawValue = val.replace(/[^0-9.]/g, '');
    if (!rawValue) return '';
    const parts = rawValue.split('.');
    parts[0] = Number(parts[0]).toLocaleString('en-IN');
    return parts.join('.');
  };

  const isSubmittingRef = useRef(false);

  useEffect(() => setMounted(true), []);

  const handleSubmit = async (formData) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const type = formData.get('type');
      if (type === 'CAR_PARTNER') {
        formData.set('type', 'PARTNER');
        formData.set('profitShare', '0');
      } else if (type === 'BUSINESS_PARTNER') {
        formData.set('type', 'PARTNER');
      }

      await createAccount(formData);
      setIsOpen(false);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className="flex-shrink-0 flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white py-2 md:py-2.5 px-3 md:px-4 rounded-lg font-bold shadow-sm transition-colors text-[13px] md:text-sm whitespace-nowrap"
      >
        <PlusCircle size={16} />
        Add New Account
      </button>

      {isOpen && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col justify-end md:justify-center md:items-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="absolute inset-0" onClick={() => setIsOpen(false)}></div>
          <div className="bg-white dark:bg-slate-900 border-t md:border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-xl shadow-xl w-full max-w-sm h-[85vh] md:h-auto md:max-h-[85vh] overflow-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full md:zoom-in-95 duration-200">
            {/* Mobile Drag Handle */}
            <div className="md:hidden flex justify-center pt-4 pb-2 bg-slate-50 dark:bg-slate-900 shrink-0">
              <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
            </div>
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <PlusCircle size={18} className="text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 m-0">Add New Account</h2>
              </div>
              <button 
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent border-none cursor-pointer p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            
            <form action={handleSubmit} className="overflow-y-auto overflow-x-hidden min-w-0 w-full max-w-full p-4 md:p-6 pt-2 md:pt-4 flex flex-col gap-5">
              
              <div className="bg-slate-50/50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 flex flex-col gap-4">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 block">Account Name</label>
                  <input type="text" name="name" placeholder='e.g. "Main Drawer", "HDFC"' required className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-700 transition-all" />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 block">Account Type</label>
                  <select name="type" required value={accountType} onChange={(e) => setAccountType(e.target.value)} className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer">
                    <option value="CASH">Cash Drawer</option>
                    <option value="BANK">Bank Account / UPI</option>
                    <option value="DSA_AGENT">Loan Agent</option>
                    <option value="UGHRANI">Market Place</option>
                    <option value="CAR_PARTNER">Car Partner</option>
                    <option value="BUSINESS_PARTNER">Founder / Business Partner</option>
                    <option value="UCHAK">Uchak (Temporary)</option>
                  </select>
                </div>

                {accountType === 'DSA_AGENT' && (
                  <div className="animate-in fade-in slide-in-from-top-2 duration-200">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400 mb-1.5 flex items-center justify-between">
                      <span>Agent Mobile Number (WhatsApp / SMS)</span>
                      <span className="text-[10px] text-purple-600 dark:text-purple-400 font-bold">For Confirmation SMS</span>
                    </label>
                    <input 
                      type="tel" 
                      name="phone" 
                      placeholder="e.g. 9876543210" 
                      className="w-full p-4 rounded-xl border border-purple-100 dark:border-purple-900/60 bg-white dark:bg-slate-800 shadow-[0_2px_10px_-4px_rgba(168,85,247,0.15)] text-purple-950 dark:text-purple-200 text-[15px] font-bold outline-none focus:ring-4 focus:ring-purple-500/15 focus:border-purple-500 transition-all placeholder:text-purple-300 dark:placeholder:text-purple-500" 
                    />
                  </div>
                )}
                
                {['CASH', 'BANK', 'DSA_AGENT'].includes(accountType) && (
                  <>
                    <div className="animate-in fade-in slide-in-from-top-2 duration-200">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 block">Opening Account Date</label>
                      <input 
                        type="date" 
                        name="openingDate" 
                        defaultValue={new Date(new Date().getTime() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]} 
                        required 
                        className="w-full p-4 rounded-xl border border-transparent dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-inner text-slate-900 dark:text-slate-100 text-[15px] font-bold outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-700 transition-all cursor-pointer" 
                      />
                    </div>

                    <div className="animate-in fade-in slide-in-from-top-2 duration-200">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 block">Opening Balance (₹)</label>
                        {accountType === 'DSA_AGENT' && (
                          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 border border-transparent dark:border-slate-700">
                            <button
                              type="button"
                              onClick={() => setBalanceSign('POSITIVE')}
                              className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all ${balanceSign === 'POSITIVE' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}
                            >
                              + Receivable
                            </button>
                            <button
                              type="button"
                              onClick={() => setBalanceSign('NEGATIVE')}
                              className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all ${balanceSign === 'NEGATIVE' ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}
                            >
                              - Payable
                            </button>
                          </div>
                        )}
                      </div>
                      <IndianNumberInput 
                        name="rawOpeningBalanceInput" 
                        step="0.01" 
                        defaultValue="0" 
                        onChange={(val) => setRawOpeningBalance(val || '0')}
                        className={`w-full p-4 rounded-xl border bg-white dark:bg-slate-800 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] text-[16px] font-black outline-none focus:ring-4 transition-all ${
                          accountType === 'DSA_AGENT' && balanceSign === 'NEGATIVE' 
                            ? 'border-rose-100 dark:border-rose-900/60 text-rose-950 dark:text-rose-300 focus:ring-rose-500/20 focus:border-rose-500 placeholder:text-rose-200'
                            : 'border-indigo-100 dark:border-indigo-900/60 text-indigo-950 dark:text-indigo-300 focus:ring-indigo-500/20 focus:border-indigo-500 placeholder:text-indigo-200' 
                        }`} 
                      />
                      <input type="hidden" name="openingBalance" value={accountType === 'DSA_AGENT' && balanceSign === 'NEGATIVE' && Number(rawOpeningBalance) > 0 ? `-${rawOpeningBalance}` : rawOpeningBalance} />
                    </div>
                  </>
                )}

                {accountType === 'BUSINESS_PARTNER' && (
                  <div className="animate-in fade-in slide-in-from-top-2 duration-200">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1.5 block">Firm Profit Share Percentage (%)</label>
                    <input type="number" name="profitShare" step="0.01" min="0" max="100" defaultValue="0" required className="w-full p-4 rounded-xl border border-emerald-100 dark:border-emerald-900/60 bg-white dark:bg-slate-800 shadow-[0_2px_10px_-4px_rgba(16,185,129,0.15)] text-emerald-950 dark:text-emerald-200 text-[16px] font-black outline-none focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-emerald-200" />
                  </div>
                )}
              </div>
              
              <div className="flex flex-col sm:flex-row justify-end gap-3 pt-2">
                <button 
                  type="button" 
                  onClick={() => setIsOpen(false)}
                  className="w-full sm:w-auto px-6 py-4 rounded-xl font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-[15px]"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className="w-full sm:w-auto flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[15px] py-4 px-6 rounded-xl shadow-[0_8px_20px_-8px_rgba(79,70,229,0.5)] transition-all focus:ring-4 focus:ring-indigo-500/20 disabled:opacity-70"
                >
                  {isSubmitting ? 'Saving...' : 'Add Account'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// force reload
