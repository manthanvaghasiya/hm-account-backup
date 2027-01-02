'use client';
import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { PlusCircle, Trash2, HandCoins, X, Check, ArrowRight, ArrowLeft, FileText, Fingerprint, CheckCircle2, RefreshCw, ChevronDown, ChevronUp, ScrollText, CalendarClock } from 'lucide-react';
import { sellVehicle } from '@/actions/inventory';
import toast from 'react-hot-toast';
import VehicleSearchSelect from '@/components/VehicleSearchSelect';
import PartyTypeToggle from '@/components/PartyTypeToggle';
import DocumentUploader from '@/components/DocumentUploader';
import AddressScanButton from '@/components/AddressScanButton';
import DealProgressStepper from '@/components/DealProgressStepper';
import { cleanupPendingUploads } from '@/lib/shareHelper';
import { generateVehicleAgreement } from '@/actions/agreements';
import { getWeekdayInfo } from '@/lib/saleBillBookLayout';

const TransactionReceiptModal = dynamic(() => import('@/components/TransactionReceiptModal'), { ssr: false });
const AgreementPreviewModal = dynamic(() => import('./AgreementPreviewModal'), { ssr: false });

function getLocalDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLocalTimeString() {
  const d = new Date();
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function computeDueDateInfo(baseDateStr, dueDaysStr) {
  const days = parseInt(String(dueDaysStr || '').replace(/[^\d]/g, ''), 10);
  if (!days || days <= 0) return null;
  const base = baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)
    ? new Date(`${baseDateStr}T12:00:00`)
    : new Date();
  if (Number.isNaN(base.getTime())) return null;
  const due = new Date(base.getTime());
  due.setDate(due.getDate() + days);
  const dd = String(due.getDate()).padStart(2, '0');
  const mm = String(due.getMonth() + 1).padStart(2, '0');
  const yyyy = due.getFullYear();
  return {
    days,
    formatted: `${dd}/${mm}/${yyyy}`,
    weekday: getWeekdayInfo(due),
  };
}

