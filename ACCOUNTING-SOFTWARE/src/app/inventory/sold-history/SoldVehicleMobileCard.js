// Line Count Verification: ~125 lines (Strictly under 300 lines)
/**
 * Sold Vehicle Mobile Card Component
 * Path: src/app/inventory/sold-history/SoldVehicleMobileCard.js
 */

import { HandCoins, Printer, Loader2 } from 'lucide-react';

export default function SoldVehicleMobileCard({
  car,
  onSelectCar,
  onOpenReceipt,
  onSettleCar,
  onOpenAgreement,
  isLoadingAgreement = false
}) {
  const displayProfit = (car.firmNetProfit !== undefined && car.firmNetProfit !== null) 
    ? car.firmNetProfit 
    : ((Number(car.salePrice || 0) - Number(car.purchasePrice || 0)) - (car.partnerProfitShare || 0));
  const hasPartner = car.partnerships && car.partnerships.length > 0;
  const isDealerSale = car.salePartyType === 'DEALER';
  const saleAgr = Array.isArray(car.agreements)
    ? car.agreements.find((a) => a.agreementType === 'SALE') || null
    : null;
  const isSaleSigned = saleAgr && ['COMPLETED', 'OFFLINE_SIGNED'].includes(saleAgr.status);

  return (
    <div 
      onClick={() => onSelectCar(car)}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm flex flex-col gap-2 cursor-pointer interactive-card"
    >
      <div className="flex justify-between items-start">
        <div className="pr-2">
          <h4 className="m-0 font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
            <span>{car.make} {car.model}</span>
            {car.year ? (
              <span className="text-indigo-600 dark:text-indigo-400 font-bold text-[12px] bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/60">
                ({car.year})
              </span>
            ) : null}
            <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-sm">
              {car.registration || 'UNREG'}
            </span>
            {hasPartner && (
              <span className="text-[8px] uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 px-1 py-0.5 rounded font-bold border border-purple-200 dark:border-purple-800">
                Partnered
              </span>
            )}
            <span className={`text-[8px] uppercase tracking-wider px-1 py-0.5 rounded font-bold border ${isDealerSale ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'}`}>
              {isDealerSale ? 'DEALER' : 'CUSTOMER'}
            </span>
            <span className={`text-[8px] uppercase tracking-wider px-1 py-0.5 rounded font-bold border ${isSaleSigned ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' : saleAgr?.status === 'PENDING_SIGN' ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>
              {saleAgr
                ? saleAgr.status === 'COMPLETED'
                  ? 'Signed'
                  : saleAgr.status === 'OFFLINE_SIGNED'
                  ? 'Offline Signed'
                  : saleAgr.status === 'PENDING_SIGN'
                  ? 'Pending e-Sign'
                  : saleAgr.status.replace('_', ' ')
                : isDealerSale
                ? 'No OTP'
                : 'Pending e-Sign'}
            </span>
          </h4>
          <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1 uppercase tracking-wider flex flex-col gap-0.5">
            <div>
              {car.saleDate ? new Date(car.saleDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Unknown'}
            </div>
            {(car.customerName || car.customerMobile) && (
              <div className="normal-case text-slate-400 dark:text-slate-500 mt-0.5">
                {car.customerName && <span className="capitalize">{car.customerName}</span>}
                {car.customerName && car.customerMobile && <span> - </span>}
                {car.customerMobile && <span>{car.customerMobile}</span>}
              </div>
            )}
          </div>
        </div>
        
        <div className={`shrink-0 font-black text-lg flex flex-col items-end ${displayProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
          <div className="flex items-center gap-0.5">
            {displayProfit >= 0 ? '+' : '-'} ₹{Math.abs(displayProfit).toLocaleString('en-IN')}
          </div>
          <span className="text-[8px] uppercase tracking-wider font-bold opacity-70">
            {hasPartner ? 'Firm Net Profit' : 'Net Profit'}
          </span>
          {hasPartner && car.partnerProfitShare > 0 && (
            <span className="text-[8px] text-purple-600 dark:text-purple-400 font-semibold">
              Partner: -₹{car.partnerProfitShare.toLocaleString('en-IN')}
            </span>
          )}
        </div>
      </div>
      
      <div className="grid grid-cols-2 gap-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 mt-1">
        <div className="col-span-2 bg-slate-50 dark:bg-slate-800/60 rounded-lg p-1.5 border border-slate-100 dark:border-slate-800">
          <div className="flex justify-between items-end mb-1">
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Sale Amount</span>
            <span className="font-black text-slate-900 dark:text-slate-100 text-sm">₹{car.salePrice.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between mt-1">
            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500">Total Cost: ₹{car.totalCost.toLocaleString('en-IN')}</span>
          </div>
        </div>

        {(car.salePendingBalance > 0 || (!car.isLegacy && car.purchasePendingBalance > 0)) && (
          <div className="col-span-2 flex flex-col gap-1 mt-1">
            {car.salePendingBalance > 0 && (
              <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400 flex flex-wrap items-center justify-between gap-2 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-lg border border-amber-200/50 dark:border-amber-800/40">
                <div className="flex items-center gap-1">
                  <span>{car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) ? 'Loan Agent Pay' : 'Pending Amount'}:</span>
                  <span>₹{car.salePendingBalance.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenReceipt(car);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-[10px] font-bold shadow-xs transition-all"
                      title="Send WhatsApp Loan File Voucher"
                    >
                      <span>🟢</span>
                      <span>WhatsApp DSA</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSettleCar(car);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 active:scale-95 text-white text-[10px] font-bold shadow-xs transition-all cursor-pointer"
                    title="Settle Pending Amount"
                  >
                    <HandCoins size={11} />
                    <span>Settle</span>
                  </button>
                </div>
              </div>
            )}
            {(!car.isLegacy && car.purchasePendingBalance > 0) && (
              <div className="text-[10px] font-bold text-red-700 dark:text-red-400 flex items-center justify-between bg-red-50 dark:bg-red-950/40 border border-red-200/50 dark:border-red-900/40 px-2 py-1 rounded">
                <span>Pending Pay</span>
                <span>₹{car.purchasePendingBalance.toLocaleString('en-IN')}</span>
              </div>
            )}
          </div>
        )}

        {onOpenAgreement && (
          <div className="col-span-2 pt-1">
            <button
              type="button"
              disabled={isLoadingAgreement}
              onClick={(e) => {
                e.stopPropagation();
                onOpenAgreement(car);
              }}
              className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
            >
              {isLoadingAgreement ? <Loader2 size={12} className="animate-spin" /> : <Printer size={12} />}
              <span>{saleAgr ? 'View / Re-print Agreement' : 'Generate Sale PDF'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
