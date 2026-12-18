// Line Count Verification: ~175 lines (Strictly under 300 lines)
/**
 * Primary Vehicle Details Modal Coordinator Hook
 * Path: src/app/inventory/vehicle-details/useVehicleModalState.js
 */

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { updateVehicleDocuments, updateVehicleUploadedDocs, editVehicleAdvanced, deleteVehicleAction } from '@/actions/inventory';
import { useVehicleSaleState } from './useVehicleSaleState';
import { useVehiclePartnerState } from './useVehiclePartnerState';
import { useVehicleTokensState } from './useVehicleTokensState';

export function useVehicleModalState({ car, accounts = [], onClose }) {
  const router = useRouter();
  const isSubmittingRef = useRef(false);
  const [mounted, setMounted] = useState(false);

  // Edit / Delete Mode
  const [isEditMode, setIsEditMode] = useState(false);
  const [newPartnershipCount, setNewPartnershipCount] = useState(0);
  const [editError, setEditError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [receivedDocs, setReceivedDocs] = useState([]);
  const [uploadedDocs, setUploadedDocs] = useState([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (car) {
      setReceivedDocs(Array.isArray(car.receivedDocs) ? car.receivedDocs : []);
      setUploadedDocs(Array.isArray(car.uploadedDocs) ? car.uploadedDocs : []);
    }
  }, [car]);

  const toggleDocument = async (docName) => {
    const isCurrentlyReceived = receivedDocs.includes(docName);
    const newDocs = isCurrentlyReceived 
      ? receivedDocs.filter(d => d !== docName)
      : [...receivedDocs, docName];
    setReceivedDocs(newDocs);
    await updateVehicleDocuments(car.id, newDocs);
  };

  const handleUploadedDocsChange = async (nextDocs) => {
    setUploadedDocs(nextDocs);
    await updateVehicleUploadedDocs(car.id, nextDocs);
  };

  const handlePartnerCalc = (e, index, type, isNew = false) => {
    const val = e.target.value.replace(/[^0-9.]/g, '');
    const priceInput = document.querySelector('input[name="purchasePrice"]');
    const price = priceInput && priceInput.value ? Number(priceInput.value.replace(/,/g, '')) : Number(car?.purchasePrice || 0);
    if (!price || price <= 0) return;
    const prefix = isNew ? 'newPartner' : 'partner';
    if (type === 'investment') {
      const percentageInput = document.querySelector(`input[name="${prefix}ProfitShare_${index}"]`);
      if (percentageInput) percentageInput.value = val === '' ? '' : ((Number(val) / price) * 100).toFixed(2).replace(/\.00$/, '');
    } else if (type === 'percentage') {
      const investmentInput = document.querySelector(`input[name="${prefix}Investment_${index}"]`);
      if (investmentInput) investmentInput.value = val === '' ? '' : ((Number(val) / 100) * price).toFixed(2).replace(/\.00$/, '');
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setEditError(null);
    const formData = new FormData(e.target);
    const reg = formData.get('registration');
    if (reg) formData.set('registration', reg.trim().toUpperCase());
    formData.append('vehicleId', car.id);
    try {
      const result = await editVehicleAdvanced(formData);
      if (result && !result.success) {
        setEditError(result.error);
      } else {
        setIsEditMode(false);
        onClose();
        router.refresh();
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleDeleteSubmit = async () => {
    if (deleteConfirmText.toLowerCase() !== 'delete' || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const formData = new FormData();
      formData.append('vehicleId', car.id);
      const result = await deleteVehicleAction(formData);
      if (result && !result.success) {
        setDeleteError(result.error);
      } else {
        onClose();
        router.refresh();
      }
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete vehicle');
    } finally {
      setIsDeleting(false);
    }
  };

  // Sub-hooks
  const saleState = useVehicleSaleState({ car, accounts });
  const partnerState = useVehiclePartnerState({ car, accounts, onClose, isSubmittingRef });
  const tokensState = useVehicleTokensState({ car, onClose });

  return {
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
    saleState,
    partnerState,
    tokensState,
    ...saleState,
    ...partnerState,
    ...tokensState
  };
}
