'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { History, ChevronLeft, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import SoldVehicleMobileCard from './sold-history/SoldVehicleMobileCard';
import SoldVehicleTableRow from './sold-history/SoldVehicleTableRow';
import { generateVehicleAgreement } from '@/actions/agreements';
import { EmptyState } from '@/components/ui';

const VehicleDetailsModal = dynamic(() => import('./VehicleDetailsModal'), { ssr: false });
const TransactionReceiptModal = dynamic(() => import('@/components/TransactionReceiptModal'), { ssr: false });
const SettleCustomerPendingModal = dynamic(() => import('@/components/SettleCustomerPendingModal'), { ssr: false });
const AgreementPreviewModal = dynamic(() => import('./AgreementPreviewModal'), { ssr: false });

export default function SoldHistoryClientList({ sold, accounts = [], embedded = false }) {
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
    const isLoanAgent =
      car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type);
    const partyName = car.receivableAccount?.name || car.customerName || 'Direct Customer';
    const phone = car.receivableAccount?.phone || (!isLoanAgent ? car.customerMobile : '') || '';
    const salePrice = Number(car.salePrice || 0);
    const loanAmount = Number(car.salePendingBalance || 0);
    const downPayment = Math.max(0, salePrice - loanAmount);

    setReceiptData({
      accountId: car.receivableAccountId,
      partyName,
      partyType: isLoanAgent
        ? car.receivableAccount?.type === 'FINANCIER'
          ? 'Financier'
          : 'Loan Agent / DSA'
        : 'Customer Account',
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
      description: 'Auto-Entry: Pending Receivable from vehicle sale',
    });
    setShowReceiptModal(true);
  };

  const totalItems = sold?.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  const startIdx = (page - 1) * ITEMS_PER_PAGE;
  const paginatedData = sold?.slice(startIdx, startIdx + ITEMS_PER_PAGE) || [];

  return (
    <div className="w-full">
      {totalItems === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={History}
            title="No sales recorded yet"
            description="Sold vehicles for the selected month will appear here."
          />
        </div>
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className={`flex flex-col gap-3 md:hidden ${embedded ? 'p-3.5' : 'py-2'}`}>
            {paginatedData.map((car) => (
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
          </div>

          {/* Desktop 6-Column Clean Table */}
          <div
            className={`hidden md:block w-full overflow-x-auto ${
              embedded
                ? ''
                : 'bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl shadow-[var(--erp-shadow-card)] mt-4'
            }`}
          >
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--erp-surface-subtle)]/60 border-b border-[var(--erp-border)]">
                  <th className="py-3 px-4 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider whitespace-nowrap">
                    Vehicle
                  </th>
                  <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider whitespace-nowrap">
                    Buyer &amp; Date
                  </th>
                  <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                    Cost / Sale
                  </th>
                  <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                    Pending Balance
                  </th>
                  <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                    Agreement
                  </th>
                  <th className="py-3 px-4 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                    Firm Profit
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--erp-border)]">
                {paginatedData.map((car) => (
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
              </tbody>
            </table>
          </div>

          {/* Harmonized Pagination Bar */}
          {totalItems > ITEMS_PER_PAGE && (
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/35">
              <span className="num text-xs text-[var(--erp-text-muted)] font-medium">
                Showing {startIdx + 1}–{Math.min(startIdx + ITEMS_PER_PAGE, totalItems)} of {totalItems}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] text-xs font-semibold text-[var(--erp-text-secondary)] hover:bg-[var(--erp-surface-subtle)] disabled:opacity-45 cursor-pointer transition-colors"
                >
                  <ChevronLeft size={13} />
                  <span>Prev</span>
                </button>
                <span className="num text-xs font-semibold text-[var(--erp-text-primary)] px-2">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] text-xs font-semibold text-[var(--erp-text-secondary)] hover:bg-[var(--erp-surface-subtle)] disabled:opacity-45 cursor-pointer transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>
          )}
        </>
      )}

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
            const targetId = settleCar.id;
            setSettleCar((prev) =>
              prev ? { ...prev, salePendingBalance: res.newPending } : prev
            );
            setSelectedCar((prev) =>
              prev && prev.id === targetId
                ? { ...prev, salePendingBalance: res.newPending }
                : prev
            );
            router.refresh();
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
    </div>
  );
}
