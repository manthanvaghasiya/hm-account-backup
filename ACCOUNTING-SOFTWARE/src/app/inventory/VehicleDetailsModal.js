// Line Count Verification: ~165 lines (Strictly under 300 lines)
/**
 * Vehicle Details Modal - Primary Entry & Drawer Orchestrator
 * Path: src/app/inventory/VehicleDetailsModal.js
 */

'use client';

import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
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
  const state = useVehicleModalState({ car, accounts, onClose });
  const calc = computeVehicleCalculations(car);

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
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-end z-[9999] transition-all"
          onClick={onClose}
        >
          <div 
            className="bg-slate-50 w-full max-w-md sm:max-w-lg h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-300 border-l border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <VehicleModalHeader
              car={car}
              isEditMode={isEditMode}
              setIsEditMode={setIsEditMode}
              isDeleteMode={isDeleteMode}
              setIsDeleteMode={setIsDeleteMode}
              deleteConfirmText={deleteConfirmText}
              setDeleteConfirmText={setDeleteConfirmText}
              deleteError={deleteError}
              setDeleteError={setDeleteError}
              isDeleting={isDeleting}
              handleDeleteSubmit={handleDeleteSubmit}
              onClose={onClose}
            />

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {isEditMode ? (
                <VehicleEditForm
                  car={car}
                  accounts={accounts}
                  isSubmitting={isSubmitting}
                  editError={editError}
                  newPartnershipCount={newPartnershipCount}
                  setNewPartnershipCount={setNewPartnershipCount}
                  handlePartnerCalc={handlePartnerCalc}
                  handleEditSubmit={handleEditSubmit}
                  onCancel={() => setIsEditMode(false)}
                />
              ) : (
                <>
                  {car.status === 'SOLD' && (
                    <VehicleSaleInfoCard
                      car={car}
                      accounts={accounts}
                      calc={calc}
                      saleState={saleState}
                      partnerState={partnerState}
                    />
                  )}

                  <VehicleFinancialsCard
                    car={car}
                    accounts={accounts}
                    calc={calc}
                    partnerState={partnerState}
                  />

                  <VehiclePartnerDetails
                    car={car}
                    accounts={accounts}
                    partnerState={partnerState}
                  />

                  <VehicleTokensTracker
                    car={car}
                    accounts={accounts}
                    inStock={inStock}
                    tokensState={tokensState}
                    onClose={onClose}
                  />

                  <VehicleRepairsAndDocs
                    car={car}
                    receivedDocs={receivedDocs}
                    toggleDocument={toggleDocument}
                    uploadedDocs={uploadedDocs}
                    onUploadedDocsChange={handleUploadedDocsChange}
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
            car.salePendingBalance = res.newPending;
            router.refresh();
          }}
        />
      )}
    </>
  );
}
