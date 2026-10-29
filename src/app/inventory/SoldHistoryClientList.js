'use client';

import { useState } from 'react';
import { CheckCircle2, HandCoins } from 'lucide-react';
import VehicleDetailsModal from './VehicleDetailsModal';
import TransactionReceiptModal from '@/components/TransactionReceiptModal';
import SettleCustomerPendingModal from '@/components/SettleCustomerPendingModal';

export default function SoldHistoryClientList({ sold, accounts = [] }) {
  const [selectedCar, setSelectedCar] = useState(null);
  const [page, setPage] = useState(1);
  const [receiptData, setReceiptData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [settleCar, setSettleCar] = useState(null);
  const ITEMS_PER_PAGE = 50;

  const handleOpenReceipt = (car) => {
    const isLoanAgent = car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type);
    const partyName = car.receivableAccount?.name || car.customerName || 'Direct Customer';
    const phone = car.receivableAccount?.phone || (!isLoanAgent ? car.customerMobile : '') || '';
    const salePrice = Number(car.salePrice || 0);
    const loanAmount = Number(car.salePendingBalance || 0);
    const downPayment = Math.max(0, salePrice - loanAmount);

    setReceiptData({
      accountId: car.receivableAccountId,
      partyName,
      partyType: isLoanAgent ? (car.receivableAccount?.type === 'FINANCIER' ? 'Financier' : 'Loan Agent / DSA') : 'Customer Account',
      phone,
      amount: loanAmount,
      salePrice,
      downPayment,
      customerName: car.customerName,
      customerMobile: car.customerMobile,
      date: car.saleDate || new Date(),
      isLoanBooking: isLoanAgent,
      vehicleInfo: `${car.make} ${car.model}${car.year ? ` (${car.year})` : ''} (${car.registration || 'Unregistered'})`,
      type: 'DEBIT',
      description: `Auto-Entry: Pending Receivable from vehicle sale`
    });
    setShowReceiptModal(true);
  };

  const paginatedData = sold?.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const totalPages = Math.ceil((sold?.length || 0) / ITEMS_PER_PAGE);

  return (
    <div className="w-full pb-2">
      {/* Mobile Card Layout */}
      <div className="flex flex-col gap-4 py-2 md:hidden">
        {paginatedData?.map(car => (
          <div 
            key={car.id} 
            onClick={() => setSelectedCar(car)}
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
                  {car.partnerships && car.partnerships.length > 0 && <span className="text-[8px] uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 px-1 py-0.5 rounded font-bold border border-purple-200 dark:border-purple-800">Partnered</span>}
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
              
              <div className={`shrink-0 font-black text-lg flex flex-col items-end ${car.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                <div className="flex items-center gap-0.5">
                  {car.profit >= 0 ? '+' : '-'} ₹{Math.abs(car.profit).toLocaleString('en-IN')}
                </div>
                <span className="text-[8px] uppercase tracking-wider font-bold opacity-70">Net Profit</span>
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
                              handleOpenReceipt(car);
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
                            setSettleCar(car);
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
            </div>
          </div>
        ))}
        {sold?.length === 0 && <p className="text-slate-500 dark:text-slate-400 text-center py-4 text-sm font-medium">No cars sold yet.</p>}
      </div>

      {/* Desktop Table Layout */}
      <div className="hidden md:block w-full overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm mt-4">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Vehicle</th>
              <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Cost Breakdown</th>
              <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Sale Details</th>
              <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Profit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedData?.map(car => (
              <tr 
                key={car.id} 
                onClick={() => setSelectedCar(car)}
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
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider px-2 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-sm">{car.registration || 'UNREG'}</span>
                    {car.partnerships && car.partnerships.length > 0 && <span className="text-[9px] uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 px-1.5 py-0.5 rounded font-bold border border-purple-200 dark:border-purple-800">Partnered</span>}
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
                              handleOpenReceipt(car);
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
                            setSettleCar(car);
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
                  <div className={`font-black text-xl flex items-center justify-end gap-1 ${car.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                    {car.profit >= 0 && <CheckCircle2 size={16} />} 
                    {car.profit >= 0 ? '+' : '-'} ₹{Math.abs(car.profit).toLocaleString('en-IN')}
                  </div>
                </td>
              </tr>
            ))}
            {sold?.length === 0 && (
              <tr>
                <td colSpan={4} className="py-12 text-center text-slate-500 dark:text-slate-400 font-medium text-sm">
                  No cars sold yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      
      <VehicleDetailsModal 
        car={selectedCar} 
        isOpen={!!selectedCar} 
        onClose={() => setSelectedCar(null)}
        accounts={accounts}
      />

      {showReceiptModal && receiptData && (
        <TransactionReceiptModal
          isOpen={showReceiptModal}
          onClose={() => {
            setShowReceiptModal(false);
            setReceiptData(null);
          }}
          receiptData={receiptData}
        />
      )}

      {settleCar && (
        <SettleCustomerPendingModal
          isOpen={!!settleCar}
          onClose={() => setSettleCar(null)}
          car={settleCar}
          accounts={accounts}
          onSuccess={(res) => {
            settleCar.salePendingBalance = res.newPending;
            if (selectedCar && selectedCar.id === settleCar.id) {
              selectedCar.salePendingBalance = res.newPending;
            }
          }}
        />
      )}
    
      <div className="flex justify-between items-center bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 mt-4 shadow-sm w-full">
        <button 
          onClick={() => setPage(p => Math.max(1, p - 1))}
          disabled={page === 1}
          className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
        >
          Previous
        </button>
        <span className="text-sm font-bold text-slate-500 dark:text-slate-400">
          Page {page} of {totalPages}
        </span>
        <button 
          onClick={() => setPage(p => Math.min(totalPages, p + 1))}
          disabled={page === totalPages || totalPages === 0}
          className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
        >
          Next
        </button>
      </div>
    </div>
  );
}
