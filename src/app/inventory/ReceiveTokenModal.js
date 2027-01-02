'use client'

import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  User,
  Phone,
  IndianRupee,
  CreditCard,
  CarFront,
  PlusCircle,
  Trash2,
  ArrowRight,
  ArrowLeft,
  FileText,
  Fingerprint,
  CheckCircle2,
  RefreshCw,
  Check,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { addToken } from '@/actions/tokens';
import { handleAmountFormat } from '@/lib/amountHelper';
import VehicleSearchSelect from '@/components/VehicleSearchSelect';
import PartyTypeToggle from '@/components/PartyTypeToggle';
import DocumentUploader from '@/components/DocumentUploader';
import DealProgressStepper from '@/components/DealProgressStepper';
import { cleanupPendingUploads } from '@/lib/shareHelper';
import { generateVehicleAgreement } from '@/actions/agreements';
import AgreementPreviewModal from './AgreementPreviewModal';
import toast from 'react-hot-toast';

function getLocalDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function ReceiveTokenModal({ isOpen, onClose, vehicle, inStock = [], accounts = [] }) {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(1); // 1: Deal & Amount, 2: Docs & List, 3: PDF & e-Sign
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadState, setUploadState] = useState({ active: 0, total: 0 });
  const isUploadingDocs = uploadState.active > 0;
  const [error, setError] = useState(null);
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [saleAmount, setSaleAmount] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [partyType, setPartyType] = useState('CUSTOMER');
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [mounted, setMounted] = useState(false);

  const [savedTokenInfo, setSavedTokenInfo] = useState(null);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [previewVehicleLabel, setPreviewVehicleLabel] = useState('');
  const [agreementModalOpen, setAgreementModalOpen] = useState(false);
  const [isRetryingAgreement, setIsRetryingAgreement] = useState(false);

  const bodyRef = useRef(null);
  const isSubmittingRef = useRef(false);
  const lastFormDataRef = useRef(null);

  const defaultCashAcc = accounts?.find((a) => a.type === 'CASH')?.id || '';
  const [payments, setPayments] = useState([
    { id: 1, mode: 'CASH', accountId: defaultCashAcc, amount: '', date: getLocalDateString() },
  ]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const cashAcc = accounts?.find((a) => a.type === 'CASH')?.id || '';
      setCurrentStep(1);
      setPayments([
        { id: Date.now(), mode: 'CASH', accountId: cashAcc, amount: '', date: getLocalDateString() },
      ]);
      setCustomerName('');
      setCustomerMobile('');
      setSaleAmount('');
      setPartyType('CUSTOMER');
      setUploadedDocs([]);
      setError(null);
      setDuplicateWarning(null);
      setSavedTokenInfo(null);
      setPreviewAgreement(null);
      setPreviewVehicleLabel('');
      setAgreementModalOpen(false);
      if (vehicle) {
        setSelectedVehicleId(vehicle.id);
      } else {
        setSelectedVehicleId('');
      }
    }
  }, [isOpen, accounts, vehicle]);

  if (!isOpen || !mounted) {
    if (previewAgreement && agreementModalOpen && mounted) {
      return (
        <AgreementPreviewModal
          isOpen={true}
          onClose={() => {
            setAgreementModalOpen(false);
            setPreviewAgreement(null);
          }}
          agreement={previewAgreement}
          vehicleLabel={previewVehicleLabel}
          onAgreementUpdated={setPreviewAgreement}
        />
      );
    }
    return null;
  }

  const activeVehicle = vehicle || inStock.find((v) => v.id === selectedVehicleId);
  const activeVehicleId = activeVehicle?.id || '';
  const existingActiveToken = activeVehicle?.tokens?.find((t) => t.status === 'ACTIVE');

  const addPayment = () => {
    const hasCash = payments.some((p) => p.mode === 'CASH');
    const nextMode = hasCash ? 'BANK' : 'CASH';
    const nextAccId =
      nextMode === 'CASH'
        ? accounts?.find((a) => a.type === 'CASH')?.id || ''
        : accounts?.find((a) => a.type === 'BANK')?.id || '';

    setPayments((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        mode: nextMode,
        accountId: nextAccId,
        amount: '',
        date: getLocalDateString(),
      },
    ]);
  };

  const removePayment = (id) => {
    setPayments((prev) => prev.filter((p) => p.id !== id));
  };

  const updatePayment = (id, field, value) => {
    setPayments((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        if (field === 'mode') {
          const nextAccId =
            value === 'CASH'
              ? accounts?.find((a) => a.type === 'CASH')?.id || ''
              : accounts?.find((a) => a.type === 'BANK')?.id || '';
          return { ...p, mode: value, accountId: nextAccId };
        }
        return { ...p, [field]: value };
      })
    );
  };

  const totalTokenAmount = payments.reduce((sum, p) => {
    const val = parseFloat((p.amount || '').toString().replace(/,/g, '')) || 0;
    return sum + val;
  }, 0);

  const numericSaleAmount = parseFloat((saleAmount || '').toString().replace(/,/g, '')) || 0;
  const remainingToCollect = Math.max(0, numericSaleAmount - totalTokenAmount);

  const goToStep = (step) => {
    setCurrentStep(step);
    setError(null);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  };

  const validateStep1 = () => {
    if (!activeVehicleId) {
      setError('Please select a vehicle to receive token for.');
      return false;
    }
    if (!customerName.trim()) {
      setError(partyType === 'DEALER' ? 'Please enter Dealer Name.' : 'Please enter Customer Name.');
      return false;
    }
    const cleanMob = customerMobile.trim();
    if (partyType === 'CUSTOMER' && !/^[6-9]\d{9}$/.test(cleanMob)) {
      setError('Please enter a valid 10-digit Indian Customer Mobile Number (starting with 6-9).');
      return false;
    }
    if (partyType === 'DEALER' && cleanMob && !/^[6-9]\d{9}$/.test(cleanMob)) {
      setError('Please enter a valid 10-digit Indian Dealer Mobile Number (or leave blank).');
      return false;
    }
    if (totalTokenAmount <= 0) {
      setError('Please enter a valid token amount.');
      return false;
    }
    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      const pAmt = parseFloat((p.amount || '').toString().replace(/,/g, '')) || 0;
      if (pAmt <= 0) {
        setError(`Please enter a valid amount for Payment #${i + 1}.`);
        return false;
      }
      if (!p.accountId) {
        setError(`Please select a deposit account for Payment #${i + 1}.`);
        return false;
      }
    }
    return true;
  };

  const handleNextToDocs = () => {
    if (!validateStep1()) return;
    goToStep(2);
  };

  const executeSubmit = async (formData) => {
    setIsSubmitting(true);
    setError(null);

    const result = await addToken(formData);

    if (result.success) {
      toast.success('Token recorded successfully!');
      router.refresh();

      if (partyType === 'CUSTOMER' && result.token?.id) {
        const label = activeVehicle
          ? `${activeVehicle.make} ${activeVehicle.model} (${activeVehicle.registration || 'UNREG'})`
          : '';
        setSavedTokenInfo({
          tokenId: result.token.id,
          vehicleId: activeVehicleId,
          customerName: customerName.trim(),
          amount: totalTokenAmount,
          docsCount: uploadedDocs.length,
        });
        setPreviewVehicleLabel(label);
        setDuplicateWarning(null);
        goToStep(3);

        const agrRes = await generateVehicleAgreement({
          vehicleId: activeVehicleId,
          tokenId: result.token.id,
          agreementType: 'BOOKING_TOKEN',
        });
        if (agrRes?.success && agrRes.agreement) {
          setPreviewAgreement(agrRes.agreement);
          setAgreementModalOpen(true);
        } else {
          toast.error(agrRes?.error || 'Token saved, but receipt PDF failed. You can retry on Step 3.');
        }
      } else {
        onClose?.();
      }
    } else if (result.isAlreadyBooked) {
      setDuplicateWarning(result.existingToken);
      setError(result.error);
    } else {
      setError(result.error || 'Failed to record token.');
    }

    isSubmittingRef.current = false;
    setIsSubmitting(false);
  };

  const buildFormData = () => {
    const formData = new FormData();
    formData.set('vehicleId', activeVehicleId);
    formData.set('partyType', partyType);
    formData.set('customerName', customerName.trim());
    if (customerMobile.trim()) formData.set('customerMobile', customerMobile.trim());
    formData.set('uploadedDocsJson', JSON.stringify(uploadedDocs));
    formData.set('amount', totalTokenAmount.toString());
    if (saleAmount) {
      formData.set('agreedSalePrice', saleAmount.replace(/,/g, ''));
    }

    formData.set('paymentMode', payments.length > 1 ? 'SPLIT' : payments[0].mode);
    formData.set('paymentAccountId', payments[0].accountId);
    formData.set('date', payments[0].date);

    payments.forEach((p) => {
      formData.append('paymentModes', p.mode);
      formData.append('paymentAccountIds', p.accountId);
      formData.append('paymentAmounts', (p.amount || '').toString().replace(/,/g, ''));
      formData.append('paymentDates', p.date);
    });
    return formData;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (currentStep === 1) {
      handleNextToDocs();
      return;
    }
    if (currentStep === 3) {
      onClose?.();
      return;
    }
    if (!validateStep1()) {
      goToStep(1);
      return;
    }

    isSubmittingRef.current = true;
    const formData = buildFormData();
    lastFormDataRef.current = formData;
    await executeSubmit(formData);
  };

  const handleConfirmAction = async (actionType) => {
    if (!lastFormDataRef.current || isSubmittingRef.current) return;
    isSubmittingRef.current = true;

    const formData = new FormData();
    for (const [key, value] of lastFormDataRef.current.entries()) {
      formData.append(key, value);
    }

    if (actionType === 'OVERRIDE') {
      formData.set('overrideExisting', 'true');
    } else if (actionType === 'CONFIRM_DUPLICATE') {
      formData.set('confirmDuplicate', 'true');
    }

    await executeSubmit(formData);
  };

  const handleRetryAgreement = async () => {
    if (!savedTokenInfo?.tokenId || isRetryingAgreement) return;
    setIsRetryingAgreement(true);
    try {
      const agrRes = await generateVehicleAgreement({
        vehicleId: savedTokenInfo.vehicleId,
        tokenId: savedTokenInfo.tokenId,
        agreementType: 'BOOKING_TOKEN',
      });
      if (agrRes?.success && agrRes.agreement) {
        setPreviewAgreement(agrRes.agreement);
        setAgreementModalOpen(true);
      } else {
        toast.error(agrRes?.error || 'Could not generate booking receipt PDF.');
      }
    } finally {
      setIsRetryingAgreement(false);
    }
  };

  const handleDiscardClose = () => {
    if (currentStep === 3) {
      onClose?.();
      return;
    }
    cleanupPendingUploads(uploadedDocs);
    setUploadedDocs([]);
    onClose?.();
  };

  return createPortal(
    <>
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100001] flex justify-center items-end sm:items-center p-0 sm:p-4"
        onClick={handleDiscardClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Receive Advance Token"
          className="bg-white w-full max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-4 duration-300"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Drag Indicator */}
          <div className="sm:hidden flex justify-center pt-3 pb-1 bg-white shrink-0">
            <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
          </div>

          {/* Header */}
          <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-200 bg-white flex justify-between items-start shrink-0">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight m-0">
                  Receive Advance Token
                </h2>
                {payments.length > 1 && (
                  <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200">
                    Split Mode
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs sm:text-sm font-bold text-slate-500">
                  {activeVehicle
                    ? `${activeVehicle.make} ${activeVehicle.model}${activeVehicle.year ? ` (${activeVehicle.year})` : ''} (${(activeVehicle.registration || 'UNREGISTERED').toUpperCase()})`
                    : 'Select a vehicle below'}
                </span>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close Receive Token modal"
              onClick={handleDiscardClose}
              className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          <DealProgressStepper
            partyType={partyType}
            hasDealInfo={Boolean(activeVehicleId && customerName.trim() && totalTokenAmount > 0)}
            hasDocs={uploadedDocs.length > 0}
            activeStep={currentStep}
            onStepClick={(step) => {
              if (step === 1 && currentStep !== 3) goToStep(1);
              if (step === 2 && currentStep === 1) handleNextToDocs();
            }}
          />

          {/* Scrollable Content */}
          <div ref={bodyRef} className="flex-1 overflow-y-auto p-4 sm:p-6">
            {currentStep === 1 && existingActiveToken && !duplicateWarning && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 mb-4 text-xs">
                <div className="font-bold text-amber-900 flex items-center gap-1.5 mb-1">
                  <span>⚠️ Vehicle is Currently Booked</span>
                </div>
                <p className="text-amber-800 m-0">
                  Active token from <strong>{existingActiveToken.customerName}</strong> for{' '}
                  <strong>₹{Number(existingActiveToken.amount).toLocaleString('en-IN')}</strong>.
                </p>
              </div>
            )}

            {duplicateWarning && (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 mb-6 shadow-sm animate-in fade-in">
                <div className="font-black text-amber-900 text-sm flex items-center gap-1.5 mb-2">
                  <span>⚠️ Vehicle Already Has an Active Token!</span>
                </div>
                <p className="text-xs font-semibold text-amber-800 mb-3 leading-relaxed">
                  This vehicle is currently booked by <strong>{duplicateWarning.customerName}</strong> for{' '}
                  <strong>₹{Number(duplicateWarning.amount).toLocaleString('en-IN')}</strong>.
                  How would you like to handle this token?
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleConfirmAction('OVERRIDE')}
                    className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-3 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
                  >
                    Override &amp; Replace Previous
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleConfirmAction('CONFIRM_DUPLICATE')}
                    className="flex-1 bg-slate-700 hover:bg-slate-800 text-white font-bold py-2.5 px-3 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
                  >
                    Keep Both (Add 2nd Token)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDuplicateWarning(null);
                      setError(null);
                    }}
                    className="py-2.5 px-3 bg-white border border-slate-200 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-50 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {error && !duplicateWarning && (
              <div className="bg-red-50 text-red-600 p-3.5 rounded-xl text-xs sm:text-sm font-bold border border-red-100 mb-5">
                {error}
              </div>
            )}

            <form id="token-form" onSubmit={handleSubmit} noValidate className="space-y-5">
              {currentStep === 1 && (
                <>
                  {!vehicle && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Select Vehicle *</label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <CarFront size={16} />
                        </div>
                        <VehicleSearchSelect
                          vehicles={inStock}
                          value={selectedVehicleId}
                          onChange={setSelectedVehicleId}
                          placeholder="Choose a car in stock..."
                          required={true}
                          showCost={true}
                          className="w-full pl-10 pr-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50 shadow-inner text-sm font-bold text-slate-800 outline-none focus-within:border-blue-500 focus-within:bg-white focus-within:ring-3 focus-within:ring-blue-500/15 transition-all"
                        />
                      </div>
                    </div>
                  )}

                  <PartyTypeToggle
                    value={partyType}
                    onChange={setPartyType}
                    name="partyType"
                    label="Booking By"
                    customerHint="Aadhaar e-Sign + KYC"
                    dealerHint="Fast Entry (No OTP)"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">
                        {partyType === 'DEALER' ? 'Dealer Name *' : 'Customer Name *'}
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <User size={16} />
                        </div>
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="e.g. Ramji"
                          className="w-full pl-10 p-3 rounded-xl border border-slate-200 bg-slate-50 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all capitalize"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">
                        Mobile Number {partyType === 'CUSTOMER' && <span className="text-red-500">*</span>}
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Phone size={16} />
                        </div>
                        <input
                          type="tel"
                          value={customerMobile}
                          onChange={(e) => setCustomerMobile(e.target.value)}
                          maxLength={10}
                          placeholder={partyType === 'CUSTOMER' ? '10-digit mobile *' : 'Optional 10-digit number'}
                          className="w-full pl-10 p-3 rounded-xl border border-slate-200 bg-slate-50 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">
                      Agreed Car Sale Amount (₹) <span className="text-slate-400 lowercase font-normal">(optional deal price)</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <IndianRupee size={16} />
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={saleAmount}
                        onChange={(e) => setSaleAmount(handleAmountFormat(e.target.value))}
                        placeholder="e.g. 250000"
                        className="w-full pl-10 p-3 rounded-xl border border-slate-200 bg-slate-50 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all"
                      />
                    </div>
                  </div>

                  <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200/90 flex flex-col gap-3 shadow-xs">
                    <div className="flex items-center justify-between pb-1">
                      <div>
                        <span className="text-[11px] font-black uppercase text-blue-900 tracking-wider">
                          Token Payments Received
                        </span>
                        <p className="text-[10px] text-slate-500 m-0 font-medium">
                          Supports Cash, Bank or multiple split payments
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addPayment}
                        className="text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all border border-blue-200 shadow-2xs"
                      >
                        <PlusCircle size={14} /> Add Split Payment
                      </button>
                    </div>

                    <div className="flex flex-col gap-3">
                      {payments.map((p, index) => (
                        <div
                          key={p.id}
                          className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col gap-3 hover:border-blue-200 transition-all"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                                Payment #{index + 1}
                              </span>
                              <div className="flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                                <button
                                  type="button"
                                  onClick={() => updatePayment(p.id, 'mode', 'CASH')}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                                    p.mode === 'CASH'
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  💵 Cash
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updatePayment(p.id, 'mode', 'BANK')}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                                    p.mode === 'BANK'
                                      ? 'bg-blue-600 text-white shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  🏦 Bank
                                </button>
                              </div>
                            </div>

                            {payments.length > 1 && (
                              <button
                                type="button"
                                aria-label="Remove payment"
                                onClick={() => removePayment(p.id)}
                                className="text-slate-400 hover:text-red-600 p-1 rounded-md hover:bg-red-50 transition-colors"
                                title="Remove this payment"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="text-[10px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                                Deposit Into
                              </label>
                              {p.mode === 'CASH' ? (
                                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-1.5 h-[42px]">
                                  <span>💵 Cash Drawer (Auto-selected)</span>
                                </div>
                              ) : (
                                <div className="relative">
                                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                                    <CreditCard size={15} />
                                  </div>
                                  <select
                                    value={p.accountId}
                                    onChange={(e) => updatePayment(p.id, 'accountId', e.target.value)}
                                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all h-[42px]"
                                  >
                                    <option value="">Select Bank Account</option>
                                    {accounts?.filter((a) => a.type === 'BANK').map((acc) => (
                                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </div>

                            <div>
                              <label className="text-[10px] uppercase font-bold text-blue-700 mb-1 block tracking-wider">
                                Amount (₹) *
                              </label>
                              <div className="relative">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-blue-600">
                                  <IndianRupee size={15} />
                                </div>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={p.amount}
                                  onChange={(e) => updatePayment(p.id, 'amount', handleAmountFormat(e.target.value))}
                                  placeholder="e.g. 5000"
                                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-blue-200 bg-blue-50/40 text-sm font-black text-blue-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/20 transition-all placeholder:text-blue-300 h-[42px]"
                                />
                              </div>
                            </div>
                          </div>

                          <div>
                            <label className="text-[10px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                              Date Received
                            </label>
                            <input
                              type="date"
                              value={p.date}
                              onChange={(e) => updatePayment(p.id, 'date', e.target.value)}
                              className="w-full p-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-1 bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-900 text-white rounded-xl p-3.5 shadow-md">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider font-bold text-blue-200 block">
                            Total Token Amount
                          </span>
                          <div className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-1 mt-0.5">
                            <span>₹</span>
                            <span>{totalTokenAmount.toLocaleString('en-IN')}</span>
                          </div>
                        </div>
                        {payments.length > 1 && (
                          <div className="text-right">
                            <span className="text-[10px] uppercase font-bold text-blue-200 block mb-0.5">
                              Split Breakdown
                            </span>
                            <div className="text-[11px] font-bold text-blue-100 flex flex-col items-end gap-0.5">
                              {payments.map((p) => {
                                const val = parseFloat((p.amount || '').replace(/,/g, '')) || 0;
                                const accName = accounts?.find((a) => a.id === p.accountId)?.name || (p.mode === 'CASH' ? 'Cash Drawer' : 'Bank');
                                return (
                                  <span key={p.id}>
                                    {p.mode === 'CASH' ? '💵' : '🏦'} {accName}: ₹{val.toLocaleString('en-IN')}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {numericSaleAmount > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-blue-800/80 flex items-center justify-between text-[11px] text-blue-200">
                          <span>Agreed Deal: ₹{numericSaleAmount.toLocaleString('en-IN')}</span>
                          <span className="font-bold text-emerald-300">
                            Balance Due: ₹{remainingToCollect.toLocaleString('en-IN')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {currentStep === 2 && (
                <>
                  {/* Compact Step 1 Summary */}
                  <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-600 text-white">
                          Step 1 Summary
                        </span>
                        <span className="text-sm font-black text-slate-900 truncate">
                          {activeVehicle ? `${activeVehicle.make} ${activeVehicle.model}` : 'Selected Vehicle'}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>Buyer: <strong className="text-slate-900">{customerName}</strong> ({partyType === 'DEALER' ? 'Dealer' : 'Customer'})</span>
                        <span>Token: <strong className="text-blue-700">₹{totalTokenAmount.toLocaleString('en-IN')}</strong></span>
                        {numericSaleAmount > 0 && (
                          <span>Agreed: <strong className="text-slate-900">₹{numericSaleAmount.toLocaleString('en-IN')}</strong></span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="text-xs font-bold text-blue-700 bg-white hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-lg transition-colors shrink-0 self-start sm:self-center"
                    >
                      Edit Deal
                    </button>
                  </div>

                  {/* Booking KYC Docs */}
                  <div className="bg-slate-50/70 p-4 sm:p-5 rounded-2xl border border-slate-200 flex flex-col gap-3">
                    <div className="flex items-start sm:items-center justify-between gap-2 flex-col sm:flex-row">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                          <FileText size={18} />
                        </div>
                        <div>
                          <div className="text-xs font-black uppercase text-slate-800 tracking-wider">
                            Booking KYC Documents
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium m-0 mt-0.5">
                            Snap camera or upload customer ID, PAN, or payment screenshot.
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-400 shrink-0">Optional</span>
                    </div>
                    <DocumentUploader
                      vehicleId={activeVehicleId}
                      documents={uploadedDocs}
                      onChange={setUploadedDocs}
                      onUploadingChange={(_busy, meta) => setUploadState(meta || { active: 0, total: 0 })}
                      stage="TOKEN"
                      compact={false}
                    />
                  </div>
                </>
              )}

              {currentStep === 3 && (
                <div className="flex flex-col gap-4 py-1">
                  {(() => {
                    const isSignedToken = ['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement?.status);
                    return (
                      <div className={`rounded-2xl p-4 flex items-start gap-3 border ${isSignedToken ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-300'}`}>
                        <div className={`w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0 ${isSignedToken ? 'bg-emerald-600' : 'bg-amber-600'}`}>
                          {isSignedToken ? <CheckCircle2 size={20} /> : <Fingerprint size={20} />}
                        </div>
                        <div className="min-w-0">
                          <h3 className={`text-sm font-black m-0 ${isSignedToken ? 'text-emerald-900' : 'text-amber-950'}`}>
                            {isSignedToken
                              ? 'Token Saved & e-Sign Verified!'
                              : 'Token Saved — Customer e-Sign Pending!'}
                          </h3>
                          <p className={`text-xs font-medium mt-1 m-0 ${isSignedToken ? 'text-emerald-800/80' : 'text-amber-900'}`}>
                            ₹{Number(savedTokenInfo?.amount || 0).toLocaleString('en-IN')} from{' '}
                            <strong>{savedTokenInfo?.customerName}</strong>
                            {previewVehicleLabel ? ` for ${previewVehicleLabel}` : ''}.
                            {!isSignedToken && ' Receipt is NOT signed yet — complete Customer Aadhaar e-Sign below.'}
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3 shadow-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                          <Fingerprint size={18} />
                        </div>
                        <div>
                          <div className="text-xs font-black text-slate-900">
                            Booking Token Receipt PDF &amp; e-Sign
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium">
                            Open to preview, print, or complete Aadhaar OTP signing.
                          </div>
                        </div>
                      </div>
                      {previewAgreement?.status && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            ['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement.status)
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : previewAgreement.status === 'PENDING_SIGN'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {previewAgreement.status.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>

                    {previewAgreement ? (
                      <button
                        type="button"
                        onClick={() => setAgreementModalOpen(true)}
                        className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2"
                      >
                        <Fingerprint size={16} />
                        {['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement.status)
                          ? 'View / Print Signed Receipt'
                          : 'Open PDF & e-Sign'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isRetryingAgreement}
                        onClick={handleRetryAgreement}
                        className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        <RefreshCw size={15} className={isRetryingAgreement ? 'animate-spin' : ''} />
                        {isRetryingAgreement ? 'Generating PDF...' : 'Generate Receipt PDF'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Footer Actions */}
          <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 flex justify-between items-center gap-3 shrink-0">
            {currentStep === 1 && (
              <>
                <button
                  type="button"
                  onClick={handleDiscardClose}
                  className="px-5 py-2.5 rounded-xl font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-200/50 transition-colors text-xs sm:text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleNextToDocs}
                  disabled={!activeVehicleId || totalTokenAmount <= 0}
                  className="px-6 py-2.5 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-600/20 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center gap-2 text-xs sm:text-sm"
                >
                  Next: Docs &amp; List
                  <ArrowRight size={16} />
                </button>
              </>
            )}

            {currentStep === 2 && (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => goToStep(1)}
                  className="px-5 py-2.5 rounded-xl font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 transition-colors flex items-center gap-2 text-xs sm:text-sm disabled:opacity-50"
                >
                  <ArrowLeft size={15} />
                  Back
                </button>
                <button
                  type="submit"
                  form="token-form"
                  disabled={isSubmitting || isUploadingDocs || totalTokenAmount <= 0}
                  className="px-6 py-2.5 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-600/20 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center gap-2 text-xs sm:text-sm"
                >
                  {isUploadingDocs
                    ? `Uploading (${Math.max(1, uploadState.total - uploadState.active + 1)}/${Math.max(1, uploadState.total)})...`
                    : isSubmitting ? 'Saving...' : partyType === 'CUSTOMER' ? (
                    <>
                      Save &amp; Next: PDF &amp; e-Sign
                      <ArrowRight size={16} />
                    </>
                  ) : (
                    `Save Token (₹${totalTokenAmount.toLocaleString('en-IN')})`
                  )}
                </button>
              </>
            )}

            {currentStep === 3 && (
              <div className="flex justify-end w-full">
                <button
                  type="button"
                  onClick={() => onClose?.()}
                  className="px-6 py-2.5 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition-all flex items-center gap-2 text-xs sm:text-sm"
                >
                  <Check size={16} />
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <AgreementPreviewModal
        isOpen={agreementModalOpen && Boolean(previewAgreement)}
        onClose={() => setAgreementModalOpen(false)}
        agreement={previewAgreement}
        vehicleLabel={previewVehicleLabel}
        onAgreementUpdated={setPreviewAgreement}
      />
    </>,
    document.body
  );
}
