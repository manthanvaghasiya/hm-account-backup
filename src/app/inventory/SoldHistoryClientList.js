// Line Count Verification: ~135 lines (Strictly under 300 lines)
/**
 * Sold History Client List Component
 * Path: src/app/inventory/SoldHistoryClientList.js
 */

'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import SoldVehicleMobileCard from './sold-history/SoldVehicleMobileCard';
import SoldVehicleTableRow from './sold-history/SoldVehicleTableRow';
import { generateVehicleAgreement } from '@/actions/agreements';

const VehicleDetailsModal = dynamic(() => import('./VehicleDetailsModal'), { ssr: false });
const TransactionReceiptModal = dynamic(() => import('@/components/TransactionReceiptModal'), { ssr: false });
const SettleCustomerPendingModal = dynamic(() => import('@/components/SettleCustomerPendingModal'), { ssr: false });
const AgreementPreviewModal = dynamic(() => import('./AgreementPreviewModal'), { ssr: false });

export default function SoldHistoryClientList({ sold, accounts = [] }) {
  const router = useRouter();
  const [selectedCar, setSelectedCar] = useState(null);
  const [page, setPage] = useState(1);
  const [receiptData, setReceiptData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [settleCar, setSettleCar] = useState(null);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [previewVehicleLabel, setPreviewVehicleLabel] = useState('');
  const [loadingAgreementCarId, setLoadingAgreementCarId] = useState(null);
  const ITEMS_PER_PAGE = 50;

  const handleOpenAgreement = async (car) => {
    const existingSaleAgr = Array.isArray(car?.agreements)
      ? car.agreements.find((a) => a.agreementType === 'SALE') || car.agreements[0]
      : null;
    const vLabel = `${car.make} ${car.model} (${car.registration || 'UNREG'})`;
    if (existingSaleAgr) {
      setPreviewVehicleLabel(vLabel);
      setPreviewAgreement(existingSaleAgr);
      return;
    }
    setLoadingAgreementCarId(car.id);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: car.id,
        agreementType: 'SALE',
        checklistDocs: Array.isArray(car.receivedDocs) ? car.receivedDocs : [],
      });
      if (res?.success && res.agreement) {
        setPreviewVehicleLabel(vLabel);
        setPreviewAgreement(res.agreement);
        router.refresh();
      } else {
        toast.error(res?.error || 'Could not generate Sale Agreement');
      }
    } finally {
      setLoadingAgreementCarId(null);
    }
  };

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
          <SoldVehicleMobileCard
            key={car.id}
            car={car}
            onSelectCar={setSelectedCar}
            onOpenReceipt={handleOpenReceipt}
            onSettleCar={setSettleCar}
            onOpenAgreement={handleOpenAgreement}
            isLoadingAgreement={loadingAgreementCarId === car.id}
          />
        ))}
        {sold?.length === 0 && (
          <p className="text-slate-500 dark:text-slate-400 text-center py-4 text-sm font-medium">No cars sold yet.</p>
        )}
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
              <SoldVehicleTableRow
                key={car.id}
                car={car}
                onSelectCar={setSelectedCar}
                onOpenReceipt={handleOpenReceipt}
                onSettleCar={setSettleCar}
                onOpenAgreement={handleOpenAgreement}
                isLoadingAgreement={loadingAgreementCarId === car.id}
              />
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

      <AgreementPreviewModal
        isOpen={Boolean(previewAgreement)}
        onClose={() => setPreviewAgreement(null)}
        agreement={previewAgreement}
        vehicleLabel={previewVehicleLabel}
        onAgreementUpdated={(updated) => {
          setPreviewAgreement(updated);
          router.refresh();
        }}
      />
    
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
