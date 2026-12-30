// Line Count Verification: ~120 lines (Strictly under 300 lines)
/**
 * Vehicle Main Financials Summary Card
 * Path: src/app/inventory/vehicle-details/VehicleFinancialsCard.js
 */

import { IndianRupee, Calendar } from 'lucide-react';
import { handleAmountFormat } from './vehicleModalUtils';

export default function VehicleFinancialsCard({
  car,
  accounts = [],
  calc,
  partnerState
}) {
  const {
    totalRepairs,
    legacyRepairs,
    calculatedTotalCost,
    firmPayments
  } = calc;

  const {
    isPaying,
    setIsPaying,
    amount,
    setAmount,
    sourceAccountId,
    setSourceAccountId,
    payMode,
    setPayMode,
    error,
    handlePayPending,
    isSubmitting
  } = partnerState;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
      <div className="p-3.5 sm:p-4 border-b border-slate-100 flex items-center gap-3 min-w-0">
        <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg shrink-0">
          <IndianRupee size={20} />
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Investment (Cost)</div>
          <div className="num text-xl font-black text-slate-900">₹{(car.totalCost || calculatedTotalCost).toLocaleString('en-IN')}</div>
        </div>
      </div>
      
      <div className="bg-slate-50 p-3.5 sm:p-4 flex flex-col gap-3.5 sm:gap-4 min-w-0">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 divide-x divide-slate-200">
          <div className="min-w-0">
            <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Purchase Price</div>
            <div className="num font-bold text-sm text-slate-700 whitespace-nowrap">₹{Number(car.purchasePrice).toLocaleString('en-IN')}</div>
            {car.purchaseDate && (
              <div className="num text-[10px] text-slate-500 flex items-center gap-1 mt-1">
                <Calendar size={10} className="shrink-0" /> {new Date(car.purchaseDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
              </div>
            )}
          </div>

          <div className="pl-3 sm:pl-4 min-w-0">
            <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Total Repairs</div>
            <div className="num font-bold text-sm text-red-500 whitespace-nowrap">+ ₹{(totalRepairs + legacyRepairs).toLocaleString('en-IN')}</div>
          </div>
        </div>

        {firmPayments && firmPayments.length > 0 && (
          <div className="mt-1 pt-3 border-t border-slate-200/80 flex flex-col gap-1.5">
            <div className="text-[9px] font-bold text-indigo-500 uppercase tracking-wider mb-0.5">Firm&apos;s Payments</div>
            {firmPayments.map((tx, idx) => (
              <div key={idx} className="flex justify-between items-center gap-2 text-[11px] min-w-0">
                <span className="text-slate-600 font-medium flex items-center gap-1.5 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0"></span>
                  <span className="capitalize truncate">{tx.accountName || tx.transactionMode}</span>
                </span>
                <span className="num font-bold text-indigo-700 font-mono whitespace-nowrap shrink-0">₹{Number(tx.amount).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}

        {Number(car.purchasePendingBalance) > 0 && (
          <div className="p-3.5 sm:p-4 bg-amber-50 rounded-xl border border-amber-200/60 w-full shadow-sm mt-1 min-w-0">
            <div className="flex justify-between items-center gap-2 flex-wrap mb-1">
              <div className="text-[9px] font-bold text-amber-600 uppercase tracking-widest">Pending (Not Paid)</div>
              {!isPaying && (
                <button 
                  type="button"
                  onClick={() => { setIsPaying(true); setAmount(car.purchasePendingBalance.toString()); }}
                  className="text-[11px] font-bold bg-amber-100 text-amber-700 px-3 py-1.5 min-h-[34px] rounded-md hover:bg-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Pay Now
                </button>
              )}
            </div>
            <div className="num text-base font-black text-amber-700 mb-2">₹{Number(car.purchasePendingBalance).toLocaleString('en-IN')}</div>
            
            {isPaying && (
              <form onSubmit={handlePayPending} className="flex flex-col gap-3 mt-4 pt-4 border-t border-amber-200/60">
                {error && <div className="text-[11px] text-red-600 bg-red-50 p-2 rounded-md break-words">{error}</div>}
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 mb-1">
                  <button type="button" onClick={() => { setPayMode('CASH'); setSourceAccountId(accounts.find(a => a.type === 'CASH')?.id || ''); }} className={`min-h-[40px] px-1.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold border transition-all whitespace-nowrap cursor-pointer ${payMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>💵 Cash</button>
                  <button type="button" onClick={() => { setPayMode('BANK'); setSourceAccountId(''); }} className={`min-h-[40px] px-1.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold border transition-all whitespace-nowrap cursor-pointer ${payMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>🏦 Bank</button>
                  <button type="button" onClick={() => { setPayMode('AGENT'); setSourceAccountId(''); }} className={`min-h-[40px] px-1.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold border transition-all whitespace-nowrap cursor-pointer ${payMode === 'AGENT' ? 'bg-amber-600 text-white border-amber-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>👤 Agent</button>
                </div>
                {payMode === 'CASH' ? (
                  <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-700 flex items-center gap-1.5">💵 Cash Account (Auto-selected)</div>
                ) : (
                  <select 
                    required
                    value={sourceAccountId}
                    onChange={(e) => setSourceAccountId(e.target.value)}
                    className="text-sm p-2 rounded-lg border border-amber-300 bg-white font-medium outline-none focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500"
                  >
                    <option value="">Select {payMode === 'AGENT' ? 'Agent' : 'Bank'} Account...</option>
                    {accounts.filter(a => payMode === 'AGENT' ? (a.type === 'DSA_AGENT' || a.type === 'FINANCIER') : a.type === 'BANK').map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                )}
                <input 
                  type="text"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(handleAmountFormat(e.target.value))}
                  className="text-sm p-2 rounded-lg border border-amber-300 bg-white font-bold outline-none focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500"
                  placeholder="Amount to pay"
                />
                <div className="flex flex-col gap-2 mt-2">
                  <button type="submit" disabled={isSubmitting} className="w-full bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold py-2.5 rounded-lg transition-colors">
                    {isSubmitting ? 'Processing...' : 'Confirm Payment'}
                  </button>
                  <button type="button" onClick={() => setIsPaying(false)} className="w-full py-2.5 text-slate-500 hover:text-slate-700 hover:bg-amber-100/50 rounded-lg text-xs font-bold transition-colors">
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
