// Line Count Verification: ~235 lines (Strictly under 300 lines)
/**
 * Partner Distribution Tracker Component
 * Path: src/app/inventory/vehicle-details/VehiclePartnerDistribution.js
 */

import { CheckCircle2 } from 'lucide-react';
import { handleAmountFormat } from './vehicleModalUtils';

export default function VehiclePartnerDistribution({
  car,
  accounts = [],
  partnerState
}) {
  const {
    payingProfitId,
    setPayingProfitId,
    profitPaymentAmount,
    setProfitPaymentAmount,
    profitSourceAccountId,
    setProfitSourceAccountId,
    profitPayMode,
    setProfitPayMode,
    isFullSettlement,
    setIsFullSettlement,
    profitError,
    handlePayPartnerProfit,
    handleMarkSettled,
    settlingPartnershipId,
    isSubmitting
  } = partnerState;

  if (!car.partnerships || car.partnerships.length === 0) return null;

  return (
    <div className="col-span-2 mt-2 pt-3 border-t border-indigo-800/50">
      <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-2">
        Partner Distribution Tracker
      </div>
      <div className="flex flex-col gap-2">
        {car.partnerships.map((p, i) => {
          const partnerProfit = Math.round((Number(car.profit || 0) * (Number(p.profitSharePercentage) / 100)) * 100) / 100;
          const capitalInvested = Number(p.paidAmount || 0);
          const totalPayout = partnerProfit + capitalInvested;
          
          // Find all payout transactions made to this partner
          const partnerPayouts = (car.profitPayouts || []).filter(t => {
            if (p.partnerAccount?.name && t.description?.includes(p.partnerAccount.name)) return true;
            if (car.partnerships.length === 1 && (t.description?.includes('Paid Full Settlement') || t.description?.includes('Settlement'))) return true;
            return false;
          });

          // Partner capital payments (e.g. AFEEL KOTAK MAHINDRA BANK Payment ₹1,80,500)
          const partnerCapitalPayments = (car.partnerTransactions || []).filter(tx => 
            p.partnerAccount?.name && tx.description?.includes(p.partnerAccount.name)
          );

          // All payments made for this partner
          const partnerAllPayments = [
            ...partnerCapitalPayments.map(t => ({
              id: t.id,
              accountName: t.accountName || t.transactionMode,
              amount: t.amount,
              date: t.date,
              isCapital: true
            })),
            ...partnerPayouts.map(t => ({
              id: t.id,
              accountName: t.accountName || t.transactionMode || 'Payment',
              amount: t.amount,
              date: t.date,
              isCapital: false
            }))
          ];

          const actualPaid = partnerPayouts.reduce((sum, t) => sum + Number(t.amount || 0), 0);
          const hasFullSettlementTx = partnerPayouts.some(t => 
            t.description?.includes('Full Settlement') || 
            t.description?.includes('Paid Full Settlement')
          );
          const isFullySettled = p.isSettled || hasFullSettlementTx || (actualPaid >= totalPayout && totalPayout > 0);
          const remainingDue = isFullySettled ? 0 : Math.max(0, Math.round((totalPayout - actualPaid) * 100) / 100);
          const isPartiallySettled = actualPaid > 0 && !isFullySettled;
          const isPayingThis = payingProfitId === p.id;
          
          return (
            <div key={i} className="flex flex-col gap-2 bg-indigo-900/50 p-3 rounded-lg border border-indigo-800/30">
              <div className="flex justify-between items-start text-xs">
                <div>
                  <span className="font-bold text-indigo-200">{p.partnerAccount?.name}</span>
                  <span className="text-indigo-400 ml-1">({Number(p.profitSharePercentage)}%)</span>
                </div>
                <div className="text-right flex flex-col items-end gap-1">
                  <span className="font-bold text-purple-300 text-sm">₹{totalPayout.toLocaleString('en-IN')}</span>
                  <span className="text-[9px] text-indigo-400 font-medium">
                    (₹{capitalInvested.toLocaleString('en-IN')} Capital + ₹{partnerProfit.toLocaleString('en-IN')} Profit)
                  </span>
                  <div className="mt-1 flex flex-wrap items-center justify-end gap-1.5">
                    {isFullySettled ? (
                      <span className="text-[9px] font-bold text-emerald-400/90 bg-emerald-400/10 px-2 py-0.5 rounded-sm uppercase tracking-widest flex items-center gap-1">
                        <CheckCircle2 size={11} /> Fully Paid ₹{actualPaid.toLocaleString('en-IN')}
                      </span>
                    ) : isPartiallySettled ? (
                      <>
                        <span className="text-[9px] font-bold text-emerald-400/90 bg-emerald-400/10 px-1.5 py-0.5 rounded-sm uppercase tracking-wider">
                          Paid ₹{actualPaid.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[9px] font-bold text-amber-300 bg-amber-400/15 px-1.5 py-0.5 rounded-sm uppercase tracking-wider">
                          Pending ₹{remainingDue.toLocaleString('en-IN')}
                        </span>
                      </>
                    ) : null}

                    {!isPayingThis && (
                      <div className="flex items-center gap-1">
                        <button 
                          type="button"
                          onClick={() => {
                            setPayingProfitId(p.id);
                            setProfitPaymentAmount(remainingDue > 0 ? remainingDue.toString() : '');
                            setIsFullSettlement(isFullySettled);
                          }}
                          className="text-[9px] font-bold text-white bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 rounded-sm uppercase tracking-wider transition-colors shadow-sm cursor-pointer"
                        >
                          Pay Settlement
                        </button>
                        {!isFullySettled && (
                          <button 
                            type="button"
                            onClick={() => handleMarkSettled(p.id)}
                            disabled={settlingPartnershipId === p.id}
                            className="text-[9px] font-bold text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-700/50 px-2 py-1 rounded-sm transition-colors cursor-pointer"
                            title="Mark as fully settled with no further balance due"
                          >
                            {settlingPartnershipId === p.id ? '...' : '✓ Settle in Full'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Payout Installments History */}
              {partnerAllPayments.length > 0 && (
                <div className="mt-1 pt-1.5 border-t border-indigo-800/40 flex flex-col gap-1">
                  <span className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider">Payments Made ({partnerAllPayments.length}):</span>
                  <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-1">
                    {partnerAllPayments.map((pt, pIdx) => (
                      <div key={pt.id || pIdx} className="flex justify-between items-center text-[10px] text-indigo-200 bg-indigo-950/60 px-2 py-1 rounded border border-indigo-800/30">
                        <span className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full ${pt.isCapital ? 'bg-purple-400' : 'bg-emerald-400'}`}></span>
                          <span className="font-medium">
                            {pt.accountName || pt.transactionMode || 'Payment'}
                            {pt.isCapital ? ' Payment' : ''}
                          </span>
                          {pt.date && (
                            <span className="text-indigo-400 text-[9px]">
                              • {new Date(pt.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                        </span>
                        <span className="font-bold text-emerald-300 font-mono">₹{Number(pt.amount).toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isPayingThis && (
                <form onSubmit={(e) => handlePayPartnerProfit(e, p.id, remainingDue)} className="mt-1 pt-2 border-t border-indigo-800/50 flex flex-col gap-2">
                  {profitError && <div className="text-[10px] text-red-400 bg-red-400/10 p-1.5 rounded-md">{profitError}</div>}
                  <div className="flex gap-1 mb-1">
                    <button type="button" onClick={() => { setProfitPayMode('CASH'); setProfitSourceAccountId(accounts.find(a => a.type === 'CASH')?.id || ''); }} className={`flex-1 py-1 rounded-md text-[9px] font-bold border transition-all ${profitPayMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-indigo-800/50 text-indigo-300 border-indigo-700 hover:bg-indigo-800'}`}>💵 Cash</button>
                    <button type="button" onClick={() => { setProfitPayMode('BANK'); setProfitSourceAccountId(''); }} className={`flex-1 py-1 rounded-md text-[9px] font-bold border transition-all ${profitPayMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600' : 'bg-indigo-800/50 text-indigo-300 border-indigo-700 hover:bg-indigo-800'}`}>🏦 Bank</button>
                  </div>
                  {profitPayMode === 'CASH' ? (
                    <>
                      <div className="text-xs p-1.5 rounded-md bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-bold">💵 Cash (Auto-selected)</div>
                      <input type="hidden" value={accounts.find(a => a.type === 'CASH')?.id || ''} />
                    </>
                  ) : (
                    <select 
                      required
                      value={profitSourceAccountId}
                      onChange={(e) => setProfitSourceAccountId(e.target.value)}
                      className="text-xs p-1.5 rounded-md border border-indigo-700 bg-indigo-800/50 text-indigo-100 font-medium outline-none focus:ring-2 focus:ring-indigo-500/50"
                    >
                      <option value="">Select Bank Account...</option>
                      {accounts.filter(a => a.type === 'BANK').map(acc => (
                        <option key={acc.id} value={acc.id}>{acc.name}</option>
                      ))}
                    </select>
                  )}
                  <div>
                    <div className="flex items-center gap-2 mb-2 bg-indigo-950/60 p-1.5 rounded border border-indigo-800/40">
                      <input 
                        type="checkbox"
                        id={`fullSettle-${p.id}`}
                        checked={isFullSettlement}
                        onChange={(e) => setIsFullSettlement(e.target.checked)}
                        className="rounded text-emerald-500 focus:ring-0 cursor-pointer"
                      />
                      <label htmlFor={`fullSettle-${p.id}`} className="text-[10px] text-indigo-200 font-medium cursor-pointer select-none">
                        Full & Final Settlement (આખરી પતાવટ)
                      </label>
                    </div>
                    <label className="text-[10px] text-indigo-300 font-medium mb-1 block">
                      Payment Amount (₹) {remainingDue > 0 ? `— Pending: ₹${remainingDue.toLocaleString('en-IN')}` : ''}
                    </label>
                    <input 
                      type="text"
                      inputMode="decimal"
                      required
                      value={profitPaymentAmount}
                      onChange={(e) => setProfitPaymentAmount(handleAmountFormat(e.target.value))}
                      className="w-full text-xs p-1.5 rounded-md border border-indigo-700 bg-indigo-800/50 text-indigo-100 font-bold outline-none focus:ring-2 focus:ring-indigo-500/50"
                      placeholder={remainingDue > 0 ? `Max: ${remainingDue}` : "Enter payment amount"}
                    />
                  </div>
                  {(() => {
                    const amt = parseFloat((profitPaymentAmount || '0').replace(/,/g, ''));
                    if (!isNaN(amt) && amt > 0) {
                      const remainingAfter = Math.max(0, Math.round(((remainingDue > 0 ? remainingDue : 0) - amt) * 100) / 100);
                      return (
                        <div className="text-[10px] text-indigo-200 bg-indigo-950/70 p-2 rounded-md border border-indigo-800 flex justify-between items-center">
                          <span>Paying: <strong className="text-emerald-400 font-bold">₹{amt.toLocaleString('en-IN')}</strong></span>
                          {remainingDue > 0 && (
                            <span>Pending After: <strong className={remainingAfter > 0 ? "text-amber-400 font-bold" : "text-emerald-400 font-bold"}>₹{remainingAfter.toLocaleString('en-IN')}</strong></span>
                          )}
                        </div>
                      );
                    }
                    return null;
                  })()}
                  <div className="flex gap-2">
                    <button type="submit" disabled={isSubmitting} className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white text-[10px] uppercase tracking-wider font-bold py-1.5 rounded-md transition-colors cursor-pointer">
                      {isSubmitting ? '...' : 'Confirm Payment'}
                    </button>
                    <button type="button" onClick={() => { setPayingProfitId(null); setProfitPaymentAmount(''); }} className="flex-1 bg-indigo-800 hover:bg-indigo-700 text-indigo-200 text-[10px] uppercase tracking-wider font-bold py-1.5 rounded-md transition-colors cursor-pointer">
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
