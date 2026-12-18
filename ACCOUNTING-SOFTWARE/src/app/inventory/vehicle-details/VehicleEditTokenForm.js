// Line Count Verification: ~160 lines (Strictly under 300 lines)
/**
 * Vehicle Edit Token Form Component
 * Path: src/app/inventory/vehicle-details/VehicleEditTokenForm.js
 */

import { Pencil, X, ArrowRightLeft } from 'lucide-react';
import { handleAmountFormat } from './vehicleModalUtils';

export default function VehicleEditTokenForm({
  car,
  inStock = [],
  accounts = [],
  tokenEditForm,
  setTokenEditForm,
  isSubmittingTokenEdit,
  tokenEditError,
  handleSaveTokenEdit,
  onCancel
}) {
  return (
    <form onSubmit={handleSaveTokenEdit} className="p-4 bg-blue-50/70 border-b border-blue-200 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
          <Pencil size={13} className="text-blue-600" />
          Edit Token / Transfer Car
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="text-slate-400 hover:text-slate-600 p-1"
        >
          <X size={15} />
        </button>
      </div>

      {tokenEditError && (
        <div className="p-2.5 bg-red-100 border border-red-300 text-red-700 text-xs rounded-lg font-bold">
          {tokenEditError}
        </div>
      )}

      {/* Vehicle Reassignment Dropdown */}
      <div>
        <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1 flex items-center gap-1">
          <ArrowRightLeft size={11} className="text-blue-600" />
          Assigned Vehicle (Transfer Token)
        </label>
        <select
          value={tokenEditForm.vehicleId}
          onChange={e => setTokenEditForm({...tokenEditForm, vehicleId: e.target.value})}
          required
          className="w-full bg-white border border-blue-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
        >
          <option value={car.id}>
            Current: {car.make} {car.model} ({car.registration || 'UNREGISTERED'})
          </option>
          {inStock.filter(v => v.id !== car.id).map(v => (
            <option key={v.id} value={v.id}>
              Transfer To: {v.make} {v.model} ({v.registration || 'UNREGISTERED'})
            </option>
          ))}
        </select>
        {tokenEditForm.vehicleId !== car.id && (
          <p className="text-[10px] text-blue-700 font-semibold mt-1">
            ℹ️ Saving will transfer this booking to the selected car and update your ledger.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Customer Name *</label>
          <input
            type="text"
            required
            value={tokenEditForm.customerName}
            onChange={e => setTokenEditForm({...tokenEditForm, customerName: e.target.value})}
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none capitalize"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Customer Mobile</label>
          <input
            type="tel"
            value={tokenEditForm.customerMobile}
            onChange={e => setTokenEditForm({...tokenEditForm, customerMobile: e.target.value})}
            placeholder="Optional"
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Token Amount (₹) *</label>
          <input
            type="text"
            inputMode="decimal"
            required
            value={tokenEditForm.amount}
            onChange={e => setTokenEditForm({...tokenEditForm, amount: handleAmountFormat(e.target.value)})}
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Agreed Sale Price (₹)</label>
          <input
            type="text"
            inputMode="decimal"
            value={tokenEditForm.agreedSalePrice}
            onChange={e => setTokenEditForm({...tokenEditForm, agreedSalePrice: handleAmountFormat(e.target.value)})}
            placeholder="Optional"
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Date *</label>
          <input
            type="date"
            required
            value={tokenEditForm.date}
            onChange={e => setTokenEditForm({...tokenEditForm, date: e.target.value})}
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Status</label>
          <select
            value={tokenEditForm.status}
            onChange={e => setTokenEditForm({...tokenEditForm, status: e.target.value})}
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="ACTIVE">ACTIVE</option>
            <option value="FORFEITED">FORFEITED</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Payment Account *</label>
        <select
          required
          value={tokenEditForm.paymentAccountId}
          onChange={e => {
            const acc = accounts.find(a => a.id === e.target.value);
            setTokenEditForm({
              ...tokenEditForm,
              paymentAccountId: e.target.value,
              paymentMode: acc?.type === 'BANK' ? 'BANK' : 'CASH'
            });
          }}
          className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
        >
          <option value="">Select Account</option>
          {accounts.filter(a => a.type === 'CASH' || a.type === 'BANK').map(acc => (
            <option key={acc.id} value={acc.id}>{acc.name} ({acc.type})</option>
          ))}
        </select>
      </div>

      {(car.agreements || []).some((a) => a.agreementType === 'BOOKING_TOKEN' && !['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)) && (
        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[10px] font-semibold text-amber-800">
          An unsigned Token Agreement draft exists — saving changes will flag it as Outdated Draft so you can regenerate the PDF with 1 tap.
        </div>
      )}

      <div className="flex gap-2 mt-2">
        <button
          type="submit"
          disabled={isSubmittingTokenEdit}
          className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
        >
          {isSubmittingTokenEdit ? 'Saving...' : 'Save Token Changes'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold rounded-lg text-xs transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
