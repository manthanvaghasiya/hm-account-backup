'use client'

import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, User, Phone, IndianRupee, CreditCard, CarFront, PlusCircle, Trash2 } from 'lucide-react';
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [saleAmount, setSaleAmount] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [partyType, setPartyType] = useState('CUSTOMER');
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [mounted, setMounted] = useState(false);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [previewVehicleLabel, setPreviewVehicleLabel] = useState('');
  const isSubmittingRef = useRef(false);
  const lastFormDataRef = useRef(null);

  const defaultCashAcc = accounts?.find(a => a.type === 'CASH')?.id || '';
  const [payments, setPayments] = useState([
    { id: 1, mode: 'CASH', accountId: defaultCashAcc, amount: '', date: getLocalDateString() }
  ]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const cashAcc = accounts?.find(a => a.type === 'CASH')?.id || '';
      setPayments([
        { id: Date.now(), mode: 'CASH', accountId: cashAcc, amount: '', date: getLocalDateString() }
      ]);
      setSaleAmount('');
      setPartyType('CUSTOMER');
      setUploadedDocs([]);
      setError(null);
      setDuplicateWarning(null);
      if (vehicle) {
        setSelectedVehicleId(vehicle.id);
      }
    }
  }, [isOpen, accounts, vehicle]);

  if (!isOpen || !mounted) {
    if (previewAgreement && mounted) {
      return (
        <AgreementPreviewModal
          isOpen={Boolean(previewAgreement)}
          onClose={() => setPreviewAgreement(null)}
          agreement={previewAgreement}
          vehicleLabel={previewVehicleLabel}
          onAgreementUpdated={setPreviewAgreement}
        />
      );
    }
    return null;
  }

  const activeVehicle = vehicle || inStock.find(v => v.id === selectedVehicleId);
  const activeVehicleId = activeVehicle?.id || '';
  const vehicleCost = activeVehicle ? (activeVehicle.totalCost || activeVehicle.purchasePrice || 0) : 0;
  const existingActiveToken = activeVehicle?.tokens?.find(t => t.status === 'ACTIVE');

  // Dynamic Payment Methods Helpers
  const addPayment = () => {
    const hasCash = payments.some(p => p.mode === 'CASH');
    const nextMode = hasCash ? 'BANK' : 'CASH';
    const nextAccId = nextMode === 'CASH'
      ? (accounts?.find(a => a.type === 'CASH')?.id || '')
      : (accounts?.find(a => a.type === 'BANK')?.id || '');

    setPayments(prev => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        mode: nextMode,
        accountId: nextAccId,
        amount: '',
        date: getLocalDateString()
      }
    ]);
  };

  const removePayment = (id) => {
    if (payments.length > 1) {
      setPayments(prev => prev.filter(p => p.id !== id));
    }
  };

  const updatePayment = (id, field, value) => {
    setPayments(prev => prev.map(p => {
      if (p.id !== id) return p;
      const updated = { ...p, [field]: value };
      if (field === 'mode') {
        if (value === 'CASH') {
          updated.accountId = accounts?.find(a => a.type === 'CASH')?.id || '';
        } else if (value === 'BANK') {
          const firstBank = accounts?.find(a => a.type === 'BANK');
          updated.accountId = (p.accountId && accounts?.some(a => a.id === p.accountId && a.type === 'BANK'))
            ? p.accountId
            : (firstBank?.id || '');
        }
      }
      return updated;
    }));
  };

  const totalTokenAmount = payments.reduce((sum, p) => {
    const val = parseFloat((p.amount || '').toString().replace(/,/g, '')) || 0;
    return sum + val;
  }, 0);

  const numericSaleAmount = parseFloat((saleAmount || '').toString().replace(/,/g, '')) || 0;
  const remainingToCollect = numericSaleAmount > 0 ? Math.max(0, numericSaleAmount - totalTokenAmount) : 0;

  const executeSubmit = async (formData) => {
    setIsSubmitting(true);
    setError(null);
    setDuplicateWarning(null);

    const result = await addToken(formData);

    if (result.success) {
      toast.success('Booking token recorded!');
      const savedToken = result.token;
      const shouldAutoPdf =
        savedToken?.id &&
        (savedToken.partyType || partyType) === 'CUSTOMER' &&
        activeVehicleId;

      if (shouldAutoPdf) {
        const agrRes = await generateVehicleAgreement({
          vehicleId: activeVehicleId,
          tokenId: savedToken.id,
          agreementType: 'BOOKING_TOKEN',
        });
        if (agrRes?.success && agrRes.agreement) {
          setPreviewVehicleLabel(
            activeVehicle
              ? `${activeVehicle.make} ${activeVehicle.model} (${activeVehicle.registration || 'UNREG'})`
              : ''
          );
          setPreviewAgreement(agrRes.agreement);
        }
      }
      router.refresh();
      onClose();
    } else if (result.isAlreadyBooked) {
      setDuplicateWarning(result.existingToken);
      setError(result.error);
    } else {
      setError(result.error || 'Failed to record token.');
    }

    isSubmittingRef.current = false;
    setIsSubmitting(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (!activeVehicleId) {
      setError('Please select a vehicle to receive token for.');
      return;
    }

    if (totalTokenAmount <= 0) {
      setError('Please enter a valid token amount.');
      return;
    }

    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      const pAmt = parseFloat((p.amount || '').toString().replace(/,/g, '')) || 0;
      if (pAmt <= 0) {
        setError(`Please enter a valid amount for Payment #${i + 1}`);
        return;
      }
      if (!p.accountId) {
        setError(`Please select a deposit account for Payment #${i + 1}`);
        return;
      }
    }

    isSubmittingRef.current = true;

    const formData = new FormData(e.currentTarget);
    formData.set('vehicleId', activeVehicleId);
    formData.set('partyType', partyType);
    formData.set('uploadedDocsJson', JSON.stringify(uploadedDocs));
    formData.set('amount', totalTokenAmount.toString());
    if (saleAmount) {
      formData.set('agreedSalePrice', saleAmount.replace(/,/g, ''));
    }

    // Set legacy fallback attributes
    formData.set('paymentMode', payments.length > 1 ? 'SPLIT' : payments[0].mode);
    formData.set('paymentAccountId', payments[0].accountId);
    formData.set('date', payments[0].date);

    // Multi-payment arrays
    formData.delete('paymentModes');
    formData.delete('paymentAccountIds');
    formData.delete('paymentAmounts');
    formData.delete('paymentDates');

    payments.forEach(p => {
      formData.append('paymentModes', p.mode);
      formData.append('paymentAccountIds', p.accountId);
      formData.append('paymentAmounts', (p.amount || '').toString().replace(/,/g, ''));
      formData.append('paymentDates', p.date);
    });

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

  const handleDiscardClose = () => {
    cleanupPendingUploads(uploadedDocs);
    setUploadedDocs([]);
    onClose?.();
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100001] flex justify-center items-end sm:items-center p-0 sm:p-4"
      onClick={handleDiscardClose}
    >
      <div
        className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-4 duration-300"
        onClick={e => e.stopPropagation()}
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
            onClick={handleDiscardClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <DealProgressStepper
          partyType={partyType}
          hasDealInfo={Boolean(activeVehicleId && totalTokenAmount > 0)}
          hasDocs={uploadedDocs.length > 0}
        />

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {existingActiveToken && !duplicateWarning && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 mb-4 text-xs">
              <div className="font-bold text-amber-900 flex items-center gap-1.5 mb-1">
                <span>⚠️ Vehicle is Currently Booked</span>
              </div>
              <p className="text-amber-800 m-0">
                Active token from <strong>{existingActiveToken.customerName}</strong> for <strong>₹{Number(existingActiveToken.amount).toLocaleString('en-IN')}</strong>.
              </p>
            </div>
          )}

          {duplicateWarning && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 mb-6 shadow-sm animate-in fade-in">
              <div className="font-black text-amber-900 text-sm flex items-center gap-1.5 mb-2">
                <span>⚠️ Vehicle Already Has an Active Token!</span>
              </div>
              <p className="text-xs font-semibold text-amber-800 mb-3 leading-relaxed">
                This vehicle is currently booked by <strong>{duplicateWarning.customerName}</strong> for <strong>₹{Number(duplicateWarning.amount).toLocaleString('en-IN')}</strong>.
                How would you like to handle this token?
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleConfirmAction('OVERRIDE')}
                  className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-3 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
                >
                  Override & Replace Previous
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
                  onClick={() => { setDuplicateWarning(null); setError(null); }}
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

          <form id="token-form" onSubmit={handleSubmit} className="space-y-5">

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

            {/* Party Type Toggle */}
            <PartyTypeToggle
              value={partyType}
              onChange={setPartyType}
              name="partyType"
              label="Booking By"
              customerHint="Aadhaar e-Sign + KYC"
              dealerHint="Fast Entry (No OTP)"
            />

            {/* Customer Details */}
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
                    name="customerName"
                    required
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
                    name="customerMobile"
                    required={partyType === 'CUSTOMER'}
                    pattern="[0-9]{10}"
                    maxLength={10}
                    placeholder={partyType === 'CUSTOMER' ? '10-digit mobile *' : 'Optional 10-digit number'}
                    className="w-full pl-10 p-3 rounded-xl border border-slate-200 bg-slate-50 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Agreed Sale Amount */}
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

            {/* Dynamic Payments Section (Cash / Bank Split Support) */}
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
                  className="text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all border border-blue-200 shadow-2xs hover:scale-[1.02] active:scale-[0.98]"
                >
                  <PlusCircle size={14} /> Add Split Payment
                </button>
              </div>

              {/* Payment Rows List */}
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
                        {/* Mode Toggle Buttons: Cash / Bank */}
                        <div className="flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                          <button
                            type="button"
                            onClick={() => updatePayment(p.id, 'mode', 'CASH')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${p.mode === 'CASH'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                              }`}
                          >
                            💵 Cash
                          </button>
                          <button
                            type="button"
                            onClick={() => updatePayment(p.id, 'mode', 'BANK')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${p.mode === 'BANK'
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
                          onClick={() => removePayment(p.id)}
                          className="text-slate-400 hover:text-red-600 p-1 rounded-md hover:bg-red-50 transition-colors"
                          title="Remove this payment"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Account selection */}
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
                              required
                              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all h-[42px]"
                            >
                              <option value="">Select Bank Account</option>
                              {accounts?.filter(a => a.type === 'BANK').map(acc => (
                                <option key={acc.id} value={acc.id}>{acc.name}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      {/* Amount input */}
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
                            required
                            value={p.amount}
                            onChange={(e) => updatePayment(p.id, 'amount', handleAmountFormat(e.target.value))}
                            placeholder="e.g. 5000"
                            className="w-full pl-9 pr-3 py-2 rounded-xl border border-blue-200 bg-blue-50/40 text-sm font-black text-blue-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/20 transition-all placeholder:text-blue-300 h-[42px]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Date input */}
                    <div>
                      <label className="text-[10px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                        Date Received
                      </label>
                      <input
                        type="date"
                        required
                        value={p.date}
                        onChange={(e) => updatePayment(p.id, 'date', e.target.value)}
                        className="w-full p-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15 transition-all"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Total Summary Banner */}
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
                        {payments.map(p => {
                          const val = parseFloat((p.amount || '').replace(/,/g, '')) || 0;
                          const accName = accounts?.find(a => a.id === p.accountId)?.name || (p.mode === 'CASH' ? 'Cash Drawer' : 'Bank');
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

            {/* Optional KYC Upload during Booking */}
            <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200 flex flex-col gap-2">
              <div className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">
                Booking KYC Docs (Optional)
              </div>
              <DocumentUploader
                vehicleId={activeVehicleId}
                documents={uploadedDocs}
                onChange={setUploadedDocs}
                stage="TOKEN"
                compact={true}
              />
            </div>

          </form>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 flex justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDiscardClose}
            className="px-5 py-2.5 rounded-xl font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-200/50 transition-colors text-xs sm:text-sm"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="token-form"
            disabled={isSubmitting || totalTokenAmount <= 0}
            className="px-6 py-2.5 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-600/20 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center gap-2 text-xs sm:text-sm"
          >
            {isSubmitting
              ? 'Saving...'
              : totalTokenAmount > 0
                ? `Save Token (₹${totalTokenAmount.toLocaleString('en-IN')})`
                : 'Save Token'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
