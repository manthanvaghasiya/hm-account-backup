// Line Count Verification: ~95 lines (Strictly under 300 lines)
/**
 * Vehicle Edit Sale Form Component
 * Path: src/app/inventory/vehicle-details/VehicleEditSaleForm.js
 */

import { PenSquare, X, AlertCircle } from 'lucide-react';
import PartyTypeToggle from '@/components/PartyTypeToggle';

export default function VehicleEditSaleForm({
  editSaleDate,
  setEditSaleDate,
  editCustomerName,
  setEditCustomerName,
  editCustomerMobile,
  setEditCustomerMobile,
  editSalePartyType = 'CUSTOMER',
  setEditSalePartyType,
  hasDraftSaleAgreement = false,
  isSubmittingSaleEdit,
  saleEditError,
  handleSaleEditSubmit,
  setIsEditingSale
}) {
  return (
    <div className="bg-indigo-950 p-4 border-b border-indigo-800 animate-in fade-in duration-200">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
          <PenSquare size={13} className="text-indigo-400" />
          Edit Sale Date & Customer Info
        </span>
        <button
          type="button"
          onClick={() => setIsEditingSale(false)}
          className="text-indigo-400 hover:text-white transition-colors"
        >
          <X size={16} />
        </button>
      </div>
      {saleEditError && (
        <div className="mb-3 p-2 bg-red-900/50 border border-red-500/50 text-red-200 text-xs rounded-lg flex items-center gap-1.5">
          <AlertCircle size={14} className="shrink-0" />
          <span>{saleEditError}</span>
        </div>
      )}
      <form onSubmit={handleSaleEditSubmit} className="space-y-3">
        {setEditSalePartyType && (
          <div className="bg-white/95 rounded-xl p-2.5">
            <PartyTypeToggle
              value={editSalePartyType}
              onChange={setEditSalePartyType}
              name="salePartyType"
              label="Sale Party Type"
            />
          </div>
        )}
        <div>
          <label className="block text-[10px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
            Sale Date *
          </label>
          <input
            type="date"
            required
            value={editSaleDate}
            onChange={(e) => setEditSaleDate(e.target.value)}
            className="w-full bg-indigo-900/80 border border-indigo-700 rounded-lg px-3 py-1.5 text-sm text-white font-medium focus:ring-2 focus:ring-indigo-400 focus:outline-none"
          />
          <p className="text-[10px] text-indigo-300/80 mt-1">
            Updating the sale date will automatically sync all sale transactions, profit reports, and ledger history across the software.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
              Customer Name
            </label>
            <input
              type="text"
              value={editCustomerName}
              onChange={(e) => setEditCustomerName(e.target.value)}
              placeholder="e.g. PATEL MILANBHAI"
              className="w-full bg-indigo-900/80 border border-indigo-700 rounded-lg px-3 py-1.5 text-sm text-white font-medium focus:ring-2 focus:ring-indigo-400 focus:outline-none capitalize"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
              Customer Mobile
            </label>
            <input
              type="tel"
              value={editCustomerMobile}
              onChange={(e) => setEditCustomerMobile(e.target.value)}
              placeholder="e.g. 9106057308"
              className="w-full bg-indigo-900/80 border border-indigo-700 rounded-lg px-3 py-1.5 text-sm text-white font-medium focus:ring-2 focus:ring-indigo-400 focus:outline-none"
            />
          </div>
        </div>
        {hasDraftSaleAgreement && (
          <div className="p-2.5 bg-amber-500/15 border border-amber-400/40 rounded-lg text-[10px] font-medium text-amber-200">
            Unsigned Sale Agreement draft exists — saving changes flags it as Outdated so you can regenerate the PDF with 1 tap.
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setIsEditingSale(false)}
            className="px-3 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-indigo-300 text-xs font-bold rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmittingSaleEdit}
            className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors shadow flex items-center gap-1.5"
          >
            {isSubmittingSaleEdit ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
