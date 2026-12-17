// Line Count Verification: ~180 lines (Strictly under 300 lines)
/**
 * Vehicle Inline Customer Settlement Form Component
 * Path: src/app/inventory/vehicle-details/VehicleInlineSettleForm.js
 */

import { HandCoins, X, AlertCircle, CheckCircle2, Landmark, Wallet } from 'lucide-react';

export default function VehicleInlineSettleForm({
  car,
  accounts = [],
  settleAmount,
  setSettleAmount,
  settleMode,
  settleAccountId,
  setSettleAccountId,
  settleDate,
  setSettleDate,
  settleNote,
  setSettleNote,
  isSubmittingSettle,
  settleError,
  settleSuccess,
  handleSettleModeChange,
  handleInlineSettleSubmit,
  setIsSettlingSale
}) {
  return (
    <div className="bg-indigo-900/70 p-4 rounded-xl border border-indigo-700 mt-3 space-y-3 animate-in fade-in duration-200">
      <div className="flex items-center justify-between border-b border-indigo-800/80 pb-2">
        <div className="flex items-center gap-2">
          <HandCoins size={16} className="text-amber-400" />
          <h4 className="text-xs font-bold text-white uppercase tracking-wider m-0">
            Settle Pending Customer Payment
          </h4>
        </div>
        <button 
          type="button" 
          onClick={() => setIsSettlingSale(false)}
          className="text-indigo-300 hover:text-white p-1 rounded hover:bg-indigo-800 transition-colors"
        >
          <X size={15} />
        </button>
      </div>

      {settleError && (
        <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-800 text-red-200 text-xs font-medium flex items-center gap-1.5">
          <AlertCircle size={14} className="shrink-0" />
          <span>{settleError}</span>
        </div>
      )}

      {settleSuccess && (
        <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs font-medium flex items-center gap-1.5">
          <CheckCircle2 size={14} className="shrink-0" />
          <span>{settleSuccess}</span>
        </div>
      )}

      <form onSubmit={handleInlineSettleSubmit} className="space-y-3">
        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="text-[10px] font-bold text-indigo-200 uppercase tracking-wider">
              Amount Received (₹) *
            </label>
            <button
              type="button"
              onClick={() => setSettleAmount(Number(car.salePendingBalance).toString())}
              className="text-[10px] font-bold text-amber-300 hover:underline"
            >
              Pay Full (₹{Number(car.salePendingBalance).toLocaleString('en-IN')})
            </button>
          </div>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400 font-bold text-sm">₹</span>
            <input
              type="number"
              min="1"
              max={Number(car.salePendingBalance)}
              step="any"
              required
              value={settleAmount}
              onChange={(e) => setSettleAmount(e.target.value)}
              className="w-full pl-7 pr-3 py-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white font-bold text-sm focus:ring-2 focus:ring-amber-400 outline-none"
              placeholder="0"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
            Payment Mode *
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSettleModeChange('BANK')}
              className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all ${
                settleMode === 'BANK'
                  ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                  : 'bg-indigo-950/50 text-indigo-300 border-indigo-800 hover:bg-indigo-900'
              }`}
            >
              <Landmark size={14} />
              <span>Bank Account</span>
            </button>
            <button
              type="button"
              onClick={() => handleSettleModeChange('CASH')}
              className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all ${
                settleMode === 'CASH'
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : 'bg-indigo-950/50 text-indigo-300 border-indigo-800 hover:bg-indigo-900'
              }`}
            >
              <Wallet size={14} />
              <span>Cash Drawer</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
            Deposit Into Account *
          </label>
          <select
            required
            value={settleAccountId}
            onChange={(e) => setSettleAccountId(e.target.value)}
            className="w-full p-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white text-xs font-medium focus:ring-2 focus:ring-amber-400 outline-none"
          >
            <option value="">Select destination account...</option>
            {settleMode === 'BANK' ? (
              accounts.filter(a => a.type === 'BANK').map(acc => (
                <option key={acc.id} value={acc.id}>
                  🏦 {acc.name} (Bal: ₹{Number(acc.currentBalance ?? acc.openingBalance ?? 0).toLocaleString('en-IN')})
                </option>
              ))
            ) : (
              accounts.filter(a => a.type === 'CASH').map(acc => (
                <option key={acc.id} value={acc.id}>
                  💵 {acc.name} (Bal: ₹{Number(acc.currentBalance ?? acc.openingBalance ?? 0).toLocaleString('en-IN')})
                </option>
              ))
            )}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
              Payment Date
            </label>
            <input
              type="date"
              required
              value={settleDate}
              onChange={(e) => setSettleDate(e.target.value)}
              className="w-full p-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white text-xs font-medium focus:ring-2 focus:ring-amber-400 outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
              Notes / Reference
            </label>
            <input
              type="text"
              value={settleNote}
              onChange={(e) => setSettleNote(e.target.value)}
              placeholder="Reference..."
              className="w-full p-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white text-xs font-medium focus:ring-2 focus:ring-amber-400 outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setIsSettlingSale(false)}
            className="px-3 py-1.5 bg-indigo-950 hover:bg-indigo-900 text-indigo-300 text-xs font-bold rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmittingSettle || !settleAmount || !settleAccountId}
            className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg shadow transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <HandCoins size={14} />
            <span>{isSubmittingSettle ? 'Recording...' : `Confirm & Receive ₹${(parseFloat(settleAmount) || 0).toLocaleString('en-IN')}`}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
