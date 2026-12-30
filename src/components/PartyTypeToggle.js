'use client';

import { User, Building2, CheckCircle2 } from 'lucide-react';

/**
 * Shared tactile Customer vs. Dealer mode selector for Buy, Sell, and Token forms.
 */
export default function PartyTypeToggle({
  value = 'CUSTOMER',
  onChange,
  name = 'partyType',
  label = 'Party Type',
  customerHint = 'Aadhaar e-Sign + KYC',
  dealerHint = 'Fast Entry (No OTP)',
}) {
  const isCustomer = value !== 'DEALER';

  return (
    <div className="flex flex-col gap-1.5">
      <input type="hidden" name={name} value={value} />
      <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
        {label}
      </label>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onChange('CUSTOMER')}
          aria-pressed={isCustomer}
          className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
            isCustomer
              ? 'bg-indigo-50 dark:bg-indigo-500/20 border-indigo-500 dark:border-indigo-400/75 ring-2 ring-indigo-500/20 dark:ring-indigo-400/25 shadow-xs'
              : 'bg-white dark:bg-[#0e1422] border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              isCustomer ? 'bg-indigo-600 dark:bg-indigo-500 text-white' : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
            }`}
          >
            <User size={15} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-black ${isCustomer ? 'text-indigo-950 dark:text-indigo-100' : 'text-slate-700 dark:text-slate-200'}`}>
                Customer
              </span>
              {isCustomer && <CheckCircle2 size={14} className="text-indigo-600 dark:text-indigo-300 shrink-0" />}
            </div>
            <div className={`text-[10px] font-semibold mt-0.5 leading-tight ${isCustomer ? 'text-indigo-700 dark:text-indigo-200/90' : 'text-slate-400 dark:text-slate-400'}`}>
              {customerHint}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChange('DEALER')}
          aria-pressed={!isCustomer}
          className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
            !isCustomer
              ? 'bg-amber-50 dark:bg-amber-500/20 border-amber-500 dark:border-amber-400/75 ring-2 ring-amber-500/20 dark:ring-amber-400/25 shadow-xs'
              : 'bg-white dark:bg-[#0e1422] border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              !isCustomer ? 'bg-amber-600 dark:bg-amber-500 text-white' : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
            }`}
          >
            <Building2 size={15} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-black ${!isCustomer ? 'text-amber-950 dark:text-amber-100' : 'text-slate-700 dark:text-slate-200'}`}>
                Dealer
              </span>
              {!isCustomer && <CheckCircle2 size={14} className="text-amber-600 dark:text-amber-300 shrink-0" />}
            </div>
            <div className={`text-[10px] font-semibold mt-0.5 leading-tight ${!isCustomer ? 'text-amber-700 dark:text-amber-200/90' : 'text-slate-400 dark:text-slate-400'}`}>
              {dealerHint}
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
