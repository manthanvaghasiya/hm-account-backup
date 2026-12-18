// Line Count Verification: ~120 lines (Strictly under 300 lines)
/**
 * Sold Vehicle Table Row Component (Desktop View)
 * Path: src/app/inventory/sold-history/SoldVehicleTableRow.js
 */

import { CheckCircle2, HandCoins, Printer, Loader2 } from 'lucide-react';

export default function SoldVehicleTableRow({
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
    <tr 
      onClick={() => onSelectCar(car)}
      className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
    >
      <td className="py-4 px-6 align-top">
        <h4 className="m-0 mb-1 font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <span>{car.make} {car.model}</span>
          {car.year ? (
            <span className="text-indigo-600 dark:text-indigo-400 font-bold text-xs bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/60">
              ({car.year})
            </span>
          ) : null}
          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider px-2 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-sm">
            {car.registration || 'UNREG'}
          </span>
          {hasPartner && (
            <span className="text-[9px] uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 px-1.5 py-0.5 rounded font-bold border border-purple-200 dark:border-purple-800">
              Partnered
            </span>
          )}
          <span className={`text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded font-bold border ${isDealerSale ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'}`}>
            {isDealerSale ? 'DEALER' : 'CUSTOMER'}
          </span>
          <span className={`text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded font-bold border ${isSaleSigned ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' : saleAgr?.status === 'PENDING_SIGN' ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>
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
        <div className="flex flex-wrap items-center gap-2 mt-1">
          {(car.customerName || car.customerMobile) && (
            <div className="text-[12px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-2">
              {car.customerName && <span className="capitalize">{car.customerName}</span>}
              {car.customerName && car.customerMobile && <span className="text-slate-300 dark:text-slate-600">|</span>}
              {car.customerMobile && <span>{car.customerMobile}</span>}
            </div>
          )}
          {car.salePendingBalance > 0 && (
            <div className="inline-flex items-center flex-wrap gap-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/50 dark:border-amber-800/40 px-2.5 py-1 rounded-lg max-w-full">
              <span>
                {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) ? 'Loan Agent Pay' : 'Pending Amount'}: ₹{car.salePendingBalance.toLocaleString('en-IN')} {car.receivableAccount ? `(${car.receivableAccount.name})` : ''}
              </span>
              {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenReceipt(car);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-[10px] font-bold shadow-xs transition-all ml-1"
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
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 active:scale-95 text-white text-[10px] font-bold shadow-xs transition-all ml-1 cursor-pointer"
                title="Settle Pending Amount"
              >
                <HandCoins size={11} />
                <span>Settle</span>
              </button>
            </div>
          )}
          {(!car.isLegacy && car.purchasePendingBalance > 0) && (
            <div className="text-[10px] font-bold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200/50 dark:border-red-900/40 px-2 py-0.5 rounded w-max">
              Pending Pay: ₹{car.purchasePendingBalance.toLocaleString('en-IN')}
              {car.payableAccount && ` (${car.payableAccount.name})`}
            </div>
          )}
          {onOpenAgreement && (
            <button
              type="button"
              disabled={isLoadingAgreement}
              onClick={(e) => {
                e.stopPropagation();
                onOpenAgreement(car);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-60"
              title="View or Print Sale Agreement PDF"
            >
              {isLoadingAgreement ? <Loader2 size={10} className="animate-spin" /> : <Printer size={10} />}
              <span>{saleAgr ? 'View / Re-print' : 'Generate PDF'}</span>
            </button>
          )}
        </div>
      </td>
      <td className="py-4 px-6 align-top text-right text-sm">
        <div className="font-bold text-slate-700 dark:text-slate-300 mb-1">Total: ₹{car.totalCost.toLocaleString('en-IN')}</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          <div>Bought: ₹{car.purchasePrice.toLocaleString('en-IN')}</div>
          <div>Repairs: ₹{car.totalExpenses.toLocaleString('en-IN')}</div>
        </div>
      </td>
      <td className="py-4 px-6 align-top text-right text-sm">
        <div className="font-bold text-slate-900 dark:text-slate-100 mb-1">₹{car.salePrice.toLocaleString('en-IN')}</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          {car.saleDate ? new Date(car.saleDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}
        </div>
      </td>
      <td className="py-4 px-6 align-top text-right">
        <div>
          <div className={`font-black text-xl flex items-center justify-end gap-1 ${displayProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
            {displayProfit >= 0 && <CheckCircle2 size={16} />} 
            {displayProfit >= 0 ? '+' : '-'} ₹{Math.abs(displayProfit).toLocaleString('en-IN')}
          </div>
          {hasPartner && car.partnerProfitShare > 0 && (
            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold mt-0.5">
              Firm Net (Partner: -₹{car.partnerProfitShare.toLocaleString('en-IN')})
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}
