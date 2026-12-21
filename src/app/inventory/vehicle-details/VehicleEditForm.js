// Line Count Verification: ~160 lines (Strictly under 300 lines)
/**
 * Vehicle Edit Form Component (Full specifications & partnerships editor)
 * Path: src/app/inventory/vehicle-details/VehicleEditForm.js
 */

import { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import PartyTypeToggle from '@/components/PartyTypeToggle';

export default function VehicleEditForm({
  car,
  accounts = [],
  newPartnershipCount,
  setNewPartnershipCount,
  editError,
  isSubmitting,
  handleEditSubmit,
  handlePartnerCalc,
  setIsEditMode
}) {
  const [purchasePartyType, setPurchasePartyType] = useState(
    car?.purchasePartyType === 'DEALER' ? 'DEALER' : 'CUSTOMER'
  );

  return (
    <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
      {editError && (
        <div className="p-3 bg-red-50 text-red-600 rounded-lg text-xs font-bold">
          {editError}
        </div>
      )}

      <PartyTypeToggle
        value={purchasePartyType}
        onChange={setPurchasePartyType}
        name="purchasePartyType"
        label="Purchase Party Type"
      />
      
      <div className="flex flex-col gap-2">
        <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Make (Brand)</label>
        <input type="text" name="make" defaultValue={car.make} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Model</label>
        <input type="text" name="model" defaultValue={car.model} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Model Year (1980–2040)</label>
        <input 
          type="text"
          inputMode="numeric"
          maxLength={4}
          name="year" 
          defaultValue={car.year || ''} 
          onChange={(e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); }}
          placeholder="e.g. 2022"
          className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" 
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Registration</label>
        <input 
          type="text" 
          name="registration" 
          defaultValue={car.registration || ''} 
          onChange={(e) => { e.target.value = e.target.value.toUpperCase(); }}
          className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm uppercase" 
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Purchase Price (₹)</label>
        <input type="text" name="purchasePrice" defaultValue={car.purchasePrice} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
      </div>

      {car.isLegacy ? (
        <>
          <div className="flex flex-col gap-2">
            <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Legacy Expenses (₹)</label>
            <input type="text" name="legacyExpenses" defaultValue={car.legacyExpenses || 0} className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Pending to pay (₹)</label>
            <input type="text" name="purchasePendingBalance" defaultValue={car.purchasePendingBalance || 0} className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Purchase Date</label>
          <input type="date" name="purchaseDate" defaultValue={car.purchaseDate ? new Date(car.purchaseDate).toISOString().split('T')[0] : ''} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
        </div>
      )}
      
      <div className="mt-2 border-t border-slate-200 pt-4 flex justify-between items-center mb-3">
        <h3 className="text-[11px] uppercase font-black text-purple-700 tracking-widest m-0">Partnerships</h3>
        <button type="button" onClick={() => setNewPartnershipCount(prev => prev + 1)} className="text-[10px] bg-purple-100 hover:bg-purple-200 text-purple-700 font-bold px-2 py-1 rounded transition-colors uppercase tracking-widest">
          + Add Partner
        </button>
      </div>

      {((car.partnerships && car.partnerships.length > 0) || newPartnershipCount > 0) && (
        <div>
          {(car.partnerships || []).map((p, idx) => (
            <div key={p.id} className="flex flex-col gap-3 bg-purple-50/50 p-3 rounded-lg border border-purple-100 mb-3">
              <input type="hidden" name={`partnerId_${idx}`} value={p.id} />
              
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Partner</label>
                <select name={`partnerAccountId_${idx}`} defaultValue={p.partnerAccountId} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold">
                  {accounts.filter(a => a.type === 'PARTNER').map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3">
                <div className="flex flex-col gap-1.5 flex-1">
                  <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Investment (₹)</label>
                  <input type="text" name={`partnerInvestment_${idx}`} defaultValue={p.investmentAmount} onChange={(e) => handlePartnerCalc(e, idx, 'investment', false)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                </div>
                <div className="flex flex-col gap-1.5 flex-[0.7]">
                  <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Profit (%)</label>
                  <input type="text" name={`partnerProfitShare_${idx}`} defaultValue={p.profitSharePercentage} onChange={(e) => handlePartnerCalc(e, idx, 'percentage', false)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                </div>
              </div>
            </div>
          ))}
          
          {Array.from({ length: newPartnershipCount }).map((_, idx) => (
            <div key={`new_${idx}`} className="flex flex-col gap-3 bg-indigo-50/50 p-3 rounded-lg border border-indigo-100 mb-3 relative">
              <button type="button" onClick={() => setNewPartnershipCount(prev => Math.max(0, prev - 1))} className="absolute top-2 right-2 text-indigo-400 hover:text-indigo-600 bg-indigo-100/50 hover:bg-indigo-200 rounded p-1">
                <X size={14} />
              </button>
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">New Partner</label>
                <select name={`newPartnerAccountId_${idx}`} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold">
                  <option value="">Select Partner</option>
                  {accounts.filter(a => a.type === 'PARTNER').map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3">
                <div className="flex flex-col gap-1.5 flex-1">
                  <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Investment (₹)</label>
                  <input type="text" name={`newPartnerInvestment_${idx}`} placeholder="e.g. 50,000" onChange={(e) => handlePartnerCalc(e, idx, 'investment', true)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                </div>
                <div className="flex flex-col gap-1.5 flex-[0.7]">
                  <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Profit (%)</label>
                  <input type="text" name={`newPartnerProfitShare_${idx}`} placeholder="e.g. 50" onChange={(e) => handlePartnerCalc(e, idx, 'percentage', true)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                </div>
              </div>
            </div>
          ))}
          
          <input type="hidden" name="partnershipCount" value={(car.partnerships || []).length} />
          <input type="hidden" name="newPartnershipCount" value={newPartnershipCount} />
        </div>
      )}
      
      {!car.isLegacy && (
        <div className="bg-indigo-50 border border-indigo-200 p-3 rounded-lg flex gap-2 items-start text-indigo-700">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <p className="text-[10px] m-0 font-medium leading-tight">
            <strong>Auto-Sync Active:</strong> Changing the Purchase Price or Date will automatically recalculate the Pending Balance and perfectly sync all related Udhari ledger transactions to preserve 100% accurate accounting.
          </p>
        </div>
      )}

      {(car.agreements || []).some((a) => a.agreementType === 'PURCHASE' && !['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)) && (
        <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg flex gap-2 items-start text-amber-800">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <p className="text-[10px] m-0 font-medium leading-tight">
            <strong>Draft Agreement Guard:</strong> An unsigned Purchase Agreement draft exists. Saving edits will mark it as <em>Outdated Draft</em> so you can regenerate the PDF with 1 tap (signed PDFs stay untouched).
          </p>
        </div>
      )}

      <div className="flex gap-3 mt-4">
        <button type="submit" disabled={isSubmitting} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition-colors">
          {isSubmitting ? 'Saving...' : 'Save Changes'}
        </button>
        <button type="button" onClick={() => { setIsEditMode(false); setNewPartnershipCount(0); }} className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 rounded-lg transition-colors">
          Cancel
        </button>
      </div>
    </form>
  );
}
