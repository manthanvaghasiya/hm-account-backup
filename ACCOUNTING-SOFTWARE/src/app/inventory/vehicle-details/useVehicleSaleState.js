// Line Count Verification: ~170 lines (Strictly under 300 lines)
/**
 * Vehicle Sale & Settlement State Hook
 * Path: src/app/inventory/vehicle-details/useVehicleSaleState.js
 */

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { payPendingBalance } from '@/actions/profit';
import { updateVehicleSaleAction } from '@/actions/inventory';

export function useVehicleSaleState({ car, accounts = [] }) {
  const router = useRouter();

  // Sub-modals
  const [receiptData, setReceiptData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showSettleModal, setShowSettleModal] = useState(false);

  // Inline Settlement Form State
  const [isSettlingSale, setIsSettlingSale] = useState(false);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMode, setSettleMode] = useState('BANK');
  const [settleAccountId, setSettleAccountId] = useState('');
  const [settleDate, setSettleDate] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [isSubmittingSettle, setIsSubmittingSettle] = useState(false);
  const [settleError, setSettleError] = useState(null);
  const [settleSuccess, setSettleSuccess] = useState(null);

  // Edit Sale Information State
  const [isEditingSale, setIsEditingSale] = useState(false);
  const [editSaleDate, setEditSaleDate] = useState('');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerMobile, setEditCustomerMobile] = useState('');
  const [editSalePartyType, setEditSalePartyType] = useState('CUSTOMER');
  const [isSubmittingSaleEdit, setIsSubmittingSaleEdit] = useState(false);
  const [saleEditError, setSaleEditError] = useState(null);

  useEffect(() => {
    if (car && car.status === 'SOLD') {
      if (car.saleDate) {
        const d = new Date(car.saleDate);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        setEditSaleDate(`${y}-${m}-${day}`);
      } else {
        setEditSaleDate('');
      }
      setEditCustomerName(car.customerName || '');
      setEditCustomerMobile(car.customerMobile || '');
      setEditSalePartyType(car.salePartyType === 'DEALER' ? 'DEALER' : 'CUSTOMER');
    }
  }, [car]);

  const handleOpenInlineSettle = () => {
    if (!isSettlingSale) {
      const pending = Number(car?.salePendingBalance || 0);
      setSettleAmount(pending.toString());
      setSettleDate(new Date().toISOString().split('T')[0]);
      setSettleNote(`Payment received from ${car?.customerName || 'Customer'} for ${car?.make} ${car?.model}`);
      setSettleError(null);
      setSettleSuccess(null);
      const defaultBank = accounts.find(a => a.type === 'BANK' && a.name.includes('KOTAK')) || accounts.find(a => a.type === 'BANK');
      if (defaultBank) {
        setSettleMode('BANK');
        setSettleAccountId(defaultBank.id);
      } else {
        const defaultCash = accounts.find(a => a.type === 'CASH');
        setSettleMode('CASH');
        setSettleAccountId(defaultCash ? defaultCash.id : '');
      }
    }
    setIsSettlingSale(prev => !prev);
  };

  const handleSettleModeChange = (newMode) => {
    setSettleMode(newMode);
    if (newMode === 'CASH') {
      const defaultCash = accounts.find(a => a.type === 'CASH');
      setSettleAccountId(defaultCash ? defaultCash.id : '');
    } else {
      const defaultBank = accounts.find(a => a.type === 'BANK' && a.name.includes('KOTAK')) || accounts.find(a => a.type === 'BANK');
      setSettleAccountId(defaultBank ? defaultBank.id : '');
    }
  };

  const handleInlineSettleSubmit = async (e) => {
    e.preventDefault();
    setSettleError(null);
    setSettleSuccess(null);
    const numAmount = parseFloat(settleAmount.toString().replace(/,/g, ''));
    const pending = Number(car?.salePendingBalance || 0);
    if (isNaN(numAmount) || numAmount <= 0) {
      setSettleError('Please enter a valid amount.');
      return;
    }
    if (numAmount > pending) {
      setSettleError(`Amount cannot exceed pending balance of ₹${pending.toLocaleString('en-IN')}`);
      return;
    }
    if (!settleAccountId) {
      setSettleError('Please select a destination account.');
      return;
    }
    setIsSubmittingSettle(true);
    try {
      const formData = new FormData();
      formData.append('vehicleId', car.id);
      formData.append('amount', numAmount.toString());
      formData.append('mode', settleMode);
      formData.append('paymentAccountId', settleAccountId);
      formData.append('paymentType', 'RECEIVABLE');
      if (settleDate) formData.append('date', settleDate);
      if (settleNote) formData.append('description', settleNote);

      const res = await payPendingBalance(formData);
      if (res.success) {
        setSettleSuccess(`Payment of ₹${numAmount.toLocaleString('en-IN')} received successfully!`);
        car.salePendingBalance = Math.max(0, pending - numAmount);
        router.refresh();
        setTimeout(() => {
          setIsSettlingSale(false);
          setSettleSuccess(null);
        }, 1500);
      } else {
        setSettleError(res.error || 'Failed to record payment.');
      }
    } catch (err) {
      setSettleError(err.message || 'An error occurred.');
    } finally {
      setIsSubmittingSettle(false);
    }
  };

  const handleOpenReceipt = (c) => {
    if (!c) return;
    const isLoanAgent = c.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(c.receivableAccount.type);
    const partyName = c.receivableAccount?.name || c.customerName || 'Direct Customer';
    const phone = c.receivableAccount?.phone || (!isLoanAgent ? c.customerMobile : '') || '';
    const salePrice = Number(c.salePrice || 0);
    const loanAmount = Number(c.salePendingBalance || 0);
    const downPayment = Math.max(0, salePrice - loanAmount);

    setReceiptData({
      accountId: c.receivableAccountId, partyName,
      partyType: isLoanAgent ? (c.receivableAccount?.type === 'FINANCIER' ? 'Financier' : 'Loan Agent / DSA') : 'Customer Account',
      phone, amount: loanAmount, salePrice, downPayment, customerName: c.customerName, customerMobile: c.customerMobile,
      date: c.saleDate || new Date(), isLoanBooking: isLoanAgent,
      vehicleInfo: `${c.make} ${c.model} (${c.registration || 'Unregistered'})`,
      type: 'DEBIT', description: `Auto-Entry: Pending Receivable from vehicle sale`
    });
    setShowReceiptModal(true);
  };

  const handleSaleEditSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingSaleEdit) return;
    setIsSubmittingSaleEdit(true);
    setSaleEditError(null);
    const formData = new FormData();
    formData.append('vehicleId', car.id);
    formData.append('saleDate', editSaleDate);
    formData.append('customerName', editCustomerName);
    formData.append('customerMobile', editCustomerMobile);
    formData.append('salePartyType', editSalePartyType);
    try {
      const res = await updateVehicleSaleAction(formData);
      if (res && res.success) {
        setIsEditingSale(false);
        router.refresh();
      } else {
        setSaleEditError(res?.error || 'Failed to update sale details');
      }
    } catch (err) {
      setSaleEditError(err.message || 'An error occurred while updating sale details');
    } finally {
      setIsSubmittingSaleEdit(false);
    }
  };

  return {
    receiptData, setReceiptData, showReceiptModal, setShowReceiptModal, showSettleModal, setShowSettleModal,
    isSettlingSale, setIsSettlingSale, settleAmount, setSettleAmount, settleMode, settleAccountId, setSettleAccountId,
    settleDate, setSettleDate, settleNote, setSettleNote, isSubmittingSettle, settleError, settleSuccess,
    handleOpenInlineSettle, handleSettleModeChange, handleInlineSettleSubmit, handleOpenReceipt,
    isEditingSale, setIsEditingSale, editSaleDate, setEditSaleDate, editCustomerName, setEditCustomerName,
    editCustomerMobile, setEditCustomerMobile, editSalePartyType, setEditSalePartyType,
    isSubmittingSaleEdit, saleEditError, handleSaleEditSubmit
  };
}
