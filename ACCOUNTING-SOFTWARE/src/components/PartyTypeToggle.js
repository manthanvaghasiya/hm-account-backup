'use client';

import { User, Building2 } from 'lucide-react';

/**
 * Shared Customer vs. Dealer mode selector for Buy, Sell, and Token forms.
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
      <div className="flex items-center justify-between">
        <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">
          {label}
        </label>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
            isCustomer
              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
              : 'bg-amber-50 text-amber-700 border border-amber-200'
          }`}
        >
          {isCustomer ? customerHint : dealerHint}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
        <button
          type="button"
          onClick={() => onChange('CUSTOMER')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
            isCustomer
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <User size={15} />
          <span>Customer</span>
        </button>
        <button
          type="button"
          onClick={() => onChange('DEALER')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
            !isCustomer
              ? 'bg-amber-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <Building2 size={15} />
          <span>Dealer</span>
        </button>
      </div>
    </div>
  );
}
