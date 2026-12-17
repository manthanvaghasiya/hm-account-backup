'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Phone, X, Save, Trash2, CheckCircle2 } from 'lucide-react';
import { updateAccountPhone } from '@/actions/accounts';
import toast from 'react-hot-toast';

export default function EditAccountPhoneModal({ 
  accountId, 
  accountName, 
  currentPhone = '',
  buttonStyle = 'badge' // 'badge' | 'button' | 'header'
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [phone, setPhone] = useState(currentPhone || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleOpen = (e) => {
    e.stopPropagation();
    setPhone(currentPhone || '');
    setIsOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const res = await updateAccountPhone(accountId, phone);
      if (res?.success) {
        toast.success(`Mobile number for ${accountName} saved!`);
        setIsOpen(false);
      } else {
        toast.error(res?.error || 'Failed to save mobile number');
      }
    } catch (err) {
      toast.error('Error saving mobile number');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClear = async (e) => {
    e.preventDefault();
    if (!window.confirm(`Remove mobile number for ${accountName}?`)) return;

    setIsSubmitting(true);
    try {
      const res = await updateAccountPhone(accountId, null);
      if (res?.success) {
        setPhone('');
        toast.success(`Mobile number removed for ${accountName}`);
        setIsOpen(false);
      } else {
        toast.error(res?.error || 'Failed to remove mobile number');
      }
    } catch (err) {
      toast.error('Error removing mobile number');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {buttonStyle === 'header' ? (
        <button
          type="button"
          onClick={handleOpen}
          className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border transition-all cursor-pointer shadow-2xs ${
            currentPhone
              ? 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/60 hover:bg-purple-100 dark:hover:bg-purple-900/50'
              : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 animate-pulse'
          }`}
          title="Edit Mobile Number"
        >
          <Phone size={12} className={currentPhone ? 'text-purple-600 dark:text-purple-400' : 'text-indigo-600 dark:text-indigo-400'} />
          <span>{currentPhone ? `+91 ${currentPhone}` : '+ Add Mobile'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleOpen}
          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
            currentPhone
              ? 'bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-purple-300 dark:hover:border-purple-600 shadow-2xs'
              : 'bg-purple-50/50 dark:bg-purple-950/30 text-purple-700 dark:text-purple-400 border-dashed border-purple-200 dark:border-purple-800/60 hover:bg-purple-100 dark:hover:bg-purple-900/40'
          }`}
          title="Add / Edit Mobile Number for SMS"
        >
          <Phone size={11} className="text-purple-600 dark:text-purple-400 shrink-0" />
          <span>{currentPhone || '+ Add Mobile'}</span>
        </button>
      )}

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-[100002] flex flex-col justify-end md:justify-center md:items-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
          }}
        >
          <div 
            className="bg-white dark:bg-[#101726] border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full md:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Drag Handle */}
            <div className="md:hidden flex justify-center pt-3 pb-1 bg-slate-50 dark:bg-[#0b0f19] shrink-0">
              <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
            </div>

            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f19] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 flex items-center justify-center font-bold">
                  <Phone size={16} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white m-0 leading-tight">
                    Agent Mobile Number
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 m-0">
                    {accountName} (Loan Agent)
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent border-none cursor-pointer p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} className="p-5 flex flex-col gap-4 text-slate-900 dark:text-white">
              <div className="bg-purple-50/60 dark:bg-purple-950/30 p-3 rounded-xl border border-purple-100 dark:border-purple-900/50 text-xs text-purple-900 dark:text-purple-200 leading-relaxed">
                💡 <strong>100% Free SMS & WhatsApp:</strong> When you record loan payouts, advance or received payments with this agent, confirmation receipts will automatically be prepared for this number.
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5 block">
                  Mobile Number (10 Digits)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500 font-bold text-xs">
                    +91
                  </div>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                    placeholder="Enter 10-digit number e.g. 9876543210"
                    autoFocus
                    required
                    className="w-full pl-11 pr-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f19] text-slate-900 dark:text-white text-sm font-black outline-none focus:ring-4 focus:ring-purple-500/15 focus:border-purple-600 transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:font-normal"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {currentPhone && (
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={isSubmitting}
                    className="py-3 px-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    title="Remove Mobile Number"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="flex-1 py-3 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs transition-all cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !phone.trim()}
                  className="flex-1 py-3 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-purple-600/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Save size={15} />
                  <span>{isSubmitting ? 'Saving...' : 'Save Number'}</span>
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
