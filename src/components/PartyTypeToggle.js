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
      <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">
        {label}
      </label>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onChange('CUSTOMER')}
          aria-pressed={isCustomer}
          className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
            isCustomer
              ? 'bg-indigo-50/90 border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              isCustomer ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
            }`}
          >
            <User size={15} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-black ${isCustomer ? 'text-indigo-950' : 'text-slate-700'}`}>
                Customer
              </span>
              {isCustomer && <CheckCircle2 size={14} className="text-indigo-600 shrink-0" />}
            </div>
            <div className={`text-[10px] font-semibold mt-0.5 leading-tight ${isCustomer ? 'text-indigo-700' : 'text-slate-400'}`}>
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
              ? 'bg-amber-50/90 border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              !isCustomer ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-500'
            }`}
          >
            <Building2 size={15} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-black ${!isCustomer ? 'text-amber-950' : 'text-slate-700'}`}>
                Dealer
              </span>
              {!isCustomer && <CheckCircle2 size={14} className="text-amber-600 shrink-0" />}
            </div>
            <div className={`text-[10px] font-semibold mt-0.5 leading-tight ${!isCustomer ? 'text-amber-700' : 'text-slate-400'}`}>
              {dealerHint}
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
