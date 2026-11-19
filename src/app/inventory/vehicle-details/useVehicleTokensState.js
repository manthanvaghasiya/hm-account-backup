// Line Count Verification: ~130 lines (Strictly under 300 lines)
/**
 * Vehicle Tokens & Bookings State Hook
 * Path: src/app/inventory/vehicle-details/useVehicleTokensState.js
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { editToken, deleteToken, reactivateToken } from '@/actions/tokens';
import { handleAmountFormat } from './vehicleModalUtils';

export function useVehicleTokensState({ car, onClose }) {
  const router = useRouter();
  const [editingToken, setEditingToken] = useState(null);
  const [tokenEditForm, setTokenEditForm] = useState({
    vehicleId: '', customerName: '', customerMobile: '', amount: '', agreedSalePrice: '',
    paymentAccountId: '', paymentMode: 'BANK', date: '', status: 'ACTIVE'
  });
  const [isSubmittingTokenEdit, setIsSubmittingTokenEdit] = useState(false);
  const [tokenEditError, setTokenEditError] = useState(null);
  const [isDeletingTokenId, setIsDeletingTokenId] = useState(null);

  const startEditingToken = (token) => {
    setEditingToken(token);
    setTokenEditError(null);
    setTokenEditForm({
      vehicleId: token.vehicleId || car.id,
      customerName: token.customerName || '',
      customerMobile: token.customerMobile || '',
      amount: handleAmountFormat(Number(token.amount).toString()),
      agreedSalePrice: token.agreedSalePrice ? handleAmountFormat(Number(token.agreedSalePrice).toString()) : '',
      paymentAccountId: token.paymentAccountId || '',
      paymentMode: token.paymentMode || 'BANK',
      date: token.date ? new Date(token.date).toISOString().slice(0, 10) : '',
      status: token.status || 'ACTIVE'
    });
  };

  const handleSaveTokenEdit = async (e) => {
    e.preventDefault();
    if (!editingToken || isSubmittingTokenEdit) return;
    setIsSubmittingTokenEdit(true);
    setTokenEditError(null);

    const formData = new FormData();
    formData.append('tokenId', editingToken.id);
    formData.append('vehicleId', tokenEditForm.vehicleId);
    formData.append('customerName', tokenEditForm.customerName);
    formData.append('customerMobile', tokenEditForm.customerMobile || '');
    formData.append('amount', (tokenEditForm.amount || '0').replace(/,/g, ''));
    if (tokenEditForm.agreedSalePrice) {
      formData.append('agreedSalePrice', tokenEditForm.agreedSalePrice.replace(/,/g, ''));
    }
    formData.append('paymentAccountId', tokenEditForm.paymentAccountId);
    formData.append('paymentMode', tokenEditForm.paymentMode);
    formData.append('date', tokenEditForm.date);
    formData.append('status', tokenEditForm.status);

    const res = await editToken(formData);
    if (res.success) {
      setEditingToken(null);
      router.refresh();
      onClose();
    } else {
      setTokenEditError(res.error || 'Failed to update token');
    }
    setIsSubmittingTokenEdit(false);
  };

  const handleDeleteTokenClick = async (token) => {
    if (isDeletingTokenId) return;
    if (confirm(`Are you sure you want to permanently DELETE ${token.customerName}'s token of ₹${Number(token.amount).toLocaleString('en-IN')}? This will delete the booking and reverse its deposit transaction.`)) {
      setIsDeletingTokenId(token.id);
      const res = await deleteToken(token.id);
      if (res.success) {
        router.refresh();
        onClose();
      } else {
        alert(res.error || 'Failed to delete token');
      }
      setIsDeletingTokenId(null);
    }
  };

  const handleReactivateTokenClick = async (token) => {
    if (confirm(`Re-activate ${token.customerName}'s token back to ACTIVE? This will restore it as an active booking and reverse firm forfeited profit.`)) {
      const res = await reactivateToken(token.id);
      if (res.success) {
        router.refresh();
        onClose();
      } else {
        alert(res.error || 'Failed to reactivate token');
      }
    }
  };

  return {
    editingToken, setEditingToken, tokenEditForm, setTokenEditForm, isSubmittingTokenEdit,
    tokenEditError, isDeletingTokenId, startEditingToken, handleSaveTokenEdit,
    handleDeleteTokenClick, handleReactivateTokenClick
  };
}
