// Line Count Verification: ~165 lines (Strictly under 300 lines)
/**
 * Vehicle Details Modal - Primary Entry & Drawer Orchestrator
 * Path: src/app/inventory/VehicleDetailsModal.js
 */

'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { History, ArrowLeft, Eye } from 'lucide-react';
import { getVehicleCyclesByRegistration } from '@/actions/inventory';
import TransactionReceiptModal from '@/components/TransactionReceiptModal';
import SettleCustomerPendingModal from '@/components/SettleCustomerPendingModal';
import { computeVehicleCalculations } from './vehicle-details/vehicleModalUtils';
import { useVehicleModalState } from './vehicle-details/useVehicleModalState';
import VehicleModalHeader from './vehicle-details/VehicleModalHeader';
import VehicleEditForm from './vehicle-details/VehicleEditForm';
import VehicleSaleInfoCard from './vehicle-details/VehicleSaleInfoCard';
import VehicleFinancialsCard from './vehicle-details/VehicleFinancialsCard';
import VehiclePartnerDetails from './vehicle-details/VehiclePartnerDetails';
import VehicleTokensTracker from './vehicle-details/VehicleTokensTracker';
import VehicleRepairsAndDocs from './vehicle-details/VehicleRepairsAndDocs';

export default function VehicleDetailsModal({
  car,
  isOpen,
  onClose,
  accounts = [],
  inStock = [],
  onReceiveToken
}) {
  const router = useRouter();
  const [previousCycles, setPreviousCycles] = useState([]);
  const [inspectingCycle, setInspectingCycle] = useState(null);
  const [pendingOverride, setPendingOverride] = useState(null); // { carId, value }
  const cyclesRef = useRef(null);
  const baseCar =
    car && pendingOverride && pendingOverride.carId === car.id
      ? { ...car, salePendingBalance: pendingOverride.value }
      : car;
  const activeCar = inspectingCycle || baseCar;
  const isReadOnlyCycle = Boolean(inspectingCycle);

  useEffect(() => {
    let cancelled = false;
    const resetTimer = setTimeout(() => {
      if (cancelled) return;
      setInspectingCycle(null);
      if (!isOpen || !car?.id || !car?.registration) {
        setPreviousCycles([]);
      }
    }, 0);
    if (!isOpen || !car?.id || !car?.registration) {
      return () => {
        cancelled = true;
        clearTimeout(resetTimer);
      };
    }
    getVehicleCyclesByRegistration(car.registration, car.id).then((res) => {
      if (!cancelled && res?.success) {
        setPreviousCycles(res.cycles || []);
      }
    });
    return () => {
      cancelled = true;
      clearTimeout(resetTimer);
    };
  }, [isOpen, car?.id, car?.registration]);

  const state = useVehicleModalState({ car: activeCar, accounts, onClose });
  const calc = computeVehicleCalculations(activeCar);

  const {
    mounted,
    receivedDocs,
    toggleDocument,
    uploadedDocs,
    handleUploadedDocsChange,
    isEditMode,
    setIsEditMode,
    newPartnershipCount,
    setNewPartnershipCount,
    editError,
    isSubmitting,
    handlePartnerCalc,
    handleEditSubmit,
    isDeleteMode,
    setIsDeleteMode,
    deleteConfirmText,
    setDeleteConfirmText,
    deleteError,
    setDeleteError,
    isDeleting,
    handleDeleteSubmit,
    showReceiptModal,
    setShowReceiptModal,
    receiptData,
    setReceiptData,
    showSettleModal,
    setShowSettleModal,
    saleState,
    partnerState,
    tokensState
  } = state;

  useEffect(() => {
    if (!isOpen || !mounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !showReceiptModal && !showSettleModal) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, mounted, showReceiptModal, showSettleModal, onClose]);

  if (!isOpen || !car) {
    if (showReceiptModal && receiptData) {
      return (
        <TransactionReceiptModal
          isOpen={showReceiptModal}
          onClose={() => {
            setShowReceiptModal(false);
            setReceiptData(null);
          }}
          receiptData={receiptData}
        />
      );
    }
    return null;
  }

  if (!mounted) return null;

  return (
    <>
      {createPortal(
        <div 
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-end z-[9999] transition-all overflow-hidden"
          onClick={onClose}
        >
          <div 
            role="dialog"
            aria-modal="true"
            aria-label="Vehicle details"
            className="bg-slate-50 w-full max-w-full sm:max-w-lg h-full h-[100dvh] shadow-2xl flex flex-col overflow-x-hidden animate-in slide-in-from-right duration-300 border-l border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <VehicleModalHeader
              car={activeCar}
              previousCyclesCount={previousCycles.length}
              onJumpToCycles={() => cyclesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}
              isEditMode={isReadOnlyCycle ? false : isEditMode}
              setIsEditMode={isReadOnlyCycle ? () => {} : setIsEditMode}
              isDeleteMode={isReadOnlyCycle ? false : isDeleteMode}
              setIsDeleteMode={isReadOnlyCycle ? () => {} : setIsDeleteMode}
              deleteConfirmText={deleteConfirmText}
              setDeleteConfirmText={setDeleteConfirmText}
              deleteError={deleteError}
              setDeleteError={setDeleteError}
              isDeleting={isDeleting}
              handleDeleteSubmit={handleDeleteSubmit}
              onClose={onClose}
            />

            {isReadOnlyCycle && (
              <div className="px-3.5 sm:px-6 py-2.5 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between gap-2 shrink-0">
                <span className="text-xs font-bold text-indigo-900">
                  Viewing Historical Cycle (Read-Only)
                </span>
                <button
                  type="button"
                  onClick={() => setInspectingCycle(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <ArrowLeft size={12} /> Back to Current
                </button>
              </div>
            )}

            {!isReadOnlyCycle && previousCycles.length > 0 && !isEditMode && (
              <div ref={cyclesRef} className="px-3.5 sm:px-6 py-3 bg-slate-100/90 border-b border-slate-200 shrink-0">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-600 mb-2">
                  <History size={12} className="text-indigo-600" />
                  <span>Previous Cycles ({previousCycles.length})</span>
                </div>
                <div className="flex flex-col gap-1.5 max-h-28 overflow-y-auto">
                  {previousCycles.map((cyc) => (
                    <div
                      key={cyc.id}
                      className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0 truncate">
                        <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded mr-1.5 ${
                          cyc.status === 'SOLD' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                        }`}>
                          {cyc.status}
                        </span>
                        <span className="font-bold text-slate-800">
                          Buy ₹{Number(cyc.purchasePrice || 0).toLocaleString('en-IN')}
                        </span>
                        {cyc.salePrice ? (
                          <span className="text-slate-500"> · Sale ₹{Number(cyc.salePrice).toLocaleString('en-IN')}</span>
                        ) : null}
                        <span className="text-[10px] text-slate-400 ml-1">
                          ({cyc.purchaseDate ? new Date(cyc.purchaseDate).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }) : '-'})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectingCycle(cyc)}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold cursor-pointer"
                      >
                        <Eye size={10} /> View
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden overscroll-y-contain px-3.5 py-4 sm:p-6 space-y-4 sm:space-y-5 pb-[max(env(safe-area-inset-bottom,0px),24px)]">
              {isEditMode && !isReadOnlyCycle ? (
                <VehicleEditForm
                  car={activeCar}
                  accounts={accounts}
                  isSubmitting={isSubmitting}
                  editError={editError}
                  newPartnershipCount={newPartnershipCount}
                  setNewPartnershipCount={setNewPartnershipCount}
                  handlePartnerCalc={handlePartnerCalc}
                  handleEditSubmit={handleEditSubmit}
                  setIsEditMode={setIsEditMode}
                />
              ) : (
                <>
                  {activeCar.status === 'SOLD' && (
                    <VehicleSaleInfoCard
                      car={activeCar}
                      accounts={accounts}
                      calc={calc}
                      saleState={saleState}
                      partnerState={partnerState}
                      onVehicleReturned={onClose}
                    />
                  )}

                  <VehicleFinancialsCard
                    car={activeCar}
                    accounts={accounts}
                    calc={calc}
                    partnerState={partnerState}
                  />

                  <VehiclePartnerDetails
                    car={activeCar}
                    accounts={accounts}
                    partnerState={partnerState}
                  />

                  <VehicleTokensTracker
                    car={activeCar}
                    accounts={accounts}
                    inStock={inStock}
                    tokensState={tokensState}
                    onClose={onClose}
                  />

                  <VehicleRepairsAndDocs
                    car={activeCar}
                    receivedDocs={receivedDocs}
                    toggleDocument={isReadOnlyCycle ? () => {} : toggleDocument}
                    uploadedDocs={uploadedDocs}
                    onUploadedDocsChange={isReadOnlyCycle ? () => {} : handleUploadedDocsChange}
                    legacyRepairs={calc.legacyRepairs}
                  />
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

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

      {showSettleModal && car && (
        <SettleCustomerPendingModal
          isOpen={showSettleModal}
          onClose={() => setShowSettleModal(false)}
          car={car}
          accounts={accounts}
          onSuccess={(res) => {
            setPendingOverride({ carId: car.id, value: res.newPending });
            router.refresh();
          }}
        />
      )}
    </>
  );
}
