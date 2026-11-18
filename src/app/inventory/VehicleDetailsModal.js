'use client';

import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, User, IndianRupee, MapPin, Wrench, Calendar, Banknote, ShieldCheck, PenSquare, Trash2, CheckCircle2, FileText, BadgeCent, Handshake, AlertCircle, Pencil, ArrowRightLeft, CreditCard, HandCoins, Landmark, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { payVehiclePendingBalance, payPartnerPendingInvestment, payPartnerProfit, markPartnershipFullySettled, updateVehicleDocuments, editVehicleAdvanced, deleteVehicleAction, updateVehicleSaleAction } from '@/actions/inventory';
import { forfeitToken, editToken, deleteToken, reactivateToken } from '@/actions/tokens';
import { payPendingBalance } from '@/actions/profit';
import { FolderCheck } from 'lucide-react';
import TransactionReceiptModal from '@/components/TransactionReceiptModal';
import SettleCustomerPendingModal from '@/components/SettleCustomerPendingModal';

const REQUIRED_DOCS = [
  'RC Book',
  'Aadhar Card',
  'PAN Card',
  'NOC',
  'Second Key',
  'TTO',
  'Insurance'
];

export default function VehicleDetailsModal({ car, isOpen, onClose, accounts = [], inStock = [], onReceiveToken }) {
  const router = useRouter();
  const [isPaying, setIsPaying] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [newPartnershipCount, setNewPartnershipCount] = useState(0);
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
      accountId: c.receivableAccountId,
      partyName,
      partyType: isLoanAgent ? (c.receivableAccount?.type === 'FINANCIER' ? 'Financier' : 'Loan Agent / DSA') : 'Customer Account',
      phone,
      amount: loanAmount,
      salePrice,
      downPayment,
      customerName: c.customerName,
      customerMobile: c.customerMobile,
      date: c.saleDate || new Date(),
      isLoanBooking: isLoanAgent,
      vehicleInfo: `${c.make} ${c.model} (${c.registration || 'Unregistered'})`,
      type: 'DEBIT',
      description: `Auto-Entry: Pending Receivable from vehicle sale`
    });
    setShowReceiptModal(true);
  };
  const [editError, setEditError] = useState(null);
  const [payingPartnerId, setPayingPartnerId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Edit Sale Information State
  const [isEditingSale, setIsEditingSale] = useState(false);
  const [editSaleDate, setEditSaleDate] = useState('');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerMobile, setEditCustomerMobile] = useState('');
  const [isSubmittingSaleEdit, setIsSubmittingSaleEdit] = useState(false);

  // Token Edit & Delete State
  const [editingToken, setEditingToken] = useState(null);
  const [tokenEditForm, setTokenEditForm] = useState({
    vehicleId: '',
    customerName: '',
    customerMobile: '',
    amount: '',
    agreedSalePrice: '',
    paymentAccountId: '',
    paymentMode: 'BANK',
    date: '',
    status: 'ACTIVE'
  });
  const [isSubmittingTokenEdit, setIsSubmittingTokenEdit] = useState(false);
  const [tokenEditError, setTokenEditError] = useState(null);
  const [isDeletingTokenId, setIsDeletingTokenId] = useState(null);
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
    }
  }, [car]);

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

  const getPurchasePrice = () => {
    const priceInput = document.querySelector('input[name="purchasePrice"]');
    if (priceInput && priceInput.value) {
      return Number(priceInput.value.replace(/,/g, ''));
    }
    return Number(car?.purchasePrice || 0);
  };

  const handlePartnerCalc = (e, index, type, isNew = false) => {
    const val = e.target.value.replace(/[^0-9.]/g, '');
    const price = getPurchasePrice();
    if (!price || price <= 0) return;
    
    const prefix = isNew ? 'newPartner' : 'partner';
    
    if (type === 'investment') {
      const percentageInput = document.querySelector(`input[name="${prefix}ProfitShare_${index}"]`);
      if (percentageInput) {
        if (val === '') {
           percentageInput.value = '';
        } else {
           const percent = (Number(val) / price) * 100;
           percentageInput.value = percent.toFixed(2).replace(/\.00$/, '');
        }
      }
    } else if (type === 'percentage') {
      const investmentInput = document.querySelector(`input[name="${prefix}Investment_${index}"]`);
      if (investmentInput) {
        if (val === '') {
           investmentInput.value = '';
        } else {
           const investment = (Number(val) / 100) * price;
           investmentInput.value = investment.toFixed(2).replace(/\.00$/, '');
        }
      }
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
    if (reg) {
      formData.set('registration', reg.trim().toUpperCase());
    }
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

  const [amount, setAmount] = useState('');
  const handleAmountFormat = (val) => {
    const rawValue = val.replace(/[^0-9.]/g, '');
    if (!rawValue) return '';
    const parts = rawValue.split('.');
    parts[0] = Number(parts[0]).toLocaleString('en-IN');
    return parts.join('.');
  };

  const [sourceAccountId, setSourceAccountId] = useState('');
  const [partnerAmount, setPartnerAmount] = useState('');
  const [partnerSourceAccountId, setPartnerSourceAccountId] = useState('');
  const [payingProfitId, setPayingProfitId] = useState(null);
  const [profitSourceAccountId, setProfitSourceAccountId] = useState('');
  const [profitPaymentAmount, setProfitPaymentAmount] = useState('');
  const [payMode, setPayMode] = useState('CASH');
  const [partnerPayMode, setPartnerPayMode] = useState('CASH');
  const [profitPayMode, setProfitPayMode] = useState('CASH');
  const [isFullSettlement, setIsFullSettlement] = useState(true);
  const [settlingPartnershipId, setSettlingPartnershipId] = useState(null);
  const [error, setError] = useState(null);
  const [partnerError, setPartnerError] = useState(null);
  const [profitError, setProfitError] = useState(null);
  const isSubmittingRef = useRef(false);
  const [mounted, setMounted] = useState(false);
  
  const [receivedDocs, setReceivedDocs] = useState([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (car) {
      setReceivedDocs(Array.isArray(car.receivedDocs) ? car.receivedDocs : []);
    }
  }, [car]);

  if (!isOpen || !car || !mounted) return null;

  const toggleDocument = async (docName) => {
    const isCurrentlyReceived = receivedDocs.includes(docName);
    const newDocs = isCurrentlyReceived 
      ? receivedDocs.filter(d => d !== docName)
      : [...receivedDocs, docName];
    
    setReceivedDocs(newDocs); // optimistic update
    await updateVehicleDocuments(car.id, newDocs);
  };

  const handlePayPending = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    setIsSubmitting(true);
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
        setIsPaying(false);
        setAmount('');
        setSourceAccountId('');
        setPayMode('CASH');
        onClose(); // Close modal to refresh
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handlePayPartnerPending = async (e, partnershipId) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    setIsSubmitting(true);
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
        setPayingPartnerId(null);
        setPartnerAmount('');
        setPartnerSourceAccountId('');
        setPartnerPayMode('CASH');
        onClose();
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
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
      if (res && res.success) {
        onClose();
      }
    } finally {
      isSubmittingRef.current = false;
      setSettlingPartnershipId(null);
    }
  };

  const handlePayPartnerProfit = async (e, partnershipId, maxAllowed) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    setIsSubmitting(true);
    setProfitError(null);
    
    const finalAmount = profitPaymentAmount ? parseFloat(profitPaymentAmount.replace(/,/g, '')) : (maxAllowed > 0 ? maxAllowed : 0);
    if (isNaN(finalAmount) || finalAmount <= 0) {
      setProfitError('Please enter a valid payment amount.');
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    if (maxAllowed > 0 && finalAmount > maxAllowed + 0.01) {
      setProfitError(`Amount cannot exceed the remaining balance of ₹${maxAllowed.toLocaleString('en-IN')}`);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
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
        setPayingProfitId(null);
        setProfitPaymentAmount('');
        setProfitSourceAccountId('');
        setProfitPayMode('CASH');
        onClose();
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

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

  const legacyRepairs = Number(car.legacyExpenses || 0);
  const totalRepairs = (car.expenses || []).reduce((sum, exp) => sum + Number(exp.amount), 0);
  const calculatedTotalCost = Number(car.purchasePrice) + totalRepairs + legacyRepairs;
  const grossMargin = (Number(car.salePrice || 0) > 0 && Number(car.purchasePrice || 0) > 0) ? (Number(car.salePrice) - Number(car.purchasePrice)) : 0;
  
  // Calculate actual partner payouts made for this car
  const totalPartnerPayouts = (car.profitPayouts || []).reduce((sum, t) => sum + Number(t.amount || 0), 0);
  
  // Check if any partnership has been marked settled or payouts exist
  const hasPartnerPayouts = totalPartnerPayouts > 0;
  const isAnyFullSettled = (car.profitPayouts || []).some(t => 
    t.description?.toLowerCase().includes('settlement')
  ) || hasPartnerPayouts;

  // If settled, use the actual payout paid to partners. If not settled yet, use theoretical share.
  const theoreticalPartnerProfit = (car.partnerships || []).reduce((sum, p) => 
    sum + (Math.round((Number(car.profit || 0) * (Number(p.profitSharePercentage) / 100)) * 100) / 100), 0
  );

  const partnerTotalProfit = (isAnyFullSettled && totalPartnerPayouts > 0) ? totalPartnerPayouts : theoreticalPartnerProfit;
  const netOurProfit = Number(car.profit || 0) - partnerTotalProfit;

  const partnerTotalInvestment = (car.partnerships || []).reduce((sum, p) => sum + Number(p.investmentAmount || 0), 0);
  const firmCapital = Math.max(0, Number(car.purchasePrice) - partnerTotalInvestment);
  
  const firmPayments = (car.purchaseTransactions || []).filter(tx => {
    const desc = (tx.description || '').toLowerCase();
    if (desc.includes('partner capital') || desc.includes("partner's capital")) return false;
    return !car.partnerships?.some(p => p.partnerAccount?.name && tx.description.includes(p.partnerAccount.name));
  });

  // Filter sale payments to exclude customer receivable contra entries (which double-count customer debt reduction)
  const actualSalePayments = (car.saleTransactions || []).filter(tx => {
    if (tx.type !== 'CREDIT') return false;
    const accType = tx.account?.type;
    if (accType === 'UGHRANI') return false;
    if (car.receivableAccountId && tx.accountId === car.receivableAccountId) return false;
    const desc = (tx.description || '').toLowerCase();
    const accName = (tx.accountName || tx.account?.name || '').toLowerCase();
    if (desc.includes('payment received for pending sale') && accName.includes('customer')) return false;
    return true;
  });

  const totalSalePaymentsReceived = (car.tokens || [])
    .filter(t => t.status === 'APPLIED')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0) +
    actualSalePayments.reduce((sum, t) => sum + Number(t.amount || 0), 0);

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
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 bg-white flex justify-between items-start shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight m-0 mb-1 flex items-center gap-2 flex-wrap">
                <span>{car.make} {car.model}</span>
                {car.year ? (
                  <span className="text-indigo-600 font-bold text-base bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                    ({car.year})
                  </span>
                ) : (
                  <button
                    onClick={() => setIsEditMode(true)}
                    className="text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded border border-dashed border-indigo-300 cursor-pointer"
                    title="Click to enter model year"
                  >
                    + Set Year
                  </button>
                )}
              </h2>
              {!isEditMode && !isDeleteMode && (
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setIsEditMode(true)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors" title="Edit Vehicle">
                    <PenSquare size={16} />
                  </button>
                  <button onClick={() => setIsDeleteMode(true)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors" title="Delete Vehicle">
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>
            <div className="flex gap-2 items-center">
              <span className="text-xs bg-slate-100 border border-slate-200 px-2 py-0.5 rounded font-bold text-slate-500 uppercase tracking-widest">
                {car.registration || 'UNREGISTERED'}
              </span>
              {car.partnerships && car.partnerships.length > 0 && (
                <span className="text-xs uppercase tracking-widest bg-purple-100 text-purple-700 px-2 py-0.5 rounded font-bold border border-purple-200">
                  Partnered
                </span>
              )}
              {car.isLegacy && <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold">Legacy</span>}
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isDeleteMode ? (
            <div className="p-5 bg-red-50 border-2 border-red-200 rounded-xl mb-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center gap-3 mb-3 text-red-700">
                <Trash2 size={24} />
                <h3 className="text-lg font-black tracking-tight">Hard Delete Vehicle</h3>
              </div>
              <p className="text-sm font-bold text-red-600/90 mb-2 leading-relaxed">
                This action is <span className="underline">irreversible</span>. It will completely erase this vehicle, along with all of its repair expenses, partnerships, and linked financial transactions from the entire system.
              </p>
              <p className="text-[11px] font-black uppercase tracking-wider text-red-800 mb-2 mt-4">
                Type "delete" below to confirm:
              </p>
              <input 
                type="text" 
                value={deleteConfirmText} 
                onChange={(e) => setDeleteConfirmText(e.target.value)} 
                placeholder="delete"
                className="w-full p-3 font-bold text-sm border-2 border-red-300 rounded-lg outline-none focus:border-red-600 focus:ring-4 focus:ring-red-600/10 mb-4 bg-white transition-all text-red-900"
              />
              {deleteError && <div className="text-xs font-bold text-red-600 mb-3 bg-red-100 p-2 rounded">{deleteError}</div>}
              
              <div className="flex gap-3">
                <button 
                  disabled={deleteConfirmText.toLowerCase() !== 'delete' || isDeleting}
                  onClick={handleDeleteSubmit}
                  className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black py-3 rounded-lg text-sm transition-all shadow-lg shadow-red-600/20 active:scale-[0.98]"
                >
                  {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
                <button 
                  onClick={() => { setIsDeleteMode(false); setDeleteConfirmText(''); setDeleteError(null); }}
                  className="flex-[0.5] bg-white border-2 border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 font-bold py-3 rounded-lg text-sm transition-all active:scale-[0.98]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : isEditMode ? (
            <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
              {editError && <div className="p-3 bg-red-50 text-red-600 rounded-lg text-xs font-bold">{editError}</div>}
              
              <div className="flex flex-col gap-2">
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Make (Brand)</label>
                <input type="text" name="make" defaultValue={car.make} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Model</label>
                <input type="text" name="model" defaultValue={car.model} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Model Year</label>
                <input 
                  type="number" 
                  name="year" 
                  defaultValue={car.year || ''} 
                  placeholder="e.g. 2018"
                  min="1990"
                  max="2035"
                  className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" 
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Registration</label>
                <input 
                  type="text" 
                  name="registration" 
                  defaultValue={car.registration || ''} 
                  onChange={(e) => { e.target.value = e.target.value.toUpperCase(); }}
                  className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm uppercase" 
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Purchase Price (₹)</label>
                <input type="text" name="purchasePrice" defaultValue={car.purchasePrice} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
              </div>

              {car.isLegacy ? (
                <>
                  <div className="flex flex-col gap-2">
                    <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Legacy Expenses (₹)</label>
                    <input type="text" name="legacyExpenses" defaultValue={car.legacyExpenses || 0} className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Pending to pay (₹)</label>
                    <input type="text" name="purchasePendingBalance" defaultValue={car.purchasePendingBalance || 0} className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-2">
                  <label className="text-[10px] uppercase tracking-widest font-bold text-slate-500">Purchase Date</label>
                  <input type="date" name="purchaseDate" defaultValue={car.purchaseDate ? new Date(car.purchaseDate).toISOString().split('T')[0] : ''} required className="w-full p-3 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 bg-white font-bold text-sm" />
                </div>
              )}
              
              <div className="mt-2 border-t border-slate-200 pt-4 flex justify-between items-center mb-3">
                  <h3 className="text-[11px] uppercase font-black text-purple-700 tracking-widest">Partnerships</h3>
                  <button type="button" onClick={() => setNewPartnershipCount(prev => prev + 1)} className="text-[10px] bg-purple-100 hover:bg-purple-200 text-purple-700 font-bold px-2 py-1 rounded transition-colors uppercase tracking-widest">
                    + Add Partner
                  </button>
                </div>

                {((car.partnerships && car.partnerships.length > 0) || newPartnershipCount > 0) && (
                  <div>
                    {(car.partnerships || []).map((p, idx) => (
                      <div key={p.id} className="flex flex-col gap-3 bg-purple-50/50 p-3 rounded-lg border border-purple-100 mb-3">
                        <input type="hidden" name={`partnerId_${idx}`} value={p.id} />
                        
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Partner</label>
                          <select name={`partnerAccountId_${idx}`} defaultValue={p.partnerAccountId} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold">
                             {accounts.filter(a => a.type === 'PARTNER').map(acc => (
                               <option key={acc.id} value={acc.id}>{acc.name}</option>
                             ))}
                          </select>
                        </div>

                        <div className="flex gap-3">
                          <div className="flex flex-col gap-1.5 flex-1">
                             <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Investment (₹)</label>
                             <input type="text" name={`partnerInvestment_${idx}`} defaultValue={p.investmentAmount} onChange={(e) => handlePartnerCalc(e, idx, 'investment', false)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                          </div>
                          <div className="flex flex-col gap-1.5 flex-[0.7]">
                             <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Profit (%)</label>
                             <input type="text" name={`partnerProfitShare_${idx}`} defaultValue={p.profitSharePercentage} onChange={(e) => handlePartnerCalc(e, idx, 'percentage', false)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                          </div>
                        </div>
                      </div>
                    ))}
                    
                    {Array.from({ length: newPartnershipCount }).map((_, idx) => (
                      <div key={`new_${idx}`} className="flex flex-col gap-3 bg-indigo-50/50 p-3 rounded-lg border border-indigo-100 mb-3 relative">
                        <button type="button" onClick={() => setNewPartnershipCount(prev => Math.max(0, prev - 1))} className="absolute top-2 right-2 text-indigo-400 hover:text-indigo-600 bg-indigo-100/50 hover:bg-indigo-200 rounded p-1">
                          <X size={14} />
                        </button>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">New Partner</label>
                          <select name={`newPartnerAccountId_${idx}`} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold">
                             <option value="">Select Partner</option>
                             {accounts.filter(a => a.type === 'PARTNER').map(acc => (
                               <option key={acc.id} value={acc.id}>{acc.name}</option>
                             ))}
                          </select>
                        </div>

                        <div className="flex gap-3">
                          <div className="flex flex-col gap-1.5 flex-1">
                             <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Investment (₹)</label>
                             <input type="text" name={`newPartnerInvestment_${idx}`} placeholder="e.g. 50,000" onChange={(e) => handlePartnerCalc(e, idx, 'investment', true)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                          </div>
                          <div className="flex flex-col gap-1.5 flex-[0.7]">
                             <label className="text-[9px] uppercase tracking-widest font-bold text-slate-500">Profit (%)</label>
                             <input type="text" name={`newPartnerProfitShare_${idx}`} placeholder="e.g. 50" onChange={(e) => handlePartnerCalc(e, idx, 'percentage', true)} className="w-full p-2.5 rounded-md border border-slate-200 bg-white text-sm font-bold" />
                          </div>
                        </div>
                      </div>
                    ))}
                    
                    <input type="hidden" name="partnershipCount" value={(car.partnerships || []).length} />
                    <input type="hidden" name="newPartnershipCount" value={newPartnershipCount} />
                  </div>
                )}
              
              {!car.isLegacy && (
                <div className="bg-indigo-50 border border-indigo-200 p-3 rounded-lg flex gap-2 items-start text-indigo-700">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <p className="text-[10px] m-0 font-medium leading-tight">
                    <strong>Auto-Sync Active:</strong> Changing the Purchase Price or Date will automatically recalculate the Pending Balance and perfectly sync all related Udhari ledger transactions to preserve 100% accurate accounting.
                  </p>
                </div>
              )}

              <div className="flex gap-3 mt-4">
                <button type="submit" disabled={isSubmitting} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition-colors">
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
                <button type="button" onClick={() => { setIsEditMode(false); setNewPartnershipCount(0); }} className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 rounded-lg transition-colors">
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Sale Information (If Sold) */}
          {car.status === 'SOLD' && (
            <div className="bg-indigo-900 rounded-xl border border-indigo-800 shadow-lg overflow-hidden">
              <div className="p-4 border-b border-indigo-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo-800 text-indigo-300 rounded-lg">
                    <IndianRupee size={20} />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">Vehicle Sold For</div>
                    <div className="text-2xl font-black text-white">₹{Number(car.salePrice).toLocaleString('en-IN')}</div>
                    {car.saleDate && (
                      <div className="text-xs text-indigo-200 mt-0.5 flex items-center gap-1.5">
                        <Calendar size={12} className="text-indigo-300 shrink-0" />
                        <span>Sold on: <strong className="text-white">{new Date(car.saleDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</strong></span>
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  {(car.customerName || car.customerMobile) && (
                    <div className="text-right">
                      <div className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">Sold To</div>
                      {car.customerName && <div className="text-sm font-bold text-white capitalize">{car.customerName}</div>}
                      {car.customerMobile && <div className="text-xs text-indigo-200">{car.customerMobile}</div>}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingSale(!isEditingSale);
                      setSaleEditError(null);
                    }}
                    className="p-2 bg-indigo-800 hover:bg-indigo-700 text-indigo-200 hover:text-white rounded-lg transition-colors border border-indigo-700 shrink-0 shadow-sm"
                    title="Edit Sale Details (Sale Date, Customer Info)"
                  >
                    <Pencil size={15} />
                  </button>
                </div>
              </div>

              {/* Inline Edit Sale Details Form */}
              {isEditingSale && (
                <div className="bg-indigo-950 p-4 border-b border-indigo-800 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
                      <PenSquare size={13} className="text-indigo-400" />
                      Edit Sale Date & Customer Info
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsEditingSale(false)}
                      className="text-indigo-400 hover:text-white transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  {saleEditError && (
                    <div className="mb-3 p-2 bg-red-900/50 border border-red-500/50 text-red-200 text-xs rounded-lg flex items-center gap-1.5">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{saleEditError}</span>
                    </div>
                  )}
                  <form onSubmit={handleSaleEditSubmit} className="space-y-3">
                    <div>
                      <label className="block text-[10px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                        Sale Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={editSaleDate}
                        onChange={(e) => setEditSaleDate(e.target.value)}
                        className="w-full bg-indigo-900/80 border border-indigo-700 rounded-lg px-3 py-1.5 text-sm text-white font-medium focus:ring-2 focus:ring-indigo-400 focus:outline-none"
                      />
                      <p className="text-[10px] text-indigo-300/80 mt-1">
                        Updating the sale date will automatically sync all sale transactions, profit reports, and ledger history across the software.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                          Customer Name
                        </label>
                        <input
                          type="text"
                          value={editCustomerName}
                          onChange={(e) => setEditCustomerName(e.target.value)}
                          placeholder="e.g. PATEL MILANBHAI"
                          className="w-full bg-indigo-900/80 border border-indigo-700 rounded-lg px-3 py-1.5 text-sm text-white font-medium focus:ring-2 focus:ring-indigo-400 focus:outline-none capitalize"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                          Customer Mobile
                        </label>
                        <input
                          type="tel"
                          value={editCustomerMobile}
                          onChange={(e) => setEditCustomerMobile(e.target.value)}
                          placeholder="e.g. 9106057308"
                          className="w-full bg-indigo-900/80 border border-indigo-700 rounded-lg px-3 py-1.5 text-sm text-white font-medium focus:ring-2 focus:ring-indigo-400 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsEditingSale(false)}
                        className="px-3 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-indigo-300 text-xs font-bold rounded-lg transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmittingSaleEdit}
                        className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors shadow flex items-center gap-1.5"
                      >
                        {isSubmittingSaleEdit ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
              
              <div className="bg-indigo-950 p-4 border-b border-indigo-800/50">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">Received from Client</div>
                    <div className="font-bold text-sm text-emerald-400">₹{(Number(car.salePrice) - Number(car.salePendingBalance)).toLocaleString('en-IN')}</div>
                  </div>
                  {Number(car.salePendingBalance) > 0 && (
                    <div>
                      <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                        {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) ? 'Loan Agent Pay' : 'Pending Amount'}
                      </div>
                      <div className="font-bold text-sm text-amber-400">₹{Number(car.salePendingBalance).toLocaleString('en-IN')}</div>
                      {car.receivableAccount && (
                        <div className="text-[9px] font-medium text-amber-200 mt-0.5 truncate" title={car.receivableAccount.name}>
                          Owed by: {car.receivableAccount.name}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {Number(car.salePendingBalance) > 0 && (
                  <div className="mt-3 pt-3 border-t border-indigo-800/50 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] text-amber-300/80 font-medium">
                      Customer balance pending: <span className="font-bold text-amber-400">₹{Number(car.salePendingBalance).toLocaleString('en-IN')}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) && (
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(car)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs shadow-md shadow-emerald-900/40 transition-all cursor-pointer"
                          title="Send WhatsApp Loan File Voucher"
                        >
                          <span>🟢</span>
                          <span>WhatsApp DSA</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleOpenInlineSettle}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-xs shadow-md shadow-amber-950/40 transition-all cursor-pointer"
                        title="Settle Customer Pending Balance"
                      >
                        <HandCoins size={14} />
                        <span>{isSettlingSale ? 'Close Settle' : 'Settle / Receive Pay'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Settlement Form: background car details stay fully visible */}
                {isSettlingSale && Number(car.salePendingBalance) > 0 && (
                  <div className="bg-indigo-900/70 p-4 rounded-xl border border-indigo-700 mt-3 space-y-3 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between border-b border-indigo-800/80 pb-2">
                      <div className="flex items-center gap-2">
                        <HandCoins size={16} className="text-amber-400" />
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider m-0">
                          Settle Pending Customer Payment
                        </h4>
                      </div>
                      <button 
                        type="button" 
                        onClick={() => setIsSettlingSale(false)}
                        className="text-indigo-300 hover:text-white p-1 rounded hover:bg-indigo-800 transition-colors"
                      >
                        <X size={15} />
                      </button>
                    </div>

                    {settleError && (
                      <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-800 text-red-200 text-xs font-medium flex items-center gap-1.5">
                        <AlertCircle size={14} className="shrink-0" />
                        <span>{settleError}</span>
                      </div>
                    )}

                    {settleSuccess && (
                      <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs font-medium flex items-center gap-1.5">
                        <CheckCircle2 size={14} className="shrink-0" />
                        <span>{settleSuccess}</span>
                      </div>
                    )}

                    <form onSubmit={handleInlineSettleSubmit} className="space-y-3">
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-[10px] font-bold text-indigo-200 uppercase tracking-wider">
                            Amount Received (₹) *
                          </label>
                          <button
                            type="button"
                            onClick={() => setSettleAmount(Number(car.salePendingBalance).toString())}
                            className="text-[10px] font-bold text-amber-300 hover:underline"
                          >
                            Pay Full (₹{Number(car.salePendingBalance).toLocaleString('en-IN')})
                          </button>
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400 font-bold text-sm">₹</span>
                          <input
                            type="number"
                            min="1"
                            max={Number(car.salePendingBalance)}
                            step="any"
                            required
                            value={settleAmount}
                            onChange={(e) => setSettleAmount(e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white font-bold text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                            placeholder="0"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
                          Payment Mode *
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleSettleModeChange('BANK')}
                            className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all ${
                              settleMode === 'BANK'
                                ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                                : 'bg-indigo-950/50 text-indigo-300 border-indigo-800 hover:bg-indigo-900'
                            }`}
                          >
                            <Landmark size={14} />
                            <span>Bank Account</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSettleModeChange('CASH')}
                            className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all ${
                              settleMode === 'CASH'
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                                : 'bg-indigo-950/50 text-indigo-300 border-indigo-800 hover:bg-indigo-900'
                            }`}
                          >
                            <Wallet size={14} />
                            <span>Cash Drawer</span>
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
                          Deposit Into Account *
                        </label>
                        <select
                          required
                          value={settleAccountId}
                          onChange={(e) => setSettleAccountId(e.target.value)}
                          className="w-full p-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white text-xs font-medium focus:ring-2 focus:ring-amber-400 outline-none"
                        >
                          <option value="">Select destination account...</option>
                          {settleMode === 'BANK' ? (
                            accounts.filter(a => a.type === 'BANK').map(acc => (
                              <option key={acc.id} value={acc.id}>
                                🏦 {acc.name} (Bal: ₹{Number(acc.currentBalance ?? acc.openingBalance ?? 0).toLocaleString('en-IN')})
                              </option>
                            ))
                          ) : (
                            accounts.filter(a => a.type === 'CASH').map(acc => (
                              <option key={acc.id} value={acc.id}>
                                💵 {acc.name} (Bal: ₹{Number(acc.currentBalance ?? acc.openingBalance ?? 0).toLocaleString('en-IN')})
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
                            Payment Date
                          </label>
                          <input
                            type="date"
                            required
                            value={settleDate}
                            onChange={(e) => setSettleDate(e.target.value)}
                            className="w-full p-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white text-xs font-medium focus:ring-2 focus:ring-amber-400 outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-indigo-200 uppercase tracking-wider mb-1">
                            Notes / Reference
                          </label>
                          <input
                            type="text"
                            value={settleNote}
                            onChange={(e) => setSettleNote(e.target.value)}
                            placeholder="Reference..."
                            className="w-full p-2 bg-indigo-950/80 border border-indigo-700 rounded-lg text-white text-xs font-medium focus:ring-2 focus:ring-amber-400 outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsSettlingSale(false)}
                          className="px-3 py-1.5 bg-indigo-950 hover:bg-indigo-900 text-indigo-300 text-xs font-bold rounded-lg transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingSettle || !settleAmount || !settleAccountId}
                          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg shadow transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <HandCoins size={14} />
                          <span>{isSubmittingSettle ? 'Recording...' : `Confirm & Receive ₹${(parseFloat(settleAmount) || 0).toLocaleString('en-IN')}`}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}
                
                {((actualSalePayments.length > 0) || (car.tokens && car.tokens.some(t => t.status === 'APPLIED'))) && (
                  <div className="col-span-2 mt-1 pt-3 border-t border-indigo-800/50">
                    <div className="flex justify-between items-center mb-2">
                      <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider">Payment Breakdown</div>
                      <div className="text-[10px] font-bold text-emerald-300 font-mono">Total: ₹{totalSalePaymentsReceived.toLocaleString('en-IN')}</div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {car.tokens && car.tokens.filter(t => t.status === 'APPLIED').map((tok, idx) => (
                        <div key={`tok-${idx}`} className="flex justify-between items-center text-xs">
                          <span className="text-indigo-200 flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
                            Token Applied ({tok.paymentMode || 'Advance'})
                          </span>
                          <span className="font-medium text-blue-300 font-mono">₹{Number(tok.amount).toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                      {actualSalePayments.map((tx, idx) => (
                        <div key={tx.id || idx} className="flex justify-between items-center text-xs">
                          <span className="text-indigo-200 flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/50"></span>
                            <span className="capitalize">{tx.accountName || tx.transactionMode} Payment</span>
                            {tx.date && (
                              <span className="text-[9px] text-indigo-400">
                                • {new Date(tx.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                              </span>
                            )}
                          </span>
                          <span className="font-medium text-emerald-300 font-mono">₹{Number(tx.amount).toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              
              <div className="bg-indigo-950/70 p-4 grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                    {partnerTotalProfit > 0 ? 'Total Vehicle Profit' : 'Net Profit'}
                  </div>
                  <div className="font-black text-lg text-emerald-400">₹{Number(car.profit).toLocaleString('en-IN')}</div>
                  {(totalRepairs + legacyRepairs) > 0 && (
                    <div className="text-[10px] text-indigo-200 mt-2 flex flex-col gap-1 bg-indigo-900/60 p-2 rounded border border-indigo-800/40">
                      <div className="flex justify-between items-center">
                        <span className="text-indigo-300">Gross Margin (વેચાણ - ખરીદી):</span>
                        <span className="font-bold font-mono text-emerald-300">₹{grossMargin.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-indigo-300">Repairs (સમારકામ ખર્ચ):</span>
                        <span className="font-bold font-mono text-rose-300">- ₹{(totalRepairs + legacyRepairs).toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  )}
                  {partnerTotalProfit > 0 && (
                    <div className="text-xs font-black text-emerald-300 mt-1 flex items-center gap-1.5">
                      <span>Firm Net Profit: ₹{Math.max(0, netOurProfit).toLocaleString('en-IN')}</span>
                    </div>
                  )}
                </div>
                {partnerTotalProfit > 0 && (
                  <div>
                    <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                      {isAnyFullSettled ? 'Partner Profit Paid' : 'Partner Profit Share'}
                    </div>
                    <div className="font-bold text-sm text-purple-400">- ₹{partnerTotalProfit.toLocaleString('en-IN')}</div>
                    <div className="text-xs font-bold text-indigo-300 mt-1">
                      <span>Partner Entitlement Settled</span>
                    </div>
                  </div>
                )}
                {car.partnerships && car.partnerships.length > 0 && (
                  <div className="col-span-2 mt-2 pt-3 border-t border-indigo-800/50">
                    <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-2">Partner Distribution Tracker</div>
                    <div className="flex flex-col gap-2">
                      {car.partnerships.map((p, i) => {
                        const partnerProfit = Math.round((Number(car.profit || 0) * (Number(p.profitSharePercentage) / 100)) * 100) / 100;
                        const capitalInvested = Number(p.paidAmount || 0);
                        const totalPayout = partnerProfit + capitalInvested;
                        
                        // Find all payout transactions made to this partner
                        const partnerPayouts = (car.profitPayouts || []).filter(t => {
                          if (p.partnerAccount?.name && t.description.includes(p.partnerAccount.name)) return true;
                          if (car.partnerships.length === 1 && (t.description.includes('Paid Full Settlement') || t.description.includes('Settlement'))) return true;
                          return false;
                        });

                        // Partner capital payments (e.g. AFEEL KOTAK MAHINDRA BANK Payment ₹1,80,500)
                        const partnerCapitalPayments = (car.partnerTransactions || []).filter(tx => 
                          p.partnerAccount?.name && tx.description.includes(p.partnerAccount.name)
                        );

                        // All payments made for this partner
                        const partnerAllPayments = [
                          ...partnerCapitalPayments.map(t => ({
                            id: t.id,
                            accountName: t.accountName || t.transactionMode,
                            amount: t.amount,
                            date: t.date,
                            isCapital: true
                          })),
                          ...partnerPayouts.map(t => ({
                            id: t.id,
                            accountName: t.accountName || t.transactionMode || 'Payment',
                            amount: t.amount,
                            date: t.date,
                            isCapital: false
                          }))
                        ];

                        const actualPaid = partnerPayouts.reduce((sum, t) => sum + Number(t.amount || 0), 0);
                        const remainingDue = Math.max(0, Math.round((totalPayout - actualPaid) * 100) / 100);
                        const hasFullSettlementTx = partnerPayouts.some(t => t.description?.includes('Full Settlement') || t.description?.includes('Paid Full Settlement'));
                        const isFullySettled = (remainingDue <= 0 && totalPayout > 0) || hasFullSettlementTx;
                        const isPartiallySettled = actualPaid > 0 && !isFullySettled;
                        const isPayingThis = payingProfitId === p.id;
                        
                        return (
                          <div key={i} className="flex flex-col gap-2 bg-indigo-900/50 p-3 rounded-lg border border-indigo-800/30">
                            <div className="flex justify-between items-start text-xs">
                              <div>
                                <span className="font-bold text-indigo-200">{p.partnerAccount?.name}</span>
                                <span className="text-indigo-400 ml-1">({Number(p.profitSharePercentage)}%)</span>
                              </div>
                              <div className="text-right flex flex-col items-end gap-1">
                                <span className="font-bold text-purple-300 text-sm">₹{totalPayout.toLocaleString('en-IN')}</span>
                                <span className="text-[9px] text-indigo-400 font-medium">
                                  (₹{capitalInvested.toLocaleString('en-IN')} Capital + ₹{partnerProfit.toLocaleString('en-IN')} Profit)
                                </span>
                                <div className="mt-1 flex flex-wrap items-center justify-end gap-1.5">
                                  {isFullySettled ? (
                                    <span className="text-[9px] font-bold text-emerald-400/90 bg-emerald-400/10 px-2 py-0.5 rounded-sm uppercase tracking-widest flex items-center gap-1">
                                      <CheckCircle2 size={11} /> Fully Paid ₹{actualPaid.toLocaleString('en-IN')}
                                    </span>
                                  ) : isPartiallySettled ? (
                                    <>
                                      <span className="text-[9px] font-bold text-emerald-400/90 bg-emerald-400/10 px-1.5 py-0.5 rounded-sm uppercase tracking-wider">
                                        Paid ₹{actualPaid.toLocaleString('en-IN')}
                                      </span>
                                      <span className="text-[9px] font-bold text-amber-300 bg-amber-400/15 px-1.5 py-0.5 rounded-sm uppercase tracking-wider">
                                        Pending ₹{remainingDue.toLocaleString('en-IN')}
                                      </span>
                                    </>
                                  ) : null}

                                  {!isPayingThis && (
                                    <div className="flex items-center gap-1">
                                      <button 
                                        type="button"
                                        onClick={() => {
                                          setPayingProfitId(p.id);
                                          setProfitPaymentAmount(remainingDue > 0 ? remainingDue.toString() : '');
                                          setIsFullSettlement(isFullySettled);
                                        }}
                                        className="text-[9px] font-bold text-white bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 rounded-sm uppercase tracking-wider transition-colors shadow-sm cursor-pointer"
                                      >
                                        Pay Settlement
                                      </button>
                                      {!isFullySettled && (
                                        <button 
                                          type="button"
                                          onClick={() => handleMarkSettled(p.id)}
                                          disabled={settlingPartnershipId === p.id}
                                          className="text-[9px] font-bold text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-700/50 px-2 py-1 rounded-sm transition-colors cursor-pointer"
                                          title="Mark as fully settled with no further balance due"
                                        >
                                          {settlingPartnershipId === p.id ? '...' : '✓ Settle in Full'}
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Payout Installments History */}
                            {partnerAllPayments.length > 0 && (
                              <div className="mt-1 pt-1.5 border-t border-indigo-800/40 flex flex-col gap-1">
                                <span className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider">Payments Made ({partnerAllPayments.length}):</span>
                                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-1">
                                  {partnerAllPayments.map((pt, pIdx) => (
                                    <div key={pt.id || pIdx} className="flex justify-between items-center text-[10px] text-indigo-200 bg-indigo-950/60 px-2 py-1 rounded border border-indigo-800/30">
                                      <span className="flex items-center gap-1.5">
                                        <span className={`w-1.5 h-1.5 rounded-full ${pt.isCapital ? 'bg-purple-400' : 'bg-emerald-400'}`}></span>
                                        <span className="font-medium">
                                          {pt.accountName || pt.transactionMode || 'Payment'}
                                          {pt.isCapital ? ' Payment' : ''}
                                        </span>
                                        {pt.date && (
                                          <span className="text-indigo-400 text-[9px]">
                                            • {new Date(pt.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                                          </span>
                                        )}
                                      </span>
                                      <span className="font-bold text-emerald-300 font-mono">₹{Number(pt.amount).toLocaleString('en-IN')}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            
                            {isPayingThis && (
                              <form onSubmit={(e) => handlePayPartnerProfit(e, p.id, remainingDue)} className="mt-1 pt-2 border-t border-indigo-800/50 flex flex-col gap-2">
                                {profitError && <div className="text-[10px] text-red-400 bg-red-400/10 p-1.5 rounded-md">{profitError}</div>}
                                <div className="flex gap-1 mb-1">
                                  <button type="button" onClick={() => { setProfitPayMode('CASH'); setProfitSourceAccountId(accounts.find(a => a.type === 'CASH')?.id || ''); }} className={`flex-1 py-1 rounded-md text-[9px] font-bold border transition-all ${profitPayMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-indigo-800/50 text-indigo-300 border-indigo-700 hover:bg-indigo-800'}`}>💵 Cash</button>
                                  <button type="button" onClick={() => { setProfitPayMode('BANK'); setProfitSourceAccountId(''); }} className={`flex-1 py-1 rounded-md text-[9px] font-bold border transition-all ${profitPayMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600' : 'bg-indigo-800/50 text-indigo-300 border-indigo-700 hover:bg-indigo-800'}`}>🏦 Bank</button>
                                </div>
                                {profitPayMode === 'CASH' ? (
                                  <>
                                    <div className="text-xs p-1.5 rounded-md bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-bold">💵 Cash (Auto-selected)</div>
                                    <input type="hidden" value={accounts.find(a => a.type === 'CASH')?.id || ''} />
                                  </>
                                ) : (
                                  <select 
                                    required
                                    value={profitSourceAccountId}
                                    onChange={(e) => setProfitSourceAccountId(e.target.value)}
                                    className="text-xs p-1.5 rounded-md border border-indigo-700 bg-indigo-800/50 text-indigo-100 font-medium outline-none focus:ring-2 focus:ring-indigo-500/50"
                                  >
                                    <option value="">Select Bank Account...</option>
                                    {accounts.filter(a => a.type === 'BANK').map(acc => (
                                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                                    ))}
                                  </select>
                                )}
                                <div>
                                  <div className="flex items-center gap-2 mb-2 bg-indigo-950/60 p-1.5 rounded border border-indigo-800/40">
                                    <input 
                                      type="checkbox"
                                      id={`fullSettle-${p.id}`}
                                      checked={isFullSettlement}
                                      onChange={(e) => setIsFullSettlement(e.target.checked)}
                                      className="rounded text-emerald-500 focus:ring-0 cursor-pointer"
                                    />
                                    <label htmlFor={`fullSettle-${p.id}`} className="text-[10px] text-indigo-200 font-medium cursor-pointer select-none">
                                      Full & Final Settlement (આખરી પતાવટ)
                                    </label>
                                  </div>
                                  <label className="text-[10px] text-indigo-300 font-medium mb-1 block">
                                    Payment Amount (₹) {remainingDue > 0 ? `— Pending: ₹${remainingDue.toLocaleString('en-IN')}` : ''}
                                  </label>
                                  <input 
                                    type="text"
                                    inputMode="decimal"
                                    required
                                    value={profitPaymentAmount}
                                    onChange={(e) => setProfitPaymentAmount(handleAmountFormat(e.target.value))}
                                    className="w-full text-xs p-1.5 rounded-md border border-indigo-700 bg-indigo-800/50 text-indigo-100 font-bold outline-none focus:ring-2 focus:ring-indigo-500/50"
                                    placeholder={remainingDue > 0 ? `Max: ${remainingDue}` : "Enter payment amount"}
                                  />
                                </div>
                                {(() => {
                                  const amt = parseFloat((profitPaymentAmount || '0').replace(/,/g, ''));
                                  if (!isNaN(amt) && amt > 0) {
                                    const remainingAfter = Math.max(0, Math.round(((remainingDue > 0 ? remainingDue : 0) - amt) * 100) / 100);
                                    return (
                                      <div className="text-[10px] text-indigo-200 bg-indigo-950/70 p-2 rounded-md border border-indigo-800 flex justify-between items-center">
                                        <span>Paying: <strong className="text-emerald-400 font-bold">₹{amt.toLocaleString('en-IN')}</strong></span>
                                        {remainingDue > 0 && (
                                          <span>Pending After: <strong className={remainingAfter > 0 ? "text-amber-400 font-bold" : "text-emerald-400 font-bold"}>₹{remainingAfter.toLocaleString('en-IN')}</strong></span>
                                        )}
                                      </div>
                                    );
                                  }
                                  return null;
                                })()}
                                <div className="flex gap-2">
                                  <button type="submit" disabled={isSubmitting} className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white text-[10px] uppercase tracking-wider font-bold py-1.5 rounded-md transition-colors cursor-pointer">
                                    {isSubmitting ? '...' : 'Confirm Payment'}
                                  </button>
                                  <button type="button" onClick={() => { setPayingProfitId(null); setProfitPaymentAmount(''); }} className="flex-1 bg-indigo-800 hover:bg-indigo-700 text-indigo-200 text-[10px] uppercase tracking-wider font-bold py-1.5 rounded-md transition-colors cursor-pointer">
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          
          {/* Main Financials Card */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center gap-3">
              <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg">
                <IndianRupee size={20} />
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Investment (Cost)</div>
                <div className="text-xl font-black text-slate-900">₹{(car.totalCost || calculatedTotalCost).toLocaleString('en-IN')}</div>
              </div>
            </div>
            
            <div className="bg-slate-50 p-4 flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:divide-x divide-slate-200">
                <div>
                  <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Purchase Price</div>
                  <div className="font-bold text-sm text-slate-700">₹{car.purchasePrice.toLocaleString('en-IN')}</div>
                  {car.purchaseDate && (
                    <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-1">
                      <Calendar size={10} /> {new Date(car.purchaseDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                  )}
                </div>

                <div className="sm:pl-4">
                  <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Total Repairs</div>
                  <div className="font-bold text-sm text-red-500">+ ₹{(totalRepairs + legacyRepairs).toLocaleString('en-IN')}</div>
                </div>
              </div>

              {firmPayments.length > 0 && (
                <div className="mt-1 pt-3 border-t border-slate-200/80 flex flex-col gap-1.5">
                  <div className="text-[9px] font-bold text-indigo-500 uppercase tracking-wider mb-0.5">Firm's Payments</div>
                  {firmPayments.map((tx, idx) => (
                    <div key={idx} className="flex justify-between items-center text-[10px]">
                      <span className="text-slate-600 font-medium flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400"></span>
                        <span className="capitalize">{tx.accountName || tx.transactionMode}</span>
                      </span>
                      <span className="font-bold text-indigo-700 font-mono">₹{tx.amount.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}

              {(Number(car.purchasePendingBalance) > 0) && (
                <div className="p-4 bg-amber-50 rounded-xl border border-amber-200/60 w-full shadow-sm mt-1">
                  <div className="flex justify-between items-center mb-1">
                    <div className="text-[9px] font-bold text-amber-600 uppercase tracking-widest">Pending (Not Paid)</div>
                    {!isPaying && (
                      <button 
                        onClick={() => { setIsPaying(true); setAmount(car.purchasePendingBalance.toString()); }}
                        className="text-[10px] font-bold bg-amber-100 text-amber-700 px-3 py-1.5 rounded-md hover:bg-amber-200 transition-colors"
                      >
                        Pay Now
                      </button>
                    )}
                  </div>
                  <div className="text-base font-black text-amber-700 mb-2">₹{Number(car.purchasePendingBalance).toLocaleString('en-IN')}</div>
                  
                  {isPaying && (
                    <form onSubmit={handlePayPending} className="flex flex-col gap-3 mt-4 pt-4 border-t border-amber-200/60">
                      {error && <div className="text-[10px] text-red-600 bg-red-50 p-2 rounded-md">{error}</div>}
                      <div className="flex gap-2 mb-2">
                        <button type="button" onClick={() => { setPayMode('CASH'); setSourceAccountId(accounts.find(a => a.type === 'CASH')?.id || ''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${payMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>💵 Cash</button>
                        <button type="button" onClick={() => { setPayMode('BANK'); setSourceAccountId(''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${payMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>🏦 Bank</button>
                        <button type="button" onClick={() => { setPayMode('AGENT'); setSourceAccountId(''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${payMode === 'AGENT' ? 'bg-amber-600 text-white border-amber-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>👤 Agent</button>
                      </div>
                      {payMode === 'CASH' ? (
                        <>
                          <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-700 flex items-center gap-1.5">💵 Cash Account (Auto-selected)</div>
                        </>
                      ) : (
                        <select 
                          required
                          value={sourceAccountId}
                          onChange={(e) => setSourceAccountId(e.target.value)}
                          className="text-sm p-2 rounded-lg border border-amber-300 bg-white font-medium outline-none focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500"
                        >
                          <option value="">Select {payMode === 'AGENT' ? 'Agent' : 'Bank'} Account...</option>
                          {accounts.filter(a => payMode === 'AGENT' ? (a.type === 'DSA_AGENT' || a.type === 'FINANCIER') : a.type === 'BANK').map(acc => (
                            <option key={acc.id} value={acc.id}>{acc.name}</option>
                          ))}
                        </select>
                      )}
                      <input 
                        type="text"
                        inputMode="decimal"
                        required
                        value={amount}
                        onChange={(e) => setAmount(handleAmountFormat(e.target.value))}
                        className="text-sm p-2 rounded-lg border border-amber-300 bg-white font-bold outline-none focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500"
                        placeholder="Amount to pay"
                      />
                      <div className="flex flex-col gap-2 mt-2">
                        <button type="submit" disabled={isSubmitting} className="w-full bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold py-2.5 rounded-lg transition-colors">
                          {isSubmitting ? 'Processing...' : 'Confirm Payment'}
                        </button>
                        <button type="button" onClick={() => setIsPaying(false)} className="w-full py-2.5 text-slate-500 hover:text-slate-700 hover:bg-amber-100/50 rounded-lg text-xs font-bold transition-colors">
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Partner Details */}
          {car.partnerships && car.partnerships.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Handshake size={14} /> Partnership Details
              </h3>
              <div className="space-y-3">
                {car.partnerships.map(p => {
                  const invested = Number(p.investmentAmount);
                  const paid = Number(p.paidAmount || 0);
                  const unpaid = invested - paid;
                  const isPayingThis = payingPartnerId === p.id;
                  
                  return (
                    <div key={p.id} className="bg-purple-50/50 border border-purple-100 rounded-xl p-4 flex flex-col gap-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="font-bold text-purple-900">{p.partnerAccount?.name || 'Unknown Partner'}</div>
                          <div className="text-xs font-medium text-purple-600 mt-0.5">
                            {Number(p.profitSharePercentage)}% Profit Share
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[9px] font-bold text-purple-400 uppercase tracking-wider">Invested</div>
                          <div className="font-bold text-sm text-purple-700">₹{invested.toLocaleString('en-IN')}</div>
                        </div>
                      </div>

                      {unpaid > 0 && car.status === 'SOLD' && (
                        <div className="mt-2 pt-2 border-t border-purple-100/70 text-[11px] text-purple-700 bg-purple-50/80 p-2.5 rounded-lg flex items-center justify-between">
                          <div>
                            <span className="font-bold">Initial Capital Unpaid:</span> ₹{unpaid.toLocaleString('en-IN')}
                            <p className="text-[10px] text-purple-500 mt-0.5">Vehicle is sold; partner capital return is tracked in Distribution above.</p>
                          </div>
                        </div>
                      )}

                      {unpaid > 0 && car.status !== 'SOLD' && (
                        <div className="mt-2 pt-3 border-t border-purple-100 flex flex-col gap-2">
                          <div className="flex justify-between items-center">
                            <div>
                              <div className="text-[10px] font-bold text-purple-600 uppercase tracking-wider">Partner Capital Due</div>
                              <div className="text-[9px] text-purple-400">પાર્ટનર પાસેથી મૂડી લેવાની બાકી</div>
                            </div>
                            {!isPayingThis && (
                              <button 
                                onClick={() => { setPayingPartnerId(p.id); setPartnerAmount(unpaid.toString()); }}
                                className="text-[10px] font-bold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 px-3 py-1.5 rounded-md transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                + Receive Capital (મૂડી મેળવો)
                              </button>
                            )}
                          </div>
                          <div className="text-sm font-black text-purple-700">₹{unpaid.toLocaleString('en-IN')}</div>
                          
                          {isPayingThis && (
                            <form onSubmit={(e) => handlePayPartnerPending(e, p.id)} className="flex flex-col gap-3 mt-2 bg-purple-50 p-3 rounded-lg border border-purple-200">
                              <div className="text-[11px] font-bold text-purple-900">
                                Record Capital Received from {p.partnerAccount?.name}
                              </div>
                              <div className="text-[10px] text-purple-600">
                                આ રકમ પેઢીના ગલ્લા અથવા બેંક ખાતામાં જમા થશે. (પાર્ટનરને ચુકવણી નથી)
                              </div>
                              {partnerError && <div className="text-[10px] text-red-600 bg-red-50 p-2 rounded-md">{partnerError}</div>}
                              <div className="flex gap-2 mb-2">
                                <button type="button" onClick={() => { setPartnerPayMode('CASH'); setPartnerSourceAccountId(accounts.find(a => a.type === 'CASH')?.id || ''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${partnerPayMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>💵 Cash Drawer</button>
                                <button type="button" onClick={() => { setPartnerPayMode('BANK'); setPartnerSourceAccountId(''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${partnerPayMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>🏦 Bank Account</button>
                              </div>
                              {partnerPayMode === 'CASH' ? (
                                <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-700 flex items-center gap-1.5">💵 Cash Account (Auto-selected)</div>
                              ) : (
                                <select 
                                  required
                                  value={partnerSourceAccountId}
                                  onChange={(e) => setPartnerSourceAccountId(e.target.value)}
                                  className="text-sm p-2 rounded-lg border border-purple-300 bg-white font-medium outline-none focus:ring-4 focus:ring-purple-500/10 focus:border-purple-500"
                                >
                                  <option value="">Select Receiving Bank Account...</option>
                                  {accounts.filter(a => a.type === 'BANK').map(acc => (
                                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                                  ))}
                                </select>
                              )}
                              <input 
                                type="text"
                                inputMode="decimal"
                                required
                                value={partnerAmount}
                                onChange={(e) => setPartnerAmount(handleAmountFormat(e.target.value))}
                                className="text-sm p-2 rounded-lg border border-purple-300 bg-white font-bold outline-none focus:ring-4 focus:ring-purple-500/10 focus:border-purple-500"
                                placeholder="Amount Received from Partner"
                              />
                              <div className="flex flex-col gap-2 mt-1">
                                <button type="submit" disabled={isSubmitting} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold py-2.5 rounded-lg transition-colors cursor-pointer">
                                  {isSubmitting ? 'Recording...' : 'Confirm Received Capital (મૂડી જમા લો)'}
                                </button>
                                <button type="button" onClick={() => setPayingPartnerId(null)} className="w-full py-2 text-slate-500 hover:text-slate-700 hover:bg-purple-100/50 rounded-lg text-xs font-bold transition-colors cursor-pointer">
                                  Cancel
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tokens & Bookings */}
          {car.tokens && car.tokens.length > 0 && (
            <div className="mb-6">
              <h3 className="text-xs font-bold text-blue-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <FileText size={14} /> Tokens & Bookings
              </h3>
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
                {car.tokens.map(token => {
                  const isEditingThis = editingToken?.id === token.id;

                  return (
                    <div key={token.id} className="transition-all">
                      {isEditingThis ? (
                        <form onSubmit={handleSaveTokenEdit} className="p-4 bg-blue-50/70 border-b border-blue-200 flex flex-col gap-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                              <Pencil size={13} className="text-blue-600" />
                              Edit Token / Transfer Car
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingToken(null)}
                              className="text-slate-400 hover:text-slate-600 p-1"
                            >
                              <X size={15} />
                            </button>
                          </div>

                          {tokenEditError && (
                            <div className="p-2.5 bg-red-100 border border-red-300 text-red-700 text-xs rounded-lg font-bold">
                              {tokenEditError}
                            </div>
                          )}

                          {/* Vehicle Reassignment Dropdown */}
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1 flex items-center gap-1">
                              <ArrowRightLeft size={11} className="text-blue-600" />
                              Assigned Vehicle (Transfer Token)
                            </label>
                            <select
                              value={tokenEditForm.vehicleId}
                              onChange={e => setTokenEditForm({...tokenEditForm, vehicleId: e.target.value})}
                              required
                              className="w-full bg-white border border-blue-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                            >
                              <option value={car.id}>
                                Current: {car.make} {car.model} ({car.registration || 'UNREGISTERED'})
                              </option>
                              {inStock.filter(v => v.id !== car.id).map(v => (
                                <option key={v.id} value={v.id}>
                                  Transfer To: {v.make} {v.model} ({v.registration || 'UNREGISTERED'})
                                </option>
                              ))}
                            </select>
                            {tokenEditForm.vehicleId !== car.id && (
                              <p className="text-[10px] text-blue-700 font-semibold mt-1">
                                ℹ️ Saving will transfer this booking to the selected car and update your ledger.
                              </p>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Customer Name *</label>
                              <input
                                type="text"
                                required
                                value={tokenEditForm.customerName}
                                onChange={e => setTokenEditForm({...tokenEditForm, customerName: e.target.value})}
                                className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none capitalize"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Customer Mobile</label>
                              <input
                                type="tel"
                                value={tokenEditForm.customerMobile}
                                onChange={e => setTokenEditForm({...tokenEditForm, customerMobile: e.target.value})}
                                placeholder="Optional"
                                className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Token Amount (₹) *</label>
                              <input
                                type="text"
                                inputMode="decimal"
                                required
                                value={tokenEditForm.amount}
                                onChange={e => setTokenEditForm({...tokenEditForm, amount: handleAmountFormat(e.target.value)})}
                                className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Agreed Sale Price (₹)</label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={tokenEditForm.agreedSalePrice}
                                onChange={e => setTokenEditForm({...tokenEditForm, agreedSalePrice: handleAmountFormat(e.target.value)})}
                                placeholder="Optional"
                                className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Date *</label>
                              <input
                                type="date"
                                required
                                value={tokenEditForm.date}
                                onChange={e => setTokenEditForm({...tokenEditForm, date: e.target.value})}
                                className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Status</label>
                              <select
                                value={tokenEditForm.status}
                                onChange={e => setTokenEditForm({...tokenEditForm, status: e.target.value})}
                                className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                              >
                                <option value="ACTIVE">ACTIVE</option>
                                <option value="FORFEITED">FORFEITED</option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">Payment Account *</label>
                            <select
                              required
                              value={tokenEditForm.paymentAccountId}
                              onChange={e => {
                                const acc = accounts.find(a => a.id === e.target.value);
                                setTokenEditForm({
                                  ...tokenEditForm,
                                  paymentAccountId: e.target.value,
                                  paymentMode: acc?.type === 'BANK' ? 'BANK' : 'CASH'
                                });
                              }}
                              className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                            >
                              <option value="">Select Account</option>
                              {accounts.filter(a => a.type === 'CASH' || a.type === 'BANK').map(acc => (
                                <option key={acc.id} value={acc.id}>{acc.name} ({acc.type})</option>
                              ))}
                            </select>
                          </div>

                          <div className="flex gap-2 mt-2">
                            <button
                              type="submit"
                              disabled={isSubmittingTokenEdit}
                              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
                            >
                              {isSubmittingTokenEdit ? 'Saving...' : 'Save Token Changes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingToken(null)}
                              className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold rounded-lg text-xs transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className={`p-4 flex flex-col gap-3 ${token.status === 'FORFEITED' ? 'bg-red-50/30' : token.status === 'APPLIED' ? 'bg-emerald-50/30' : 'bg-blue-50/30'}`}>
                          {/* Top Row: Customer Info & Amount */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <div className={`p-2 rounded-lg mt-0.5 shrink-0 ${token.status === 'FORFEITED' ? 'bg-red-100 text-red-600' : token.status === 'APPLIED' ? 'bg-emerald-100 text-emerald-600' : 'bg-blue-100 text-blue-600'}`}>
                                <FileText size={16} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-sm text-slate-800 break-words">{token.customerName}</div>
                                <div className="text-xs font-medium text-slate-500 mt-0.5">
                                  {new Date(token.date).toLocaleDateString('en-GB')} {token.customerMobile ? `• ${token.customerMobile}` : ''}
                                </div>
                                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${token.status === 'FORFEITED' ? 'bg-red-100 text-red-700 border-red-200' : token.status === 'APPLIED' ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-blue-100 text-blue-700 border-blue-200'}`}>
                                    {token.status}
                                  </span>
                                  {token.paymentMode && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                                      {token.paymentMode === 'SPLIT' ? '⚡ Split Payment' : token.paymentMode === 'CASH' ? '💵 Cash' : '🏦 Bank'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 text-right">
                              <span className="font-black text-lg text-slate-900 block leading-tight">
                                ₹{Number(token.amount).toLocaleString('en-IN')}
                              </span>
                              {token.agreedSalePrice && (
                                <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block mt-0.5">
                                  Sale: ₹{Number(token.agreedSalePrice).toLocaleString('en-IN')}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Action Buttons Row */}
                          {token.status !== 'APPLIED' && (
                            <div className="flex items-center gap-2 pt-2.5 border-t border-slate-200/80">
                              <button
                                type="button"
                                onClick={() => startEditingToken(token)}
                                className="flex-1 py-1.5 px-2 text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow-xs transition-colors"
                                title="Edit Token Details or Transfer to Another Car"
                              >
                                <Pencil size={12} />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                disabled={isDeletingTokenId === token.id}
                                onClick={() => handleDeleteTokenClick(token)}
                                className="flex-1 py-1.5 px-2 text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow-xs transition-colors disabled:opacity-50"
                                title="Delete Token and Reverse Transaction"
                              >
                                <Trash2 size={12} />
                                <span>Delete</span>
                              </button>

                              {token.status === 'ACTIVE' && (
                                <button 
                                  type="button"
                                  onClick={async () => {
                                    if(confirm(`Are you sure you want to FORFEIT ${token.customerName}'s token? This will permanently mark ₹${Number(token.amount).toLocaleString('en-IN')} as firm income.`)) {
                                      const res = await forfeitToken(token.id);
                                      if (res.success) {
                                        alert('Token forfeited successfully!');
                                        router.refresh();
                                        onClose();
                                      } else {
                                        alert(res.error || 'Failed to forfeit token');
                                      }
                                    }
                                  }}
                                  className="flex-1 py-1.5 px-2 text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg flex items-center justify-center transition-colors uppercase tracking-wider whitespace-nowrap shadow-xs"
                                >
                                  Forfeit (Income)
                                </button>
                              )}

                              {token.status === 'FORFEITED' && (
                                <button
                                  type="button"
                                  onClick={() => handleReactivateTokenClick(token)}
                                  className="flex-1 py-1.5 px-2 text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg flex items-center justify-center transition-colors uppercase tracking-wider whitespace-nowrap shadow-xs"
                                >
                                  Re-Activate
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Document Verification */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2 m-0">
                <FolderCheck size={14} /> Document Verification
              </h3>
              <div className="text-[10px] font-bold uppercase tracking-widest bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
                {receivedDocs.length} / {REQUIRED_DOCS.length} Received
              </div>
            </div>
            
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {REQUIRED_DOCS.map(doc => {
                const isReceived = receivedDocs.includes(doc);
                return (
                  <button
                    key={doc}
                    onClick={() => toggleDocument(doc)}
                    className={`flex items-center justify-between p-3 rounded-lg border transition-all text-left ${
                      isReceived 
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-inner' 
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    <span className="text-xs font-bold tracking-tight">{doc}</span>
                    <div className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                      isReceived ? 'bg-emerald-500 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                    }`}>
                      {isReceived && <CheckCircle2 size={10} strokeWidth={4} />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Repair Details */}
          <div>
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
              <Wrench size={14} /> Repair & Expense Log
            </h3>
            
            {(!car.expenses || car.expenses.length === 0) && !car.isLegacy ? (
              <div className="bg-slate-50 border border-slate-200 border-dashed rounded-xl p-6 text-center text-sm font-medium text-slate-500">
                No repairs or expenses recorded yet.
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
                {car.isLegacy && legacyRepairs > 0 && (
                  <div className="p-4 flex justify-between items-center bg-amber-50/30">
                    <div className="flex items-center gap-3">
                      <div className="p-1.5 bg-amber-100 text-amber-600 rounded-md">
                        <FileText size={14} />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-slate-700">Legacy Repairs</div>
                        <div className="text-xs text-slate-500">Imported total</div>
                      </div>
                    </div>
                    <div className="font-bold text-sm text-amber-600">
                      ₹{legacyRepairs.toLocaleString('en-IN')}
                    </div>
                  </div>
                )}
                
                {car.expenses?.map(exp => (
                  <div key={exp.id} className="p-4 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className="p-1.5 bg-red-50 text-red-500 rounded-md">
                        <Wrench size={14} />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-slate-700">{exp.description || 'Repair Expense'}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(exp.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </div>
                      </div>
                    </div>
                    <div className="font-bold text-sm text-red-500">
                      ₹{Number(exp.amount).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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
