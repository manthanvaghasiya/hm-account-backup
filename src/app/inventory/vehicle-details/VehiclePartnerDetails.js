// Line Count Verification: ~135 lines (Strictly under 300 lines)
/**
 * Vehicle Partner Details Component (Capital equity & pending contribution)
 * Path: src/app/inventory/vehicle-details/VehiclePartnerDetails.js
 */

import { Handshake } from 'lucide-react';
import { handleAmountFormat } from './vehicleModalUtils';

export default function VehiclePartnerDetails({
  car,
  accounts = [],
  partnerState
}) {
  const {
    payingPartnerId,
    setPayingPartnerId,
    partnerAmount,
    setPartnerAmount,
    partnerSourceAccountId,
    setPartnerSourceAccountId,
    partnerPayMode,
    setPartnerPayMode,
    partnerError,
    handlePayPartnerPending,
    isSubmitting
  } = partnerState;

  if (!car.partnerships || car.partnerships.length === 0) return null;

  return (
    <div>
      <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
        <Handshake size={14} /> Partnership Details
      </h3>
      <div className="space-y-3">
        {car.partnerships.map(p => {
          const invested = Number(p.investmentAmount);
          const paid = Number(p.paidAmount || 0);
          const unpaid = invested - paid;
          const isPayingThis = payingPartnerId === p.id;
          
          return (
            <div key={p.id} className="bg-purple-50/50 border border-purple-100 rounded-xl p-3.5 sm:p-4 flex flex-col gap-3 min-w-0 overflow-hidden">
              <div className="flex justify-between items-start gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-purple-900 break-words">{p.partnerAccount?.name || 'Unknown Partner'}</div>
                  <div className="num text-xs font-medium text-purple-600 mt-0.5">
                    {Number(p.profitSharePercentage)}% Profit Share
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[9px] font-bold text-purple-400 uppercase tracking-wider">Invested</div>
                  <div className="num font-bold text-sm text-purple-700 whitespace-nowrap">₹{invested.toLocaleString('en-IN')}</div>
                </div>
              </div>

              {unpaid > 0 && car.status === 'SOLD' && (
                <div className="mt-2 pt-2 border-t border-purple-100/70 text-[11px] text-purple-700 bg-purple-50/80 p-2.5 rounded-lg flex items-center justify-between">
                  <div>
                    <span className="font-bold">Initial Capital Unpaid:</span> ₹{unpaid.toLocaleString('en-IN')}
                    <p className="text-[10px] text-purple-500 mt-0.5">Vehicle is sold; partner capital return is tracked in Distribution above.</p>
                  </div>
                </div>
              )}

              {unpaid > 0 && car.status !== 'SOLD' && (
                <div className="mt-2 pt-3 border-t border-purple-100 flex flex-col gap-2">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                    <div>
                      <div className="text-[10px] font-bold text-purple-600 uppercase tracking-wider">Partner Capital Due</div>
                      <div className="text-[9px] text-purple-400">પાર્ટનર પાસેથી મૂડી લેવાની બાકી</div>
                    </div>
                    {!isPayingThis && (
                      <button 
                        type="button"
                        onClick={() => { setPayingPartnerId(p.id); setPartnerAmount(unpaid.toString()); }}
                        className="w-full sm:w-auto min-h-[36px] text-[11px] font-bold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 px-3 py-1.5 rounded-md transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        + Receive Capital (મૂડી મેળવો)
                      </button>
                    )}
                  </div>
                  <div className="num text-sm font-black text-purple-700">₹{unpaid.toLocaleString('en-IN')}</div>
                  
                  {isPayingThis && (
                    <form onSubmit={(e) => handlePayPartnerPending(e, p.id)} className="flex flex-col gap-3 mt-2 bg-purple-50 p-3 rounded-lg border border-purple-200">
                      <div className="text-[11px] font-bold text-purple-900">
                        Record Capital Received from {p.partnerAccount?.name}
                      </div>
                      <div className="text-[10px] text-purple-600">
                        આ રકમ પેઢીના ગલ્લા અથવા બેંક ખાતામાં જમા થશે. (પાર્ટનરને ચુકવણી નથી)
                      </div>
                      {partnerError && <div className="text-[10px] text-red-600 bg-red-50 p-2 rounded-md">{partnerError}</div>}
                      <div className="flex gap-2 mb-2">
                        <button type="button" onClick={() => { setPartnerPayMode('CASH'); setPartnerSourceAccountId(accounts.find(a => a.type === 'CASH')?.id || ''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${partnerPayMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>💵 Cash Drawer</button>
                        <button type="button" onClick={() => { setPartnerPayMode('BANK'); setPartnerSourceAccountId(''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${partnerPayMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>🏦 Bank Account</button>
                      </div>
                      {partnerPayMode === 'CASH' ? (
                        <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-700 flex items-center gap-1.5">💵 Cash Account (Auto-selected)</div>
                      ) : (
                        <select 
                          required
                          value={partnerSourceAccountId}
                          onChange={(e) => setPartnerSourceAccountId(e.target.value)}
                          className="text-sm p-2 rounded-lg border border-purple-300 bg-white font-medium outline-none focus:ring-4 focus:ring-purple-500/10 focus:border-purple-500"
                        >
                          <option value="">Select Receiving Bank Account...</option>
                          {accounts.filter(a => a.type === 'BANK').map(acc => (
                            <option key={acc.id} value={acc.id}>{acc.name}</option>
                          ))}
                        </select>
                      )}
                      <input 
                        type="text"
                        inputMode="decimal"
                        required
                        value={partnerAmount}
                        onChange={(e) => setPartnerAmount(handleAmountFormat(e.target.value))}
                        className="text-sm p-2 rounded-lg border border-purple-300 bg-white font-bold outline-none focus:ring-4 focus:ring-purple-500/10 focus:border-purple-500"
                        placeholder="Amount Received from Partner"
                      />
                      <div className="flex flex-col gap-2 mt-1">
                        <button type="submit" disabled={isSubmitting} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold py-2.5 rounded-lg transition-colors cursor-pointer">
                          {isSubmitting ? 'Recording...' : 'Confirm Received Capital (મૂડી જમા લો)'}
                        </button>
                        <button type="button" onClick={() => setPayingPartnerId(null)} className="w-full py-2 text-slate-500 hover:text-slate-700 hover:bg-purple-100/50 rounded-lg text-xs font-bold transition-colors cursor-pointer">
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
