// Line Count Verification: ~170 lines (Strictly under 300 lines)
/**
 * Vehicle Partner & Purchase Payout State Hook
 * Path: src/app/inventory/vehicle-details/useVehiclePartnerState.js
 */

import { useState } from 'react';
import {
  payVehiclePendingBalance,
  payPartnerPendingInvestment,
  payPartnerProfit,
  markPartnershipFullySettled
} from '@/actions/inventory';

export function useVehiclePartnerState({ car, accounts = [], onClose, isSubmittingRef }) {
  // Vehicle Purchase Pending payment
  const [isPaying, setIsPaying] = useState(false);
  const [amount, setAmount] = useState('');
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [payMode, setPayMode] = useState('CASH');
  const [error, setError] = useState(null);

  // Partner Capital Investment settlement
  const [payingPartnerId, setPayingPartnerId] = useState(null);
  const [partnerAmount, setPartnerAmount] = useState('');
  const [partnerSourceAccountId, setPartnerSourceAccountId] = useState('');
  const [partnerPayMode, setPartnerPayMode] = useState('CASH');
  const [partnerError, setPartnerError] = useState(null);

  // Partner Profit payout & settlement
  const [payingProfitId, setPayingProfitId] = useState(null);
  const [profitSourceAccountId, setProfitSourceAccountId] = useState('');
  const [profitPaymentAmount, setProfitPaymentAmount] = useState('');
  const [profitPayMode, setProfitPayMode] = useState('CASH');
  const [isFullSettlement, setIsFullSettlement] = useState(true);
  const [settlingPartnershipId, setSettlingPartnershipId] = useState(null);
  const [profitError, setProfitError] = useState(null);

  const handlePayPending = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setError(null);
    const formData = new FormData();
    formData.append('vehicleId', car.id);
    formData.append('amount', amount);
    const finalSourceId = payMode === 'CASH' ? (accounts.find(a => a.type === 'CASH')?.id || '') : sourceAccountId;
    formData.append('sourceAccountId', finalSourceId);
    try {
      const result = await payVehiclePendingBalance(formData);
      if (result && !result.success) {
        setError(result.error);
      } else {
        setIsPaying(false); setAmount(''); setSourceAccountId(''); setPayMode('CASH'); onClose();
      }
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handlePayPartnerPending = async (e, partnershipId) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setPartnerError(null);
    const formData = new FormData();
    formData.append('partnershipId', partnershipId);
    formData.append('amount', partnerAmount);
    const finalPartnerSourceId = partnerPayMode === 'CASH' ? (accounts.find(a => a.type === 'CASH')?.id || '') : partnerSourceAccountId;
    formData.append('targetAccountId', finalPartnerSourceId);
    try {
      const result = await payPartnerPendingInvestment(formData);
      if (result && !result.success) {
        setPartnerError(result.error);
      } else {
        setPayingPartnerId(null); setPartnerAmount(''); setPartnerSourceAccountId(''); setPartnerPayMode('CASH'); onClose();
      }
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleMarkSettled = async (partnershipId) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setSettlingPartnershipId(partnershipId);
    try {
      const formData = new FormData();
      formData.append('partnershipId', partnershipId);
      const res = await markPartnershipFullySettled(formData);
      if (res && res.success) onClose();
    } finally {
      isSubmittingRef.current = false; setSettlingPartnershipId(null);
    }
  };

  const handlePayPartnerProfit = async (e, partnershipId, maxAllowed) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setProfitError(null);
    const finalAmount = profitPaymentAmount ? parseFloat(profitPaymentAmount.replace(/,/g, '')) : (maxAllowed > 0 ? maxAllowed : 0);
    if (isNaN(finalAmount) || finalAmount <= 0) {
      setProfitError('Please enter a valid payment amount.');
      isSubmittingRef.current = false; return;
    }
    if (maxAllowed > 0 && finalAmount > maxAllowed + 0.01) {
      setProfitError(`Amount cannot exceed the remaining balance of ₹${maxAllowed.toLocaleString('en-IN')}`);
      isSubmittingRef.current = false; return;
    }
    const formData = new FormData();
    formData.append('partnershipId', partnershipId);
    formData.append('amount', finalAmount);
    formData.append('isFullSettlement', isFullSettlement ? 'true' : 'false');
    const finalProfitSourceId = profitPayMode === 'CASH' ? (accounts.find(a => a.type === 'CASH')?.id || '') : profitSourceAccountId;
    formData.append('sourceAccountId', finalProfitSourceId);
    try {
      const result = await payPartnerProfit(formData);
      if (result && !result.success) {
        setProfitError(result.error);
      } else {
        setPayingProfitId(null); setProfitPaymentAmount(''); setProfitSourceAccountId(''); setProfitPayMode('CASH'); onClose();
      }
    } finally {
      isSubmittingRef.current = false;
    }
  };

  return {
    isPaying, setIsPaying, amount, setAmount, sourceAccountId, setSourceAccountId, payMode, setPayMode, error, handlePayPending,
    payingPartnerId, setPayingPartnerId, partnerAmount, setPartnerAmount, partnerSourceAccountId, setPartnerSourceAccountId,
    partnerPayMode, setPartnerPayMode, partnerError, handlePayPartnerPending, handleMarkSettled, settlingPartnershipId,
    payingProfitId, setPayingProfitId, profitPaymentAmount, setProfitPaymentAmount, profitSourceAccountId, setProfitSourceAccountId,
    profitPayMode, setProfitPayMode, isFullSettlement, setIsFullSettlement, profitError, handlePayPartnerProfit
  };
}