export default function SellVehicleModal({ inStock, accounts, initialOpen = false }) {
  const [isOpen, setIsOpen] = useState(Boolean(initialOpen));
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState(null);
  const [confirmClearDraft, setConfirmClearDraft] = useState(false);
  const draftLoadedRef = useRef(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  
  const [currentStep, setCurrentStep] = useState(1); // 1: Deal & Amount, 2: Docs & List, 3: PDF & e-Sign
  const [saleDate, setSaleDate] = useState(getLocalDateString());
  const [receivableAccountId, setReceivableAccountId] = useState('');
  const [receivablePaymentMode, setReceivablePaymentMode] = useState('');
  const [savedSaleInfo, setSavedSaleInfo] = useState(null);
  const [agreementModalOpen, setAgreementModalOpen] = useState(false);
  const [isRetryingAgreement, setIsRetryingAgreement] = useState(false);
  const formBodyRef = useRef(null);

  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [salePartyType, setSalePartyType] = useState('CUSTOMER');
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [salePrice, setSalePrice] = useState('');
  // Gujarati Bill-Book (`વાહન વેચાણ ખત` + `ડિલીવરી નોટ`) metadata — display-only, zero ledger impact
  const [showBillBookFields, setShowBillBookFields] = useState(false);
  const [buyerAddress, setBuyerAddress] = useState('');
  const [buyerCity, setBuyerCity] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [panLast4, setPanLast4] = useState('');
  const [useExternalSeller, setUseExternalSeller] = useState(false);
  const [externalSellerName, setExternalSellerName] = useState('');
  const [externalSellerMobile, setExternalSellerMobile] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [chassisNumber, setChassisNumber] = useState('');
  const [chassisAsPerRc, setChassisAsPerRc] = useState(true);
  const [engineNumber, setEngineNumber] = useState('');
  const [engineAsPerRc, setEngineAsPerRc] = useState(true);
  const [handoverTime, setHandoverTime] = useState(() => getLocalTimeString());
  const [deliveryDate, setDeliveryDate] = useState('');
  const [deliveryTime, setDeliveryTime] = useState('');
  const [commissionAmount, setCommissionAmount] = useState('');
  const [balanceDueDays, setBalanceDueDays] = useState('');
  const [useEnglishFallback, setUseEnglishFallback] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [previewVehicleLabel, setPreviewVehicleLabel] = useState('');
  const [pendingReceiptAfterAgreement, setPendingReceiptAfterAgreement] = useState(null);
  const handleAmountFormat = (val) => {
    if (!val) return '';
    let lowerVal = val.toString().toLowerCase();
    let multiplier = 1;
    if (lowerVal.endsWith('k')) {
      multiplier = 1000;
      lowerVal = lowerVal.slice(0, -1);
    } else if (lowerVal.endsWith('l')) {
      multiplier = 100000;
      lowerVal = lowerVal.slice(0, -1);
    }
    const rawValue = lowerVal.replace(/[^0-9.]/g, '');
    if (!rawValue) return '';
    let num = parseFloat(rawValue);
    if (isNaN(num)) return '';
    num = num * multiplier;
    if (multiplier > 1) {
       const parts = num.toString().split('.');
       parts[0] = Number(parts[0]).toLocaleString('en-IN');
       return parts.join('.');
    } else {
       const parts = rawValue.split('.');
       parts[0] = Number(parts[0]).toLocaleString('en-IN');
       return parts.join('.');
    }
  };

  const [payments, setPayments] = useState(() => [{ id: 1, mode: '', accountId: '', amount: '', date: getLocalDateString() }]);
  const [appliedTokenId, setAppliedTokenId] = useState('');
  const [warningState, setWarningState] = useState(null); // null, 'UDHARI', 'UDHARI_ACCEPTED'
  const [vehicleNeedingTokenConfirm, setVehicleNeedingTokenConfirm] = useState(null);

  // Derive the currently selected vehicle object to access its tokens
  const selectedVehicle = inStock.find(v => v.id === selectedVehicleId);

  const handleVehicleSelect = (car) => {
    setIsDropdownOpen(false);
    const activeTokens = (car.tokens || []).filter((t) => t.status === 'ACTIVE');

    if (activeTokens.length === 0) {
      setVehicleNeedingTokenConfirm(car);
    } else {
      setSelectedVehicleId(car.id);
      if (activeTokens.length === 1) {
        const token = activeTokens[0];
        setAppliedTokenId(token.id);
        setCustomerName(token.customerName || '');
        setCustomerMobile(token.customerMobile || '');
        if (token.partyType) setSalePartyType(token.partyType);
        if (token.agreedSalePrice) setSalePrice(handleAmountFormat(token.agreedSalePrice));
        toast.success('Auto-filled buyer & price from active booking token.');
      } else {
        setAppliedTokenId('');
      }
    }
  };

  // Restore saved Sell Form draft on modal open
  useEffect(() => {
    if (!isOpen || draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    const timer = setTimeout(() => {
      try {
        const d = JSON.parse(localStorage.getItem('sellVehicleDraft') || 'null');
        if (!d || typeof d !== 'object') return;
        const hasUseful = Boolean(d.selectedVehicleId || d.customerName || d.salePrice);
        if (!hasUseful) return;
        const matchedCar = d.selectedVehicleId ? inStock.find((v) => v.id === d.selectedVehicleId) : null;
        if (matchedCar) {
          setSelectedVehicleId(matchedCar.id);
          if (
            d.appliedTokenId &&
            (matchedCar.tokens || []).some((t) => t.id === d.appliedTokenId && t.status === 'ACTIVE')
          ) {
            setAppliedTokenId(d.appliedTokenId);
          }
        }
        if (d.customerName) setCustomerName(d.customerName);
        if (d.customerMobile) setCustomerMobile(d.customerMobile);
        if (d.salePartyType) setSalePartyType(d.salePartyType);
        if (d.salePrice) setSalePrice(d.salePrice);
        if (d.saleDate) setSaleDate(d.saleDate);
        if (Array.isArray(d.payments) && d.payments.length > 0) {
          setPayments(d.payments);
        }
        if (d.receivableAccountId) setReceivableAccountId(d.receivableAccountId);
        if (d.receivablePaymentMode) setReceivablePaymentMode(d.receivablePaymentMode);
        if (d.buyerAddress) setBuyerAddress(d.buyerAddress);
        if (d.buyerCity) setBuyerCity(d.buyerCity);
        if (d.aadhaarLast4) setAadhaarLast4(String(d.aadhaarLast4).replace(/\D/g, '').slice(0, 4));
        if (d.panLast4) setPanLast4(String(d.panLast4).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
        if (d.vehicleColor) setVehicleColor(d.vehicleColor);
        if (d.chassisNumber) { setChassisNumber(d.chassisNumber); setChassisAsPerRc(false); }
        if (d.engineNumber) { setEngineNumber(d.engineNumber); setEngineAsPerRc(false); }
        setDraftRestored(true);
        setDraftSavedAt(d.savedAt || null);
      } catch {}
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen, inStock]);

  // Auto-save Sell Form draft safely
  useEffect(() => {
    if (!isOpen || currentStep === 3) return;
    if (!selectedVehicleId && !customerName && !salePrice) return;
    const timer = setTimeout(() => {
      try {
        const now = Date.now();
        localStorage.setItem(
          'sellVehicleDraft',
          JSON.stringify({
            savedAt: now,
            selectedVehicleId,
            appliedTokenId,
            customerName,
            customerMobile,
            salePartyType,
            salePrice,
            saleDate,
            payments,
            receivableAccountId,
            receivablePaymentMode,
            buyerAddress,
            buyerCity,
            aadhaarLast4,
            panLast4,
            vehicleColor,
            chassisNumber,
            engineNumber,
          })
        );
        setDraftSavedAt(now);
      } catch {}
    }, 600);
    return () => clearTimeout(timer);
  }, [
    isOpen,
    currentStep,
    selectedVehicleId,
    appliedTokenId,
    customerName,
    customerMobile,
    salePartyType,
    salePrice,
    saleDate,
    payments,
    receivableAccountId,
    receivablePaymentMode,
    buyerAddress,
    buyerCity,
    aadhaarLast4,
    panLast4,
    vehicleColor,
    chassisNumber,
    engineNumber,
  ]);

  const { pendingBalance, overpaidAmount } = useMemo(() => {
    const price = parseFloat((salePrice || '').toString().replace(/,/g, '')) || 0;
    const totalPayments = payments.reduce(
      (sum, p) => sum + (parseFloat((p.amount || '').toString().replace(/,/g, '')) || 0),
      0
    );
    let appliedTokenAmount = 0;
    if (appliedTokenId && selectedVehicle?.tokens) {
      const token = selectedVehicle.tokens.find((t) => t.id === appliedTokenId);
      if (token) appliedTokenAmount = Number(token.amount);
    }
    const pending = Math.round((price - (totalPayments + appliedTokenAmount)) * 100) / 100;
    return {
      pendingBalance: Math.max(0, pending),
      overpaidAmount: pending < 0 ? Math.abs(pending) : 0,
    };
  }, [salePrice, payments, appliedTokenId, selectedVehicle]);

  const addPayment = () => {
    setPayments([...payments, { id: Date.now(), mode: '', accountId: '', amount: '', date: getLocalDateString() }]);
  };

  const removePayment = (id) => {
    if (payments.length > 1) {
      setPayments(payments.filter(p => p.id !== id));
    }
  };

  const updatePayment = (id, field, value) => {
    const cashAcc = accounts?.find(a => a.type === 'CASH');
    setPayments(payments.map(p => {
      if (p.id !== id) return p;
      const updated = { ...p, [field]: value };
      if (field === 'mode' && value === 'CASH') {
        updated.accountId = cashAcc?.id || '';
      } else if (field === 'mode' && value !== 'CASH') {
        updated.accountId = '';
      }
      return updated;
    }));
  };
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadState, setUploadState] = useState({ active: 0, total: 0 });
  const isUploadingDocs = uploadState.active > 0;
  const isSubmittingRef = useRef(false);

  const parseNumericAmount = (val) => parseFloat((val || '').toString().replace(/,/g, '')) || 0;

  const appliedTokenObj =
    appliedTokenId && selectedVehicle?.tokens
      ? selectedVehicle.tokens.find((t) => t.id === appliedTokenId)
      : null;
  const totalPaymentsAmount = payments.reduce((sum, p) => sum + parseNumericAmount(p.amount), 0);
  const totalReceivedAmount = totalPaymentsAmount + (appliedTokenObj ? Number(appliedTokenObj.amount) : 0);
  const salePriceNum = parseNumericAmount(salePrice);
  const billCommissionNum = parseNumericAmount(commissionAmount);
  const billTotalNum = salePriceNum + billCommissionNum;
  const billBalanceNum = Math.max(0, billTotalNum - totalReceivedAmount);
  const saleWeekdayInfo = getWeekdayInfo(saleDate);
  const effectiveDeliveryDate = deliveryDate || saleDate;
  const deliveryDueInfo = computeDueDateInfo(effectiveDeliveryDate, balanceDueDays);

  const buildAgreementExtras = () => ({
    place: buyerAddress.trim(),
    rcDetails: {
      chassisNumber: chassisAsPerRc ? 'As per RC Book' : chassisNumber.trim(),
      engineNumber: engineAsPerRc ? 'As per RC Book' : engineNumber.trim(),
      color: vehicleColor.trim(),
    },
    billBookDetails: {
      partyAddress: buyerAddress.trim(),
      buyerCity: buyerAddress.trim(),
      sellerName: useExternalSeller ? externalSellerName.trim() : '',
      sellerMobile: useExternalSeller ? externalSellerMobile.replace(/[^\d]/g, '').slice(0, 10) : '',
      handoverTime: handoverTime.trim(),
      deliveryDate: effectiveDeliveryDate || '',
      deliveryTime: (deliveryTime || handoverTime || '').trim(),
      commissionAmount: billCommissionNum > 0 ? billCommissionNum : 0,
      balanceDueDays: balanceDueDays.replace(/[^\d]/g, '').slice(0, 3),
      aadhaarLast4: aadhaarLast4.replace(/\D/g, '').slice(-4),
      panLast4: panLast4.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-4),
      useEnglishFallback: Boolean(useEnglishFallback),
    },
  });

  const resetAllState = () => {
    setCurrentStep(1);
    setCustomerName('');
    setCustomerMobile('');
    setSalePartyType('CUSTOMER');
    setUploadedDocs([]);
    setSalePrice('');
    setSaleDate(getLocalDateString());
    setShowBillBookFields(false);
    setBuyerAddress('');
    setBuyerCity('');
    setAadhaarLast4('');
    setPanLast4('');
    setUseExternalSeller(false);
    setExternalSellerName('');
    setExternalSellerMobile('');
    setVehicleColor('');
    setChassisNumber('');
    setChassisAsPerRc(true);
    setEngineNumber('');
    setEngineAsPerRc(true);
    setHandoverTime(getLocalTimeString());
    setDeliveryDate('');
    setDeliveryTime('');
    setCommissionAmount('');
    setBalanceDueDays('');
    setUseEnglishFallback(false);
    setReceivableAccountId('');
    setReceivablePaymentMode('');
    setAppliedTokenId('');
    setSelectedVehicleId('');
    setVehicleNeedingTokenConfirm(null);
    setPayments([{ id: Date.now(), mode: '', accountId: '', amount: '', date: getLocalDateString() }]);
    setWarningState(null);
    setSavedSaleInfo(null);
    setAgreementModalOpen(false);
    setPreviewAgreement(null);
    setPreviewVehicleLabel('');
  };

  const validateStep1 = () => {
    if (!selectedVehicleId) {
      toast.error('Please select a vehicle to sell.');
      return false;
    }
    const priceNum = parseNumericAmount(salePrice);
    if (priceNum <= 0) {
      toast.error('Please enter a valid Sale Price.');
      return false;
    }
    if (!saleDate) {
      toast.error('Please select a Sale Date.');
      return false;
    }
    if (!customerName.trim()) {
      toast.error(salePartyType === 'DEALER' ? 'Please enter the Dealer Name.' : 'Please enter the Customer Name.');
      return false;
    }
    const cleanMobile = customerMobile.trim();
    if (salePartyType !== 'DEALER' && !/^[6-9]\d{9}$/.test(cleanMobile)) {
      toast.error('Please enter a valid 10-digit Indian Customer Mobile Number (starting with 6-9).');
      return false;
    }
    if (salePartyType === 'CUSTOMER' && !buyerAddress.trim()) {
      toast.error('Please enter Customer Full Address (Village / City) manually.');
      return false;
    }
    if (salePartyType === 'DEALER' && cleanMobile && !/^[6-9]\d{9}$/.test(cleanMobile)) {
      toast.error('Please enter a valid 10-digit Indian Dealer Mobile Number (or leave blank).');
      return false;
    }
    if (useExternalSeller && externalSellerMobile.trim() && !/^[6-9]\d{9}$/.test(externalSellerMobile.trim())) {
      toast.error('Please enter a valid 10-digit External Seller Mobile Number (or leave blank).');
      return false;
    }
    if (aadhaarLast4 && !/^\d{4}$/.test(aadhaarLast4)) {
      toast.error('Buyer Aadhaar Last 4 must be exactly 4 digits (never enter full 12-digit Aadhaar).');
      return false;
    }
    if (panLast4 && !/^[A-Z0-9]{4}$/.test(panLast4)) {
      toast.error('Buyer PAN Last 4 must be exactly 4 letters/digits.');
      return false;
    }
    if (overpaidAmount > 0) {
      toast.error('Total payments (including token) cannot exceed the Sale Price.');
      return false;
    }
    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      const amt = parseNumericAmount(p.amount);
      if (amt > 0 && (!p.mode || !p.accountId)) {
        toast.error(`Please select Mode and Account for Payment ${i + 1}.`);
        return false;
      }
    }
    if (pendingBalance > 0 && receivableAccountId && !receivablePaymentMode) {
      toast.error('Please select Cash/Bank mode for the selected Loan Agent / Financier.');
      return false;
    }
    return true;
  };

  const goToStep = (step) => {
    setCurrentStep(step);
    setWarningState(null);
    if (formBodyRef.current) {
      formBodyRef.current.scrollTop = 0;
    }
  };

  const handleNextToDocs = () => {
    if (!validateStep1()) return;
    goToStep(2);
  };

  const handleFinishSale = () => {
    try { localStorage.removeItem('sellVehicleDraft'); } catch {}
    const queuedReceipt = pendingReceiptAfterAgreement;
    setPendingReceiptAfterAgreement(null);
    setIsOpen(false);
    resetAllState();
    if (queuedReceipt) {
      setReceiptData(queuedReceipt);
      setShowReceiptModal(true);
    }
  };

  const handleRetryAgreement = async () => {
    if (!savedSaleInfo?.vehicleInfo?.id || isRetryingAgreement) return;
    setIsRetryingAgreement(true);
    try {
      const agrRes = await generateVehicleAgreement({
        vehicleId: savedSaleInfo.vehicleInfo.id,
        agreementType: 'SALE',
        ...buildAgreementExtras(),
      });
      if (agrRes?.success && agrRes.agreement) {
        setPreviewAgreement(agrRes.agreement);
        setAgreementModalOpen(true);
      } else {
        toast.error(agrRes?.error || 'Could not generate agreement PDF.');
      }
    } finally {
      setIsRetryingAgreement(false);
    }
  };

  const handleSubmit = async (e, bypassUdhariWarning = false) => {
    if (e?.preventDefault) e.preventDefault();
    if (isSubmittingRef.current) return;

    if (currentStep === 1) {
      handleNextToDocs();
      return;
    }

    if (currentStep === 3) {
      handleFinishSale();
      return;
    }

    if (!validateStep1()) {
      goToStep(1);
      return;
    }

    // Udhari Warning Check
    if (pendingBalance > 0 && !receivableAccountId && !bypassUdhariWarning && warningState !== 'UDHARI_ACCEPTED') {
      setWarningState('UDHARI');
      return;
    }

    // Build FormData explicitly from React state so Step 1 fields are never lost
    const formData = new FormData();
    formData.set('vehicleId', selectedVehicleId);
    formData.set('salePrice', salePrice);
    formData.set('saleDate', saleDate);
    formData.set('salePartyType', salePartyType);
    formData.set('customerName', customerName.trim());
    formData.set('customerMobile', customerMobile.trim());
    formData.set('uploadedDocsJson', JSON.stringify(uploadedDocs));
    if (appliedTokenId) formData.set('appliedTokenId', appliedTokenId);
    if (pendingBalance > 0 && receivableAccountId) {
      formData.set('receivableAccountId', receivableAccountId);
      if (receivablePaymentMode) formData.set('receivablePaymentMode', receivablePaymentMode);
    }
    payments.forEach((p) => {
      formData.append('paymentDates', p.date || saleDate || getLocalDateString());
      formData.append('paymentModes', p.mode || '');
      formData.append('paymentAccountIds', p.accountId || '');
      formData.append('paymentAmounts', p.amount || '0');
    });

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const res = await sellVehicle(formData);
      if (res?.success) {
        // Clear saved draft immediately once DB save succeeds so closing/refreshing on Step 3 never restores a sold car
        try { localStorage.removeItem('sellVehicleDraft'); } catch {}
        setDraftRestored(false);
        setDraftSavedAt(null);
        toast.success('Vehicle sold successfully!');

        // Prepare optional Loan / Udhari receipt modal data
        let nextReceiptData = null;
        if (res.pendingBalance > 0 && res.receivableAccount) {
          const isLoanAgent = ['DSA_AGENT', 'FINANCIER'].includes(res.receivableAccount.type);
          nextReceiptData = {
            accountId: res.receivableAccount.id,
            partyName: res.receivableAccount.name,
            partyType: isLoanAgent ? (res.receivableAccount.type === 'FINANCIER' ? 'Financier' : 'Loan Agent / DSA') : 'Customer Account',
            phone: res.receivableAccount.phone || (!isLoanAgent ? res.customerMobile : '') || '',
            amount: res.pendingBalance,
            salePrice: res.salePrice,
            downPayment: res.downPayment,
            customerName: res.customerName,
            customerMobile: res.customerMobile,
            date: res.saleDate,
            isLoanBooking: isLoanAgent,
            vehicleInfo: res.vehicleInfo ? `${res.vehicleInfo.make} ${res.vehicleInfo.model}${res.vehicleInfo.year ? ` (${res.vehicleInfo.year})` : ''} (${res.vehicleInfo.registration || 'Unregistered'})` : '',
            type: isLoanAgent ? 'CREDIT' : 'DEBIT',
            description: isLoanAgent
              ? `Auto-Entry: Pending Loan Disbursement from car sale`
              : `Auto-Entry: Pending Receivable from car sale`
          };
        }

        if (res.salePartyType === 'CUSTOMER' && res.vehicleInfo?.id) {
          const label = `${res.vehicleInfo.make} ${res.vehicleInfo.model} (${res.vehicleInfo.registration || 'UNREG'})`;
          setSavedSaleInfo({
            vehicleInfo: res.vehicleInfo,
            customerName: res.customerName,
            customerMobile: res.customerMobile,
            salePrice: res.salePrice,
            pendingBalance: res.pendingBalance || 0,
            docsCount: uploadedDocs.length,
          });
          setPreviewVehicleLabel(label);
          setPendingReceiptAfterAgreement(nextReceiptData);
          setWarningState(null);
          goToStep(3);

          const agrRes = await generateVehicleAgreement({
            vehicleId: res.vehicleInfo.id,
            agreementType: 'SALE',
            ...buildAgreementExtras(),
          });
          if (agrRes?.success && agrRes.agreement) {
            setPreviewAgreement(agrRes.agreement);
            setAgreementModalOpen(true);
          } else {
            toast.error(agrRes?.error || 'Sale saved, but PDF generation failed. You can retry on Step 3.');
          }
        } else {
          setIsOpen(false);
          resetAllState();
          if (nextReceiptData) {
            setReceiptData(nextReceiptData);
            setShowReceiptModal(true);
          }
        }
      } else if (res?.error) {
        toast.error(res.error);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleDiscardClose = () => {
    if (currentStep === 3) {
      handleFinishSale();
      return;
    }
    try { localStorage.removeItem('sellVehicleDraft'); } catch {}
    cleanupPendingUploads(uploadedDocs);
    setIsOpen(false);
    resetAllState();
  };

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 w-full px-2 py-2.5 md:px-4 bg-emerald-50 text-emerald-700 font-bold rounded-lg hover:bg-emerald-100 transition-all border border-emerald-200 shadow-sm whitespace-nowrap text-xs md:text-sm"
      >
        <HandCoins size={18} className="mb-0.5 md:mb-0 md:w-[18px] md:h-[18px]" />
        <span>Sell</span>
      </button>

      {mounted && isOpen && createPortal(
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:justify-center md:items-center bg-slate-900/60 backdrop-blur-md p-0 md:p-4 transition-all">
          <div className="absolute inset-0" onClick={handleDiscardClose}></div>
          <div role="dialog" aria-modal="true" aria-label="Sell Vehicle" className="bg-white rounded-t-[1.75rem] md:rounded-[2rem] shadow-[0_20px_60px_-15px_rgba(0,0,0,0.3)] w-full h-[90dvh] md:h-[85dvh] md:max-w-3xl overflow-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full md:slide-in-from-bottom-8 duration-500 ease-out border border-slate-100">
            {/* Mobile Drag Indicator */}
            <div className="md:hidden flex justify-center pt-3 pb-1 bg-white shrink-0">
              <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
            </div>

            <div className="px-6 py-4 md:py-5 border-b border-slate-100 bg-white flex items-center justify-between sticky top-0 z-20 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center border border-emerald-100">
                  <HandCoins size={20} className="text-emerald-600" />
                </div>
                <h2 className="text-xl font-black text-slate-900 m-0 tracking-tight">Sell Vehicle</h2>
              </div>
              <button 
                type="button"
                aria-label="Close Sell Vehicle modal"
                onClick={handleDiscardClose}
                className="text-slate-400 hover:text-slate-700 bg-slate-50 hover:bg-slate-100 border-none cursor-pointer p-2 rounded-full transition-colors"
              >
                <X size={20} strokeWidth={2.5} />
              </button>
            </div>

            <DealProgressStepper
              partyType={salePartyType}
              hasDealInfo={Boolean(selectedVehicleId && salePrice && customerName)}
              hasDocs={uploadedDocs.length > 0}
              activeStep={currentStep}
              onStepClick={(step) => {
                if (step === 1 && currentStep !== 3) goToStep(1);
                if (step === 2 && currentStep === 1) handleNextToDocs();
              }}
            />

            {draftRestored && currentStep === 1 && (
              <div className="mx-6 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                <span>
                  Sell draft restored
                  {draftSavedAt
                    ? ` (${new Date(draftSavedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})`
                    : ''}
                  — please review before confirming.
                </span>
                {!confirmClearDraft ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearDraft(true)}
                    className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-amber-900 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
                  >
                    Clear Draft
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        try { localStorage.removeItem('sellVehicleDraft'); } catch {}
                        setDraftRestored(false);
                        setDraftSavedAt(null);
                        setConfirmClearDraft(false);
                        resetAllState();
                        toast.success('Sell draft cleared.');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Confirm Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearDraft(false)}
                      className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 text-[11px] font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </span>
                )}
              </div>
            )}

            {vehicleNeedingTokenConfirm && (
                <div className="absolute inset-0 z-50 bg-white/95 backdrop-blur-sm flex items-center justify-center p-6 animate-in fade-in duration-300">
                  <div className="bg-white max-w-md w-full rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.3)] border border-slate-100 overflow-hidden flex flex-col">
                    <div className="p-6 pb-0 flex flex-col items-center text-center">
                      <div className="w-16 h-16 bg-blue-50 text-blue-500 rounded-full flex items-center justify-center mb-4 border border-blue-100">
                        <HandCoins size={32} />
                      </div>
                      <h3 className="text-xl font-black text-slate-900 tracking-tight mb-2">No Token Received</h3>
                      <p className="text-slate-500 text-sm font-medium mb-6">
                        The vehicle <strong className="text-slate-700">{vehicleNeedingTokenConfirm.make} {vehicleNeedingTokenConfirm.model}{vehicleNeedingTokenConfirm.year ? ` (${vehicleNeedingTokenConfirm.year})` : ''}</strong> has not received any token yet. 
                        Do you want to continue selling it directly, or wait and add a token first?
                      </p>
                    </div>
                    <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-col gap-2">
                      <button 
                        type="button"
                        onClick={() => {
                          setSelectedVehicleId(vehicleNeedingTokenConfirm.id);
                          setAppliedTokenId('');
                          setVehicleNeedingTokenConfirm(null);
                        }}
                        className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-all shadow-sm flex items-center justify-center gap-2"
                      >
                        <Check size={18} /> Continue Without Token
                      </button>
                      <button 
                        type="button"
                        onClick={() => {
                          setVehicleNeedingTokenConfirm(null);
                          setIsOpen(false);
                        }}
                        className="w-full py-3.5 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 text-slate-600 font-bold rounded-xl transition-all shadow-sm"
                      >
                        Cancel & Add Token
                      </button>
                    </div>
                  </div>
                </div>
              )}

            <form ref={formBodyRef} onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 min-w-0 w-full max-w-full p-3.5 sm:p-6 flex flex-col gap-4 sm:gap-6 text-sm box-border" style={{ scrollbarWidth: 'thin', overscrollBehaviorX: 'contain' }}>
              
              {currentStep === 1 && (
                <>
                  {/* Vehicle Selection & Basic Details Block */}
                  <div className="bg-slate-50/50 p-3.5 md:p-6 rounded-2xl border border-slate-100 flex flex-col gap-4 sm:gap-5">
                    <div className="relative">
                      <label className="text-[11px] uppercase font-bold text-slate-500 mb-2 block tracking-wider">Select Vehicle from Stock</label>
                      
                      {/* Custom Dropdown */}
                      <VehicleSearchSelect 
                        vehicles={inStock}
                        value={selectedVehicleId}
                        onChange={(id) => {
                          if (!id) {
                            setSelectedVehicleId('');
                            setVehicleNeedingTokenConfirm(null);
                            return;
                          }
                          const car = inStock.find(v => v.id === id);
                          if (car) handleVehicleSelect(car);
                        }}
                        placeholder="-- Choose a Vehicle --"
                        className="w-full p-4 rounded-xl text-slate-900 bg-slate-100 border-transparent shadow-inner focus-within:ring-4 focus-within:ring-emerald-500/15 focus-within:border-emerald-500 focus-within:bg-white transition-all"
                        required={true}
                        showCost={true}
                      />
                    </div>

                    <PartyTypeToggle
                      value={salePartyType}
                      onChange={setSalePartyType}
                      name="salePartyType"
                      label="Sold To"
                      customerHint="Aadhaar e-Sign + KYC"
                      dealerHint="Fast Entry (No OTP)"
                    />

                    {selectedVehicle && selectedVehicle.tokens && selectedVehicle.tokens.filter(t => t.status === 'ACTIVE').length > 0 && (
                      <div className="flex flex-col gap-2 mt-2 pt-4 border-t border-slate-200">
                        <label className="text-[11px] uppercase font-bold text-blue-600 tracking-wider">Apply Booking Token (Optional)</label>
                        <div className="relative">
                          <select 
                            name="appliedTokenId"
                            value={appliedTokenId}
                            onChange={(e) => {
                              const tokenId = e.target.value;
                              setAppliedTokenId(tokenId);
                              if (tokenId && selectedVehicle) {
                                const token = selectedVehicle.tokens.find(t => t.id === tokenId);
                                if (token) {
                                  setCustomerName(token.customerName || '');
                                  setCustomerMobile(token.customerMobile || '');
                                  if (token.partyType) {
                                    setSalePartyType(token.partyType);
                                  }
                                  if (token.agreedSalePrice) {
                                    setSalePrice(handleAmountFormat(token.agreedSalePrice));
                                  }
                                }
                              }
                            }}
                            className="w-full p-3.5 rounded-xl border border-blue-200 bg-blue-50/50 shadow-inner text-sm font-bold text-blue-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/15 transition-all appearance-none"
                          >
                            <option value="">No Token Applied</option>
                            {selectedVehicle.tokens.filter(t => t.status === 'ACTIVE').map(token => (
                              <option key={token.id} value={token.id}>
                                {token.customerName} - ₹{Number(token.amount).toLocaleString('en-IN')}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="text-[10px] text-blue-500 font-medium ml-1">Applying a token will automatically deduct its amount from the pending balance and auto-fill the customer details.</p>
                      </div>
                    )}

                    <div className="flex flex-col md:flex-row gap-4 items-start">
                      <div className="flex-1 w-full">
                        <label className="text-[11px] uppercase font-bold text-emerald-700 mb-2 block tracking-wider">Sale Price (₹)</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          name="salePrice" 
                          placeholder="Final Price" 
                          required 
                          value={salePrice}
                          onChange={(e) => setSalePrice(handleAmountFormat(e.target.value))}
                          className="w-full p-4 rounded-xl border border-emerald-100 bg-white text-[16px] font-black outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/20 transition-all shadow-[0_2px_10px_-4px_rgba(16,185,129,0.2)] text-emerald-900 placeholder:text-emerald-200" 
                        />
                      </div>
                      <div className="flex-1 w-full">
                        <label className="text-[11px] uppercase font-bold text-slate-500 mb-2 block tracking-wider">Sale Date</label>
                        <input 
                          type="date" 
                          name="saleDate" 
                          required 
                          value={saleDate}
                          onChange={(e) => setSaleDate(e.target.value)}
                          className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-[15px] font-semibold outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15 transition-all text-slate-700" 
                        />
                      </div>
                    </div>
                    
                    <div className="flex flex-col md:flex-row gap-4 mt-4">
                      <div className="flex-1">
                        <label className="text-[11px] uppercase font-bold text-slate-500 mb-2 block tracking-wider">
                          {salePartyType === 'DEALER' ? 'Dealer Name' : 'Customer Name'} <span className="text-red-500">*</span>
                        </label>
                        <input type="text" name="customerName" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={salePartyType === 'DEALER' ? 'Enter Dealer Name' : 'Enter Customer Name'} className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-[15px] font-semibold outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15 transition-all text-slate-700" />
                      </div>
                      <div className="flex-1">
                        <label className="text-[11px] uppercase font-bold text-slate-500 mb-2 block tracking-wider">
                          {salePartyType === 'DEALER' ? 'Dealer Mobile (Optional)' : <>Customer Mobile Number <span className="text-red-500">*</span></>}
                        </label>
                        <input type="text" name="customerMobile" required={salePartyType !== 'DEALER'} value={customerMobile} onChange={(e) => setCustomerMobile(e.target.value)} pattern="[0-9]{10}" title="Please enter a valid 10-digit mobile number" placeholder="Enter Mobile Number" maxLength={10} className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-[15px] font-semibold outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15 transition-all text-slate-700" />
                      </div>
                    </div>

                    {salePartyType === 'CUSTOMER' && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                          <label className="text-[11px] uppercase font-bold text-slate-500 block tracking-wider">
                            Customer Full Address (Village / City) <span className="text-red-500">*</span>
                          </label>
                          <AddressScanButton
                            compact
                            existingDocs={(uploadedDocs || []).filter((d) =>
                              /aadhaa?r|rc\s*(back|front|book)/i.test(String(d?.docType || '')) &&
                              !String(d?.mimeType || '').includes('pdf')
                            )}
                            onAddressCaptured={(addr) => {
                              setBuyerAddress(addr);
                              setBuyerCity(addr);
                            }}
                          />
                        </div>
                        <input
                          type="text"
                          required
                          value={buyerAddress}
                          onChange={(e) => {
                            setBuyerAddress(e.target.value);
                            setBuyerCity(e.target.value);
                          }}
                          maxLength={140}
                          placeholder="Type full address or tap Scan Address (Aadhaar Back / RC)"
                          className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-[15px] font-semibold outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15 transition-all text-slate-700"
                        />
                      </div>
                    )}

                    {/* Collapsible Gujarati Bill-Book & Delivery Note Details (PDF metadata only) */}
                    {salePartyType === 'CUSTOMER' && (
                      <div className="shrink-0 mt-2 rounded-2xl border border-rose-200/70 bg-white overflow-hidden shadow-sm">
                        <button
                          type="button"
                          onClick={() => setShowBillBookFields((v) => !v)}
                          className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-rose-50/70 hover:bg-rose-50 transition-colors text-left"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-rose-900/10 text-rose-900 flex items-center justify-center shrink-0">
                              <ScrollText size={16} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-black text-rose-950 tracking-tight truncate">
                                Bill-Book &amp; Delivery Note Details (વાહન વેચાણ ખત)
                              </div>
                              <div className="text-[11px] font-medium text-rose-800/80 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                {saleWeekdayInfo.combined && <span>Day: {saleWeekdayInfo.combined}</span>}
                                <span>· {chassisAsPerRc && engineAsPerRc ? 'RC: As per RC Book' : 'Custom RC Specs'}</span>
                                {billCommissionNum > 0 && <span className="num">· Comm: ₹{billCommissionNum.toLocaleString('en-IN')}</span>}
                                {useEnglishFallback && <span className="font-bold text-indigo-700">· EN Fallback</span>}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-bold text-rose-900">
                            <span className="hidden sm:inline">{showBillBookFields ? 'Hide' : 'Edit'}</span>
                            {showBillBookFields ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </div>
                        </button>

                        {showBillBookFields && (
                          <div className="p-4 flex flex-col gap-4 border-t border-rose-100">
                            <p className="text-[11px] text-slate-600 bg-amber-50/80 border border-amber-200/70 rounded-xl px-3 py-2 font-medium leading-relaxed">
                              Tip: Enter dynamic names and addresses in <strong>English / Roman letters</strong> for crisp PDF print. All static Gujarati headings, bill-book layout, and 9 legal rules print automatically.
                            </p>

                            {/* Masked KYC Last-4 (Zero Raw 12-Digit Gov IDs) */}
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="text-[11px] uppercase font-bold text-slate-500 mb-1.5 block tracking-wider">
                                  Buyer Aadhaar Last 4
                                </label>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={4}
                                  value={aadhaarLast4}
                                  onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                  placeholder="1234"
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:border-rose-400 focus:bg-white transition-all min-h-[40px] tracking-widest"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] uppercase font-bold text-slate-500 mb-1.5 block tracking-wider">
                                  Buyer PAN Last 4
                                </label>
                                <input
                                  type="text"
                                  maxLength={4}
                                  value={panLast4}
                                  onChange={(e) => setPanLast4(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                                  placeholder="123F"
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-800 outline-none focus:border-rose-400 focus:bg-white transition-all min-h-[40px] tracking-widest"
                                />
                              </div>
                            </div>
                            {(aadhaarLast4 || panLast4) && (
                              <div className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                                Masked preview: {aadhaarLast4 ? `Aadhaar XXXX-XXXX-${aadhaarLast4}` : ''}
                                {aadhaarLast4 && panLast4 ? ' · ' : ''}
                                {panLast4 ? `PAN XXXXXX${panLast4}` : ''} (Only last 4 saved — full IDs never stored)
                              </div>
                            )}

                            {/* Handover Time & Auto Day of Week */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="text-[11px] uppercase font-bold text-slate-500 mb-1.5 block tracking-wider">
                                  Handover Time (સમય)
                                </label>
                                <input
                                  type="text"
                                  value={handoverTime}
                                  onChange={(e) => setHandoverTime(e.target.value)}
                                  maxLength={20}
                                  placeholder="e.g. 11:30 AM"
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white transition-all min-h-[40px]"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] uppercase font-bold text-slate-500 mb-1.5 block tracking-wider">
                                  Auto Day of Week (વાર)
                                </label>
                                <div className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-900 min-h-[40px] flex items-center gap-2">
                                  <CalendarClock size={14} className="text-emerald-700 shrink-0" />
                                  <span>{saleWeekdayInfo.combined || 'Select Sale Date'}</span>
                                </div>
                              </div>
                            </div>

                            {/* Vehicle Verification Specs */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="text-[11px] uppercase font-bold text-slate-500 mb-1.5 block tracking-wider">
                                  Color (કલર)
                                </label>
                                <input
                                  type="text"
                                  value={vehicleColor}
                                  onChange={(e) => setVehicleColor(e.target.value)}
                                  maxLength={24}
                                  placeholder="e.g. White / Silver"
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white transition-all min-h-[40px]"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Chassis No.</label>
                                  <label className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      checked={chassisAsPerRc}
                                      onChange={(e) => setChassisAsPerRc(e.target.checked)}
                                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    As per RC
                                  </label>
                                </div>
                                <input
                                  type="text"
                                  value={chassisAsPerRc ? 'As per RC Book' : chassisNumber}
                                  disabled={chassisAsPerRc}
                                  onChange={(e) => setChassisNumber(e.target.value.toUpperCase())}
                                  maxLength={30}
                                  placeholder="Enter Chassis No."
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white transition-all min-h-[40px] disabled:text-slate-500 disabled:bg-slate-100"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Engine No.</label>
                                  <label className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      checked={engineAsPerRc}
                                      onChange={(e) => setEngineAsPerRc(e.target.checked)}
                                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    As per RC
                                  </label>
                                </div>
                                <input
                                  type="text"
                                  value={engineAsPerRc ? 'As per RC Book' : engineNumber}
                                  disabled={engineAsPerRc}
                                  onChange={(e) => setEngineNumber(e.target.value.toUpperCase())}
                                  maxLength={30}
                                  placeholder="Enter Engine No."
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white transition-all min-h-[40px] disabled:text-slate-500 disabled:bg-slate-100"
                                />
                              </div>
                            </div>

                            {/* 5-Row Deal Price Preview (Commission is PDF display-only) */}
                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[11px] font-black uppercase tracking-wider text-rose-900">
                                  5-Row Bill-Book Price Preview (રકમની વિગત)
                                </span>
                                <span className="text-[10px] font-semibold text-slate-500">
                                  Commission is PDF display-only (zero ledger impact)
                                </span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                                <div className="bg-white rounded-lg border border-slate-200 p-2">
                                  <div className="text-[10px] font-bold text-slate-500">Sale (વે.કિંમત)</div>
                                  <div className="font-black text-slate-900 num mt-0.5">₹{salePriceNum.toLocaleString('en-IN')}</div>
                                </div>
                                <div className="bg-white rounded-lg border border-rose-200 p-2">
                                  <label className="text-[10px] font-bold text-rose-700 block">Comm. (કમીશન)</label>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={commissionAmount}
                                    onChange={(e) => setCommissionAmount(handleAmountFormat(e.target.value))}
                                    placeholder="0"
                                    className="w-full text-xs font-black text-rose-900 outline-none bg-transparent num mt-0.5"
                                  />
                                </div>
                                <div className="bg-rose-50/80 rounded-lg border border-rose-200 p-2">
                                  <div className="text-[10px] font-bold text-rose-800">Total (કુલ)</div>
                                  <div className="font-black text-rose-950 num mt-0.5">₹{billTotalNum.toLocaleString('en-IN')}</div>
                                </div>
                                <div className="bg-emerald-50/80 rounded-lg border border-emerald-200 p-2">
                                  <div className="text-[10px] font-bold text-emerald-700">Advance (એડવાન્સ)</div>
                                  <div className="font-black text-emerald-900 num mt-0.5">₹{totalReceivedAmount.toLocaleString('en-IN')}</div>
                                </div>
                                <div className="bg-amber-50/80 rounded-lg border border-amber-200 p-2 col-span-2 sm:col-span-1">
                                  <div className="text-[10px] font-bold text-amber-800">Balance (બાકી)</div>
                                  <div className="font-black text-amber-950 num mt-0.5">₹{billBalanceNum.toLocaleString('en-IN')}</div>
                                </div>
                              </div>
                            </div>

                            {/* Delivery Note (`ડિલીવરી નોટ`) */}
                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
                              <div className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                                Delivery Note (ડિલીવરી નોટ)
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Delivery Date</label>
                                  <input
                                    type="date"
                                    value={effectiveDeliveryDate}
                                    onChange={(e) => setDeliveryDate(e.target.value)}
                                    className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 min-h-[38px]"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Delivery Time</label>
                                  <input
                                    type="text"
                                    value={deliveryTime}
                                    onChange={(e) => setDeliveryTime(e.target.value)}
                                    maxLength={20}
                                    placeholder={handoverTime || 'Same as handover'}
                                    className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 min-h-[38px]"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Balance Due Days</label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={balanceDueDays}
                                    onChange={(e) => setBalanceDueDays(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                                    placeholder="e.g. 15"
                                    className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 min-h-[38px] num"
                                  />
                                </div>
                              </div>
                              {deliveryDueInfo && (
                                <div className="text-[11px] font-bold text-rose-900 bg-rose-50 border border-rose-200/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
                                  <span>Due in {deliveryDueInfo.days} day(s): {deliveryDueInfo.formatted}</span>
                                  <span>{deliveryDueInfo.weekday.combined}</span>
                                </div>
                              )}
                            </div>

                            {/* Optional External Seller / Broker Info */}
                            <div className="rounded-xl border border-slate-200 p-3 flex flex-col gap-2.5">
                              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={useExternalSeller}
                                  onChange={(e) => setUseExternalSeller(e.target.checked)}
                                  className="rounded border-slate-300 text-rose-700 focus:ring-rose-500"
                                />
                                Hariram Motors as Broker / External Seller (વાહન વેચનાર)
                              </label>
                              {useExternalSeller && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                  <input
                                    type="text"
                                    value={externalSellerName}
                                    onChange={(e) => setExternalSellerName(e.target.value)}
                                    maxLength={64}
                                    placeholder="Seller Full Name (English)"
                                    className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px]"
                                  />
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={externalSellerMobile}
                                    onChange={(e) => setExternalSellerMobile(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                                    maxLength={10}
                                    placeholder="Seller 10-digit Mobile (Optional)"
                                    className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px] num"
                                  />
                                </div>
                              )}
                            </div>

                            {/* English Fallback Print Toggle */}
                            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={useEnglishFallback}
                                onChange={(e) => setUseEnglishFallback(e.target.checked)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              Print English fallback layout instead of Gujarati bill book
                            </label>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  
                  <div className={`p-3 rounded-lg border flex flex-col md:flex-row md:items-center justify-between gap-3 ${overpaidAmount > 0 ? 'bg-red-50 border-red-200 shadow-sm' : pendingBalance !== 0 ? 'bg-amber-50 border-amber-200 shadow-sm' : 'bg-slate-50 border-slate-200'}`}>
                    <div>
                      <div className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${overpaidAmount > 0 ? 'text-red-700' : pendingBalance !== 0 ? 'text-amber-700' : 'text-slate-500'}`}>
                        {overpaidAmount > 0 ? 'Payment exceeds total amount' : 'Pending Balance (Customer Owes)'}
                      </div>
                      {overpaidAmount > 0 ? (
                        <div className="font-black text-lg text-red-600 bg-red-100 px-2 py-0.5 rounded border border-red-300 w-max">
                          Exceeds by ₹{overpaidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      ) : (
                        <div className={`font-black text-lg ${pendingBalance !== 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                          ₹{pendingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      )}
                    </div>
                    
                    {pendingBalance !== 0 && (
                      <div className="flex-1 w-full md:w-auto">
                        <label className="text-[10px] uppercase font-bold text-amber-700 mb-2 block tracking-wider">Select Loan Agent / Financier (Optional for Direct Customer)</label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <select
                            id="receivableAccountId"
                            name="receivableAccountId"
                            value={receivableAccountId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setReceivableAccountId(nextId);
                              if (!nextId) setReceivablePaymentMode('');
                            }}
                            className="flex-[1.5] p-3 rounded-xl border border-amber-200 bg-white shadow-inner text-sm font-bold outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 text-amber-900 transition-all"
                          >
                            <option value="">-- Direct Customer Udhari --</option>
                            {accounts?.filter(a => a.type === 'DSA_AGENT' || a.type === 'FINANCIER').map(acc => (
                              <option key={acc.id} value={acc.id}>{acc.name} ({acc.type === 'FINANCIER' ? 'Financier' : 'Agent'})</option>
                            ))}
                          </select>
                          {receivableAccountId && (
                            <select
                              id="receivablePaymentMode"
                              name="receivablePaymentMode"
                              value={receivablePaymentMode}
                              onChange={(e) => setReceivablePaymentMode(e.target.value)}
                              className="flex-1 p-3 rounded-xl border border-amber-200 bg-white shadow-inner text-sm font-bold outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 text-amber-900 transition-all"
                            >
                              <option value="">Select Cash/Bank</option>
                              <option value="CASH">Cash</option>
                              <option value="BANK">Bank</option>
                            </select>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  
                  {/* Payments Section */}
                  <div className="bg-slate-50/50 p-4 md:p-6 rounded-2xl border border-slate-100 flex flex-col gap-4">
                    <div className="flex items-center justify-between pb-1">
                      <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Payments Received</div>
                      <button 
                        type="button" 
                        onClick={addPayment}
                        className="text-[11px] uppercase font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors shadow-sm border border-indigo-100"
                      >
                        <PlusCircle size={14} /> Add Payment
                      </button>
                    </div>

                    <div className="flex flex-col gap-3">
                      {payments.map((p, index) => (
                        <div key={p.id} className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center gap-3 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] hover:border-slate-300 transition-all">
                          <div className="flex-1 md:max-w-[140px]">
                            <input 
                              type="date" 
                              name="paymentDates" 
                              required 
                              value={p.date || getLocalDateString()}
                              onChange={(e) => updatePayment(p.id, 'date', e.target.value)}
                              className="w-full p-3 rounded-lg border-0 bg-slate-100 shadow-inner text-sm font-semibold outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700 transition-all" 
                            />
                          </div>
                          <div className="flex-1">
                            <select 
                              name="paymentModes" 
                              value={p.mode}
                              onChange={(e) => updatePayment(p.id, 'mode', e.target.value)}
                              className="w-full p-3 rounded-lg border-0 bg-slate-100 shadow-inner text-sm font-semibold outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700 transition-all"
                            >
                              <option value="">Mode</option>
                              <option value="CASH">Cash</option>
                              <option value="BANK">Bank</option>
                            </select>
                          </div>
                          <div className="flex-[1.5]">
                            {p.mode === 'CASH' ? (
                              <>
                                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-700">💵 Cash (Auto-selected)</div>
                                <input type="hidden" name="paymentAccountIds" value={accounts?.find(a => a.type === 'CASH')?.id || ''} />
                              </>
                            ) : (
                              <select 
                                name="paymentAccountIds" 
                                value={p.accountId}
                                onChange={(e) => updatePayment(p.id, 'accountId', e.target.value)}
                                className="w-full p-3 rounded-lg border-0 bg-slate-100 shadow-inner text-sm font-semibold outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700 transition-all"
                              >
                                <option value="">Select Account...</option>
                                {accounts?.filter(acc => p.mode === 'BANK' ? acc.type === 'BANK' : (p.mode === '' ? true : acc.type === p.mode)).map(acc => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                              </select>
                            )}
                          </div>
                          <div className="flex-1">
                            <input 
                              type="text" 
                              inputMode="decimal"
                              name="paymentAmounts" 
                              placeholder="Amount" 
                              required 
                              value={p.amount || ''}
                              onChange={(e) => updatePayment(p.id, 'amount', handleAmountFormat(e.target.value))}
                              className="w-full p-3 rounded-lg border-0 bg-slate-100 shadow-inner text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 placeholder:font-medium transition-all" 
                            />
                          </div>
                          {payments.length > 1 && (
                            <button 
                              type="button" 
                              aria-label="Remove payment source"
                              onClick={() => removePayment(p.id)}
                              className="p-3 text-slate-400 hover:bg-red-50 hover:text-red-600 rounded-lg transition-colors shrink-0"
                              title="Remove Payment"
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {currentStep === 2 && (
                <>
                  {/* Compact Step 1 Summary */}
                  <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                          Step 1 Summary
                        </span>
                        <span className="text-sm font-black text-slate-900 truncate">
                          {selectedVehicle?.make} {selectedVehicle?.model}{selectedVehicle?.year ? ` (${selectedVehicle.year})` : ''}
                        </span>
                        {selectedVehicle?.registration && (
                          <span className="text-[11px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded border border-emerald-200">
                            {selectedVehicle.registration}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>Buyer: <strong className="text-slate-900">{customerName}</strong> ({salePartyType === 'DEALER' ? 'Dealer' : 'Customer'})</span>
                        <span>Sale: <strong className="text-emerald-700">₹{parseNumericAmount(salePrice).toLocaleString('en-IN')}</strong></span>
                        <span>Received: <strong className="text-slate-900">₹{totalReceivedAmount.toLocaleString('en-IN')}</strong></span>
                        {pendingBalance > 0 && (
                          <span className="text-amber-700 font-bold">
                            Pending: ₹{pendingBalance.toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="text-xs font-bold text-emerald-700 bg-white hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg transition-colors shrink-0 self-start sm:self-center"
                    >
                      Edit Deal
                    </button>
                  </div>

                  {/* Buyer KYC & Delivery Documents */}
                  <div className="bg-slate-50/60 p-4 md:p-6 rounded-2xl border border-slate-200/80 flex flex-col gap-4 flex-1">
                    <div className="flex items-start sm:items-center justify-between gap-2 flex-col sm:flex-row">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                          <FileText size={18} />
                        </div>
                        <div>
                          <div className="text-xs font-black text-slate-800 uppercase tracking-wider">
                            Buyer KYC &amp; Delivery Documents
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                            Upload buyer Aadhaar, PAN, delivery photos or signed papers before completing the sale.
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                        Optional · Saved to Cloud Vault
                      </span>
                    </div>
                    <DocumentUploader
                      vehicleId={selectedVehicleId}
                      documents={uploadedDocs}
                      onChange={setUploadedDocs}
                      onUploadingChange={(_busy, meta) => setUploadState(meta || { active: 0, total: 0 })}
                      stage="SALE"
                      compact={false}
                    />
                  </div>
                </>
              )}

              {currentStep === 3 && (
                <div className="flex flex-col gap-5 py-2">
                  {(() => {
                    const isSignedSale = ['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement?.status);
                    return (
                      <div className={`rounded-2xl p-5 flex items-start gap-4 border ${isSignedSale ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-300'}`}>
                        <div className={`w-11 h-11 rounded-full text-white flex items-center justify-center shrink-0 shadow-sm ${isSignedSale ? 'bg-emerald-600' : 'bg-amber-600'}`}>
                          {isSignedSale ? <CheckCircle2 size={22} /> : <Fingerprint size={22} />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className={`text-base font-black ${isSignedSale ? 'text-emerald-900' : 'text-amber-950'}`}>
                            {isSignedSale
                              ? 'Sale Completed & e-Sign Verified!'
                              : 'Sale Saved — Customer e-Sign Pending!'}
                          </h3>
                          <p className={`text-xs font-medium mt-1 ${isSignedSale ? 'text-emerald-800/80' : 'text-amber-900'}`}>
                            {previewVehicleLabel} is reserved as SOLD to <strong>{savedSaleInfo?.customerName}</strong>
                            {savedSaleInfo?.salePrice ? ` for ₹${Number(savedSaleInfo.salePrice).toLocaleString('en-IN')}` : ''}.
                            {!isSignedSale && ' Agreement is NOT signed yet — complete Aadhaar e-Sign below before handover so the signed PDF saves to Drive & auto-sends on WhatsApp.'}
                          </p>
                          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10.5px] font-bold">
                            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-emerald-200 text-emerald-800">
                              1. Deal Saved ✓
                            </div>
                            <div className={`px-2.5 py-1.5 rounded-lg border ${isSignedSale ? 'bg-white/80 border-emerald-200 text-emerald-800' : 'bg-white/90 border-amber-300 text-amber-900'}`}>
                              2. Aadhaar OTP {isSignedSale ? 'Verified ✓' : 'Pending…'}
                            </div>
                            <div className={`px-2.5 py-1.5 rounded-lg border ${isSignedSale ? 'bg-white/80 border-emerald-200 text-emerald-800' : 'bg-white/70 border-slate-200 text-slate-600'}`}>
                              3. Drive + WhatsApp {isSignedSale ? 'Ready ✓' : 'Auto after OTP'}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                          <Fingerprint size={20} />
                        </div>
                        <div>
                          <div className="text-sm font-black text-slate-900">
                            A4 Sale Agreement PDF &amp; Aadhaar e-Sign
                          </div>
                          <div className="text-xs text-slate-500 font-medium">
                            Preview the agreement, share the signing link/QR, or upload an offline signed copy.
                          </div>
                        </div>
                      </div>
                      {previewAgreement?.status && (
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                          ['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement.status)
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : previewAgreement.status === 'PENDING_SIGN'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}>
                          {previewAgreement.status.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                      {previewAgreement ? (
                        <button
                          type="button"
                          onClick={() => setAgreementModalOpen(true)}
                          className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2"
                        >
                          <Fingerprint size={17} />
                          {['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement.status)
                            ? 'View / Print Signed PDF'
                            : 'Open PDF & e-Sign'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isRetryingAgreement}
                          onClick={handleRetryAgreement}
                          className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          <RefreshCw size={16} className={isRetryingAgreement ? 'animate-spin' : ''} />
                          {isRetryingAgreement ? 'Generating PDF...' : 'Generate PDF & e-Sign'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="sticky -bottom-3.5 sm:-bottom-6 z-20 pt-3 sm:pt-4 border-t border-slate-100 flex justify-between items-center gap-2.5 sm:gap-3 mt-auto shrink-0 bg-white -mx-3.5 sm:-mx-6 -mb-3.5 sm:-mb-6 px-3.5 sm:px-6 py-3 sm:py-4 pb-[max(env(safe-area-inset-bottom,0px),14px)] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.45)]">
                {currentStep === 1 && (
                  <>
                    <button 
                      type="button" 
                      onClick={handleDiscardClose}
                      className="px-5 py-3 rounded-xl font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleNextToDocs}
                      disabled={!selectedVehicleId || inStock?.length === 0}
                      className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      Next: Docs &amp; List
                      <ArrowRight size={18} />
                    </button>
                  </>
                )}

                {currentStep === 2 && (!warningState || warningState === 'UDHARI_ACCEPTED') && (
                  <>
                    <button 
                      type="button" 
                      onClick={() => goToStep(1)}
                      disabled={isSubmitting}
                      className="px-5 py-3 rounded-xl font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors flex items-center gap-2 disabled:opacity-50"
                    >
                      <ArrowLeft size={16} />
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || isUploadingDocs || !selectedVehicleId || inStock?.length === 0}
                      className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      {isUploadingDocs
                        ? `Uploading (${Math.max(1, uploadState.total - uploadState.active + 1)}/${Math.max(1, uploadState.total)})...`
                        : isSubmitting ? 'Saving Sale...' : salePartyType === 'CUSTOMER' ? (
                        <>
                          Save &amp; Next: PDF &amp; e-Sign
                          <ArrowRight size={18} />
                        </>
                      ) : (
                        <>
                          <HandCoins size={18} />
                          Confirm Sale
                        </>
                      )}
                    </button>
                  </>
                )}

                {currentStep === 2 && warningState === 'UDHARI' && (
                  <div className="flex flex-col sm:flex-row items-center justify-between w-full p-4 bg-amber-50 border border-amber-200 rounded-xl animate-in slide-in-from-bottom-2 duration-300">
                    <div className="mb-3 sm:mb-0">
                       <h3 className="text-amber-900 font-bold text-sm mb-1 flex items-center gap-1.5">
                         Customer Udhari Warning!
                       </h3>
                       <p className="text-amber-700 text-xs font-medium max-w-sm">
                         You did not select a Loan Agent. <strong className="text-amber-800">₹{pendingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> will be kept pending on the customer&apos;s account. Are you OK to proceed?
                       </p>
                    </div>
                    <div className="flex gap-2 w-full sm:w-auto shrink-0">
                      <button 
                        type="button" 
                        onClick={() => setWarningState(null)}
                        className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg font-bold text-amber-800 bg-amber-200/50 hover:bg-amber-200 transition-colors text-sm"
                      >
                        Wait, Go Back
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting || isUploadingDocs}
                        onClick={() => {
                          setWarningState('UDHARI_ACCEPTED');
                          handleSubmit(null, true);
                        }}
                        className="flex-1 sm:flex-none px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold transition-all shadow-sm text-sm flex items-center gap-2"
                      >
                        {isSubmitting ? 'Confirming...' : (
                          <>
                            <Check size={16} /> Yes, I am OK
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {currentStep === 3 && (
                  <div className="flex justify-end w-full gap-3">
                    <button
                      type="button"
                      onClick={handleFinishSale}
                      className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-all shadow-sm flex items-center gap-2"
                    >
                      <Check size={18} />
                      Done
                    </button>
                  </div>
                )}
              </div>
            </form>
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

      <AgreementPreviewModal
        isOpen={agreementModalOpen && Boolean(previewAgreement)}
        onClose={() => {
          setAgreementModalOpen(false);
        }}
        agreement={previewAgreement}
        vehicleLabel={previewVehicleLabel}
        onAgreementUpdated={setPreviewAgreement}
      />
    </>
  );
}
