'use client';
import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import {
  PlusCircle,
  X,
  AlertCircle,
  FolderCheck,
  CheckCircle2,
  History,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Fingerprint,
  RefreshCw,
  Check,
  ChevronDown,
  ChevronUp,
  ScrollText,
  CalendarClock,
} from 'lucide-react';
import toast from 'react-hot-toast';
import PartyTypeToggle from '@/components/PartyTypeToggle';
import DocumentUploader from '@/components/DocumentUploader';
import AddressScanButton from '@/components/AddressScanButton';
import DealProgressStepper from '@/components/DealProgressStepper';
import { cleanupPendingUploads } from '@/lib/shareHelper';
import { generateVehicleAgreement } from '@/actions/agreements';
import {
  getVehicleRegistrationHistory,
  lookupRepeatRegistration,
  checkDuplicateInStockRegistration,
} from '@/actions/inventory';
import { getWeekdayInfo } from '@/lib/saleBillBookLayout';
import { parseRcText } from '@/lib/rcParser';

const RcPhotoScanner = dynamic(() => import('@/components/RcPhotoScanner'), { ssr: false });
const AgreementPreviewModal = dynamic(() => import('./AgreementPreviewModal'), { ssr: false });

function getLocalDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLocalTimeString() {
  return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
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
  return {
    days,
    formatted: `${dd}/${mm}/${due.getFullYear()}`,
    weekday: getWeekdayInfo(due),
  };
}

const REQUIRED_DOCS = [
  'RC Book',
  'Aadhar Card',
  'PAN Card',
  'NOC',
  'Second Key',
  'TTO',
  'Insurance',
];

const REG_REGEX = /^[A-Za-z]{2}[ -]?[0-9]{2}[ -]?[A-Za-z]{0,3}[ -]?[0-9]{4}(?:[ -]?[A-Za-z0-9()\-]+)?$/;

export default function AddVehicleModal({ accounts, vehicleModels, addVehicleAction, initialOpen = false }) {
  const [isOpen, setIsOpen] = useState(Boolean(initialOpen));
  const mounted = useSyncExternalStore(
    () => () => { },
    () => true,
    () => false
  );
  const [currentStep, setCurrentStep] = useState(1); // 1: Deal & Amount, 2: Docs & List, 3: PDF & e-Sign

  const [selectedMake, setSelectedMake] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [registrationInput, setRegistrationInput] = useState('');
  const [yearInput, setYearInput] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getLocalDateString());
  const [legacyPaidAmount, setLegacyPaidAmount] = useState('');
  const [repeatMatches, setRepeatMatches] = useState([]);
  const [duplicateInStock, setDuplicateInStock] = useState(null);
  const [repeatHistoryExpanded, setRepeatHistoryExpanded] = useState(false);
  const [showRcPaste, setShowRcPaste] = useState(false);
  const [rcRawText, setRcRawText] = useState('');
  const [rcParsedPreview, setRcParsedPreview] = useState(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState(null);
  const [confirmClearDraft, setConfirmClearDraft] = useState(false);
  const [hardAdd, setHardAdd] = useState(false);
  const draftLoadedRef = useRef(false);

  const handleRcPhotoParsed = (parsed) => {
    if (!parsed) return [];
    const filled = [];
    const norm = (x) => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (parsed.registration) {
      setRegistrationInput(String(parsed.registration).toUpperCase());
      filled.push(`Reg ${parsed.registration}`);
    }
    if (parsed.sellerName && !sellerName.trim()) {
      setSellerName(parsed.sellerName);
      filled.push(`Owner ${parsed.sellerName}`);
    }
    if (parsed.modelYear && /^\d{4}$/.test(String(parsed.modelYear))) {
      setYearInput(String(parsed.modelYear));
      filled.push(`Year ${parsed.modelYear}`);
    }
    if (parsed.colour) {
      setVehicleColor(parsed.colour);
      filled.push(`Colour ${parsed.colour}`);
    }
    if (parsed.chassisNo) {
      setChassisNumber(parsed.chassisNo);
      setChassisAsPerRc(false);
      filled.push(`Chassis ${parsed.chassisNo}`);
    }
    if (parsed.engineNo) {
      setEngineNumber(parsed.engineNo);
      setEngineAsPerRc(false);
      filled.push(`Engine ${parsed.engineNo}`);
    }
    if (parsed.make && Array.isArray(vehicleModels)) {
      const makes = Array.from(new Set(vehicleModels.map((m) => m.make)));
      const mk =
        makes.find((m) => norm(m) === norm(parsed.make)) ||
        makes.find((m) => norm(m).includes(norm(parsed.make).slice(0, 4)));
      if (mk) {
        setSelectedMake(mk);
        filled.push(`Make ${mk}`);
        const models = vehicleModels.filter((m) => m.make === mk).map((m) => m.model);
        const md =
          models.find((m) => parsed.modelText && norm(parsed.modelText).includes(norm(m))) ||
          models.find((m) => parsed.modelText && norm(m).includes(norm(parsed.modelText).split(' ')[0] || '___'));
        if (md) {
          setSelectedModel(md);
          filled.push(`Model ${md}`);
        }
      }
    }
    return filled;
  };

  const handleRcDocUploaded = (docObj) => {
    setUploadedDocs((prev) => [...prev.filter((d) => d.docType !== docObj.docType), docObj]);
    setReceivedDocs((prev) => (prev.includes('RC Book') ? prev : [...prev, 'RC Book']));
  };

  const handleRcDocRemoved = (docType) => {
    setUploadedDocs((prev) => prev.filter((d) => d.docType !== docType));
  };

  const handleParseRcText = () => {
    const text = rcRawText.trim();
    if (text.length < 6) {
      toast.error('Paste text copied from RC photo (Google Lens / Live Text / Vahan).');
      return;
    }
    const parsed = parseRcText(text, '');
    const hasAny = Object.values(parsed || {}).some(Boolean);
    if (!hasAny) {
      toast.error('Could not recognize RC fields. Try pasting clearer RC text.');
      setRcParsedPreview(null);
      return;
    }
    setRcParsedPreview(parsed);
    toast.success('RC fields detected — review and click Apply.');
  };

  const handleApplyRcParsed = () => {
    if (!rcParsedPreview) return;
    if (rcParsedPreview.registration) {
      setRegistrationInput(String(rcParsedPreview.registration).toUpperCase());
    }
    if (rcParsedPreview.sellerName) {
      setSellerName(rcParsedPreview.sellerName);
    }
    if (rcParsedPreview.modelYear && /^\d{4}$/.test(String(rcParsedPreview.modelYear))) {
      setYearInput(String(rcParsedPreview.modelYear));
    }
    if (rcParsedPreview.colour) {
      setVehicleColor(rcParsedPreview.colour);
    }
    if (rcParsedPreview.chassisNo) {
      setChassisNumber(rcParsedPreview.chassisNo);
      setChassisAsPerRc(false);
    }
    if (rcParsedPreview.engineNo) {
      setEngineNumber(rcParsedPreview.engineNo);
      setEngineAsPerRc(false);
    }
    if (rcParsedPreview.make && Array.isArray(vehicleModels)) {
      const matchedMake = Array.from(new Set(vehicleModels.map((m) => m.make))).find(
        (m) => m.toLowerCase() === rcParsedPreview.make.toLowerCase()
      );
      if (matchedMake) {
        setSelectedMake(matchedMake);
        if (rcParsedPreview.modelText) {
          const target = rcParsedPreview.modelText.toLowerCase();
          const matchedModel = vehicleModels.find(
            (m) =>
              m.make === matchedMake &&
              (m.model.toLowerCase() === target || target.includes(m.model.toLowerCase()) || m.model.toLowerCase().includes(target))
          );
          if (matchedModel) setSelectedModel(matchedModel.model);
        }
      }
    }
    setShowRcPaste(false);
    setRcRawText('');
    setRcParsedPreview(null);
    toast.success('Applied RC details — please double-check before saving.');
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadState, setUploadState] = useState({ active: 0, total: 0 });
  const isUploadingDocs = uploadState.active > 0;
  const [error, setError] = useState(null);
  const [receivedDocs, setReceivedDocs] = useState([]);
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [purchasePartyType, setPurchasePartyType] = useState('CUSTOMER');
  const [sellerName, setSellerName] = useState('');
  const [sellerMobile, setSellerMobile] = useState('');

  // Gujarati Purchase Bill-Book (`વાહન ખરીદ ખત` + `દસ્તાવેજ અને કબ્જા નોટ`) — PDF metadata only
  const [showPurchaseBillFields, setShowPurchaseBillFields] = useState(false);
  const [sellerAddress, setSellerAddress] = useState('');
  const [sellerCity, setSellerCity] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [panLast4, setPanLast4] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [chassisNumber, setChassisNumber] = useState('');
  const [chassisAsPerRc, setChassisAsPerRc] = useState(true);
  const [engineNumber, setEngineNumber] = useState('');
  const [engineAsPerRc, setEngineAsPerRc] = useState(true);
  const [handoverTime, setHandoverTime] = useState(() => getLocalTimeString());
  const [deductionAmount, setDeductionAmount] = useState('');
  const [pendingDocsDueDays, setPendingDocsDueDays] = useState('');
  const [docsNote, setDocsNote] = useState('');
  const [useEnglishFallback, setUseEnglishFallback] = useState(false);

  const [purchasePrice, setPurchasePrice] = useState('');
  const [isLegacy, setIsLegacy] = useState(false);
  const [firmPayments, setFirmPayments] = useState([{ id: 1, mode: '', accountId: '', amount: '' }]);

  const [partnerAccountId, setPartnerAccountId] = useState('');
  const [partnerInvestment, setPartnerInvestment] = useState('');
  const [profitSharePercentage, setProfitSharePercentage] = useState('');
  const [partnerPaid1Amount, setPartnerPaid1Amount] = useState('');
  const [partnerPayment1Mode, setPartnerPayment1Mode] = useState('');
  const [partnerPayment1AccountId, setPartnerPayment1AccountId] = useState('');
  const [partnerPaid2Amount, setPartnerPaid2Amount] = useState('');
  const [partnerPayment2Mode, setPartnerPayment2Mode] = useState('');
  const [partnerPayment2AccountId, setPartnerPayment2AccountId] = useState('');

  const [savedVehicleInfo, setSavedVehicleInfo] = useState(null);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [previewVehicleLabel, setPreviewVehicleLabel] = useState('');
  const [agreementModalOpen, setAgreementModalOpen] = useState(false);
  const [isRetryingAgreement, setIsRetryingAgreement] = useState(false);

  const formBodyRef = useRef(null);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      const resetTimer = setTimeout(() => {
        setRepeatMatches([]);
        setDuplicateInStock(null);
        setRepeatHistoryExpanded(false);
        setShowRcPaste(false);
        setRcRawText('');
        setRcParsedPreview(null);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
    const clean = registrationInput.trim().toUpperCase();
    const compact = clean.replace(/[^A-Z0-9]/g, '');
    if (compact.length < 5) {
      const clearTimer = setTimeout(() => {
        setRepeatMatches([]);
        setDuplicateInStock(null);
      }, 0);
      return () => clearTimeout(clearTimer);
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const [histRes, fallbackRes, dupRes] = await Promise.all([
        getVehicleRegistrationHistory(clean),
        lookupRepeatRegistration(clean),
        checkDuplicateInStockRegistration(clean),
      ]);
      if (cancelled) return;
      const merged =
        histRes?.success && histRes.history?.length > 0
          ? histRes.history
          : fallbackRes?.success
            ? fallbackRes.matches || []
            : [];
      setRepeatMatches(merged);
      setDuplicateInStock(dupRes?.success && dupRes.exists ? dupRes.match : null);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, registrationInput]);

  const handleAutoFillFromHistory = (match) => {
    if (!match) return;
    if (match.make) setSelectedMake(match.make);
    if (match.model) setSelectedModel(match.model);
    if (match.year) setYearInput(String(match.year));
    toast.success(`Auto-filled ${match.make} ${match.model}${match.year ? ` (${match.year})` : ''}`);
  };

  const toggleDocument = (docName) => {
    setReceivedDocs((prev) =>
      prev.includes(docName) ? prev.filter((d) => d !== docName) : [...prev, docName]
    );
  };

  const formatIndianNumber = (val) => {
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

  const addFirmPayment = () => {
    setFirmPayments([...firmPayments, { id: Date.now() + Math.random(), mode: '', accountId: '', amount: '' }]);
  };

  const removeFirmPayment = (id) => {
    setFirmPayments(firmPayments.filter((p) => p.id !== id));
  };

  const updateFirmPayment = (id, field, value) => {
    setFirmPayments(
      firmPayments.map((p) => {
        if (p.id === id) {
          if (field === 'amount') return { ...p, amount: formatIndianNumber(value) };
          if (field === 'mode') {
            return {
              ...p,
              mode: value,
              accountId: value === 'CASH' ? accounts?.find((a) => a.type === 'CASH')?.id || '' : '',
            };
          }
          return { ...p, [field]: value };
        }
        return p;
      })
    );
  };

  const handlePriceChange = (e) => setPurchasePrice(formatIndianNumber(e.target.value));

  const handleInvestmentChange = (e) => {
    const val = formatIndianNumber(e.target.value);
    setPartnerInvestment(val);
    const cost = Number((purchasePrice || '').replace(/,/g, ''));
    const parsedVal = Number(val.replace(/,/g, ''));
    if (cost > 0 && val !== '') {
      const percentage = (parsedVal / cost) * 100;
      setProfitSharePercentage(percentage.toFixed(2).replace(/\.00$/, ''));
    } else if (val === '') {
      setProfitSharePercentage('');
    }
  };

  const handlePercentageChange = (e) => {
    let val = e.target.value.replace(/[^0-9.]/g, '');
    const parts = val.split('.');
    if (parts.length > 2) val = parts[0] + '.' + parts.slice(1).join('');

    setProfitSharePercentage(val);
    const cost = Number((purchasePrice || '').replace(/,/g, ''));
    if (cost > 0 && val !== '') {
      const investment = (Number(val) / 100) * cost;
      setPartnerInvestment(formatIndianNumber(investment.toFixed(2).replace(/\.00$/, '')));
    } else if (val === '') {
      setPartnerInvestment('');
    }
  };

  const totalCost = Number((purchasePrice || '').replace(/,/g, '')) || 0;
  const totalFirmPaid = firmPayments.reduce(
    (sum, p) => sum + (Number((p.amount || '').replace(/,/g, '')) || 0),
    0
  );
  const totalPartnerInv = Number((partnerInvestment || '').replace(/,/g, '')) || 0;
  const rawPendingBalance = Math.round((totalCost - totalFirmPaid - totalPartnerInv) * 100) / 100;
  const pendingBalance = Math.max(0, rawPendingBalance);
  const overpaidAmount = rawPendingBalance < 0 ? Math.abs(rawPendingBalance) : 0;

  const needsEsignStep = purchasePartyType === 'CUSTOMER' && !isLegacy;
  const purchaseWeekdayInfo = getWeekdayInfo(purchaseDate);
  const pendingDocsDueInfo = computeDueDateInfo(purchaseDate, pendingDocsDueDays);
  const deductionNum = parseFloat((deductionAmount || '').replace(/,/g, '')) || 0;
  const billNetPayable = Math.max(0, totalCost - deductionNum);
  const billPaidTotal = totalFirmPaid + totalPartnerInv;
  const billBalanceRemaining = Math.max(0, billNetPayable - billPaidTotal);

  const buildPurchaseAgreementExtras = () => ({
    place: sellerAddress.trim(),
    rcDetails: {
      chassisNumber: chassisAsPerRc ? 'As per RC Book' : chassisNumber.trim(),
      engineNumber: engineAsPerRc ? 'As per RC Book' : engineNumber.trim(),
      color: vehicleColor.trim(),
    },
    billBookDetails: {
      partyAddress: sellerAddress.trim(),
      buyerCity: sellerAddress.trim(),
      handoverTime: handoverTime.trim(),
      deliveryDate: purchaseDate || '',
      deliveryTime: handoverTime.trim(),
      deductionAmount: deductionNum > 0 ? deductionNum : 0,
      balanceDueDays: pendingDocsDueDays.replace(/[^\d]/g, '').slice(0, 3),
      docsNote: docsNote.trim(),
      aadhaarLast4: aadhaarLast4.replace(/\D/g, '').slice(-4),
      panLast4: panLast4.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-4),
      useEnglishFallback: Boolean(useEnglishFallback),
    },
  });

  const resetAllState = () => {
    setCurrentStep(1);
    setPurchasePrice('');
    setPurchaseDate(getLocalDateString());
    setLegacyPaidAmount('');
    setShowPurchaseBillFields(false);
    setSellerAddress('');
    setSellerCity('');
    setAadhaarLast4('');
    setPanLast4('');
    setVehicleColor('');
    setDuplicateInStock(null);
    setChassisNumber('');
    setChassisAsPerRc(true);
    setEngineNumber('');
    setEngineAsPerRc(true);
    setHandoverTime(getLocalTimeString());
    setDeductionAmount('');
    setPendingDocsDueDays('');
    setDocsNote('');
    setUseEnglishFallback(false);
    setFirmPayments([{ id: 1, mode: '', accountId: '', amount: '' }]);
    setPartnerAccountId('');
    setPartnerInvestment('');
    setProfitSharePercentage('');
    setPartnerPaid1Amount('');
    setPartnerPayment1Mode('');
    setPartnerPayment1AccountId('');
    setPartnerPaid2Amount('');
    setPartnerPayment2Mode('');
    setPartnerPayment2AccountId('');
    setIsLegacy(false);
    setPurchasePartyType('CUSTOMER');
    setSelectedMake('');
    setSelectedModel('');
    setRegistrationInput('');
    setYearInput('');
    setRepeatMatches([]);
    setRepeatHistoryExpanded(false);
    setSellerName('');
    setSellerMobile('');
    setReceivedDocs([]);
    setUploadedDocs([]);
    setHardAdd(false);
    setError(null);
    setSavedVehicleInfo(null);
    setPreviewAgreement(null);
    setPreviewVehicleLabel('');
    setAgreementModalOpen(false);
  };

  const goToStep = (step) => {
    setCurrentStep(step);
    setError(null);
    if (formBodyRef.current) {
      formBodyRef.current.scrollTop = 0;
    }
  };

  const rcUploaded = useMemo(() => {
    const types = new Set((uploadedDocs || []).map((d) => String(d?.docType || '')));
    return types.has('RC Front') && types.has('RC Back');
  }, [uploadedDocs]);
  const rcLocked = !hardAdd && !rcUploaded && !isLegacy;

  const validateStep1 = () => {
    if (rcLocked) {
      toast.error('Upload RC Front + Back first — or tap Hard Add (Manual) to fill without RC.');
      return false;
    }
    if (!selectedMake) {
      toast.error('Please select a brand (Make).');
      return false;
    }
    if (!selectedModel) {
      toast.error('Please select a model.');
      return false;
    }
    const upperReg = registrationInput.trim().toUpperCase();
    if (!upperReg || !REG_REGEX.test(upperReg)) {
      toast.error('Invalid Registration Number format.');
      return false;
    }
    const cleanYear = yearInput.trim();
    if (cleanYear) {
      const parsedYear = Number(cleanYear);
      if (!/^\d{4}$/.test(cleanYear) || !Number.isInteger(parsedYear) || parsedYear < 1980 || parsedYear > 2040) {
        toast.error('Model Year must be a 4-digit year between 1980 and 2040 (e.g. 2024).');
        return false;
      }
    }
    if (purchasePartyType === 'CUSTOMER' && !isLegacy && !sellerName.trim()) {
      toast.error('Please enter Seller Name for Customer purchase agreement.');
      return false;
    }
    if (purchasePartyType === 'CUSTOMER' && !isLegacy && !sellerAddress.trim()) {
      toast.error('Please enter Seller Full Address (Village / City) manually.');
      return false;
    }
    if (sellerMobile.trim() && !/^[6-9]\d{9}$/.test(sellerMobile.trim())) {
      toast.error('Please enter a valid 10-digit Indian mobile number (starting with 6-9), or leave blank.');
      return false;
    }
    if (aadhaarLast4 && !/^\d{4}$/.test(aadhaarLast4)) {
      toast.error('Aadhaar Last 4 must be exactly 4 digits (never enter full 12-digit Aadhaar).');
      return false;
    }
    if (panLast4 && !/^[A-Z0-9]{4}$/.test(panLast4)) {
      toast.error('PAN Last 4 must be exactly 4 letters/digits.');
      return false;
    }
    if (duplicateInStock) {
      toast.error(`${duplicateInStock.registration || upperReg} is already IN STOCK (${duplicateInStock.make} ${duplicateInStock.model}). Do not add again.`);
      return false;
    }
    if (totalCost <= 0) {
      toast.error('Please enter a valid Car Price.');
      return false;
    }
    if (isLegacy && legacyPaidAmount.trim()) {
      const legacyPaidNum = Number(legacyPaidAmount.replace(/,/g, ''));
      if (!Number.isFinite(legacyPaidNum) || legacyPaidNum < 0) {
        toast.error('Amount paid cannot be negative.');
        return false;
      }
      if (legacyPaidNum > totalCost) {
        toast.error('Amount paid cannot exceed the car price.');
        return false;
      }
    }
    if (!isLegacy && !purchaseDate) {
      toast.error('Please select a Purchase Date.');
      return false;
    }
    if (!isLegacy && overpaidAmount > 0) {
      toast.error('Payment amounts cannot exceed the car price.');
      return false;
    }
    if (!isLegacy) {
      for (let i = 0; i < firmPayments.length; i++) {
        const p = firmPayments[i];
        const amt = Number((p.amount || '').replace(/,/g, '')) || 0;
        if ((amt > 0 || p.mode) && !p.accountId) {
          toast.error(`Please select an account for Payment #${i + 1}.`);
          return false;
        }
        if (p.mode === 'AGENT' && !p.agentPaymentMode) {
          toast.error(`Please select Cash/Bank mode for Agent Payment #${i + 1}.`);
          return false;
        }
      }
    }

    const pInv = parseFloat((partnerInvestment || '0').replace(/,/g, '')) || 0;
    const pShare = parseFloat(profitSharePercentage || '0') || 0;
    if (partnerAccountId || pInv > 0 || pShare > 0) {
      if (!partnerAccountId) {
        toast.error('Please select a Partner Account in the Partnership section.');
        return false;
      }
      if (pInv <= 0) {
        toast.error('Please enter a valid Partner Investment amount.');
        return false;
      }
      if (pShare <= 0) {
        toast.error('Please enter a valid Profit Share Percentage.');
        return false;
      }
    }

    if (!isLegacy) {
      const p1Amt = parseFloat((partnerPaid1Amount || '0').replace(/,/g, '')) || 0;
      const p2Amt = parseFloat((partnerPaid2Amount || '0').replace(/,/g, '')) || 0;
      if (p1Amt < 0 || p2Amt < 0) {
        toast.error('Partner payment amounts cannot be negative.');
        return false;
      }
      if (pInv > 0 && p1Amt + p2Amt > pInv) {
        toast.error(`Partner paid total (₹${(p1Amt + p2Amt).toLocaleString('en-IN')}) cannot exceed Partner Investment (₹${pInv.toLocaleString('en-IN')}).`);
        return false;
      }
      if ((p1Amt > 0 || partnerPayment1Mode) && !partnerPayment1AccountId) {
        toast.error('Please select an account for Partner Payment 1.');
        return false;
      }
      if ((p2Amt > 0 || partnerPayment2Mode) && !partnerPayment2AccountId) {
        toast.error('Please select an account for Partner Payment 2.');
        return false;
      }
    }

    return true;
  };

  const handleNextToDocs = async () => {
    if (!validateStep1()) return;
    // Fresh server-side duplicate guard in case debounce had not completed
    const dupRes = await checkDuplicateInStockRegistration(registrationInput);
    if (dupRes?.success && dupRes.exists && dupRes.match) {
      setDuplicateInStock(dupRes.match);
      toast.error(`${dupRes.match.registration || registrationInput} is already IN STOCK (${dupRes.match.make} ${dupRes.match.model}). Do not add again.`);
      return;
    }
    goToStep(2);
  };

  const handleFinish = () => {
    try { localStorage.removeItem('addVehicleDraft'); } catch { }
    setIsOpen(false);
    resetAllState();
  };

  const handleDiscardClose = () => {
    if (currentStep === 3) {
      handleFinish();
      return;
    }
    try { localStorage.removeItem('addVehicleDraft'); } catch { }
    cleanupPendingUploads(uploadedDocs);
    setIsOpen(false);
    resetAllState();
  };

  // Restore saved Buy Form draft when opening modal (never blocks fresh entry)
  useEffect(() => {
    if (!isOpen || draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    const timer = setTimeout(() => {
      try {
        const d = JSON.parse(localStorage.getItem('addVehicleDraft') || 'null');
        if (!d || typeof d !== 'object') return;
        const hasUseful = Boolean(d.sellerName || d.registrationInput || d.purchasePrice || d.selectedMake);
        if (!hasUseful) return;
        if (d.purchasePartyType) setPurchasePartyType(d.purchasePartyType);
        if (d.sellerName) setSellerName(d.sellerName);
        if (d.sellerMobile) setSellerMobile(d.sellerMobile);
        if (d.selectedMake) setSelectedMake(d.selectedMake);
        if (d.selectedModel) setSelectedModel(d.selectedModel);
        if (d.registrationInput) setRegistrationInput(d.registrationInput);
        if (d.yearInput) setYearInput(d.yearInput);
        if (d.purchaseDate) setPurchaseDate(d.purchaseDate);
        if (d.purchasePrice) setPurchasePrice(d.purchasePrice);
        if (d.sellerAddress) setSellerAddress(d.sellerAddress);
        if (d.sellerCity) setSellerCity(d.sellerCity);
        if (d.aadhaarLast4) setAadhaarLast4(String(d.aadhaarLast4).replace(/\D/g, '').slice(0, 4));
        if (d.panLast4) setPanLast4(String(d.panLast4).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
        if (d.vehicleColor) setVehicleColor(d.vehicleColor);
        if (d.chassisNumber) { setChassisNumber(d.chassisNumber); setChassisAsPerRc(false); }
        if (d.engineNumber) { setEngineNumber(d.engineNumber); setEngineAsPerRc(false); }
        if (d.handoverTime) setHandoverTime(String(d.handoverTime).slice(0, 20));
        if (d.docsNote) setDocsNote(String(d.docsNote).slice(0, 120));
        if (typeof d.isLegacy === 'boolean') setIsLegacy(d.isLegacy);
        if (Array.isArray(d.receivedDocs)) {
          setReceivedDocs(d.receivedDocs.filter((x) => typeof x === 'string' && !x.startsWith('__')));
        }
        if (Array.isArray(d.firmPayments) && d.firmPayments.length > 0) {
          setFirmPayments(d.firmPayments);
        }
        if (d.partnerAccountId) setPartnerAccountId(d.partnerAccountId);
        if (d.partnerInvestment) setPartnerInvestment(d.partnerInvestment);
        if (d.profitSharePercentage) setProfitSharePercentage(d.profitSharePercentage);
        if (d.partnerPaid1Amount) setPartnerPaid1Amount(d.partnerPaid1Amount);
        if (d.partnerPayment1Mode) setPartnerPayment1Mode(d.partnerPayment1Mode);
        if (d.partnerPaid2Amount) setPartnerPaid2Amount(d.partnerPaid2Amount);
        if (d.partnerPayment2Mode) setPartnerPayment2Mode(d.partnerPayment2Mode);
        setDraftRestored(true);
        setDraftSavedAt(d.savedAt || null);
        setHardAdd(true); // Never trap restored draft behind RC lock (photos aren't persisted in localStorage)
      } catch { }
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Auto-save Buy Form draft safely (no secrets, no raw 12-digit gov IDs, no photos)
  useEffect(() => {
    if (!isOpen || currentStep === 3) return;
    const hasUseful = Boolean(sellerName || registrationInput || purchasePrice || selectedMake);
    if (!hasUseful) return;
    const timer = setTimeout(() => {
      try {
        const now = Date.now();
        localStorage.setItem(
          'addVehicleDraft',
          JSON.stringify({
            savedAt: now,
            purchasePartyType,
            sellerName,
            sellerMobile,
            selectedMake,
            selectedModel,
            registrationInput,
            yearInput,
            purchaseDate,
            purchasePrice,
            sellerAddress,
            sellerCity,
            aadhaarLast4,
            panLast4,
            vehicleColor,
            chassisNumber,
            engineNumber,
            handoverTime,
            docsNote,
            isLegacy,
            receivedDocs,
            firmPayments,
            partnerAccountId,
            partnerInvestment,
            profitSharePercentage,
            partnerPaid1Amount,
            partnerPayment1Mode,
            partnerPaid2Amount,
            partnerPayment2Mode,
          })
        );
        setDraftSavedAt(now);
      } catch { }
    }, 600);
    return () => clearTimeout(timer);
  }, [
    isOpen,
    currentStep,
    purchasePartyType,
    sellerName,
    sellerMobile,
    selectedMake,
    selectedModel,
    registrationInput,
    yearInput,
    purchaseDate,
    purchasePrice,
    sellerAddress,
    sellerCity,
    aadhaarLast4,
    panLast4,
    vehicleColor,
    chassisNumber,
    engineNumber,
    handoverTime,
    docsNote,
    isLegacy,
    receivedDocs,
    firmPayments,
    partnerAccountId,
    partnerInvestment,
    profitSharePercentage,
    partnerPaid1Amount,
    partnerPayment1Mode,
    partnerPaid2Amount,
    partnerPayment2Mode,
  ]);

  const handleRetryAgreement = async () => {
    if (!savedVehicleInfo?.id || isRetryingAgreement) return;
    setIsRetryingAgreement(true);
    try {
      const agrRes = await generateVehicleAgreement({
        vehicleId: savedVehicleInfo.id,
        agreementType: 'PURCHASE',
        checklistDocs: savedVehicleInfo.docsSnapshot || receivedDocs,
        ...buildPurchaseAgreementExtras(),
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (currentStep === 1) {
      handleNextToDocs();
      return;
    }
    if (currentStep === 3) {
      handleFinish();
      return;
    }

    if (!validateStep1()) {
      goToStep(1);
      return;
    }

    // Fresh server-side duplicate check immediately before save
    const dupRes = await checkDuplicateInStockRegistration(registrationInput);
    if (dupRes?.success && dupRes.exists && dupRes.match) {
      setDuplicateInStock(dupRes.match);
      toast.error(`${dupRes.match.registration || registrationInput} is already IN STOCK. Do not add again.`);
      goToStep(1);
      return;
    }

    if (
      !isLegacy &&
      totalCost > 0 &&
      pendingBalance > 0 &&
      !window.confirm(
        `Payment total is ₹${(totalFirmPaid + totalPartnerInv).toLocaleString('en-IN')} vs Car Price ₹${totalCost.toLocaleString('en-IN')}.\n\nPending balance of ₹${pendingBalance.toLocaleString('en-IN')} will remain unpaid. Continue?`
      )
    ) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError(null);

    const formData = new FormData();
    if (isLegacy) formData.set('isLegacy', 'on');
    formData.set('purchasePartyType', purchasePartyType);
    formData.set('sellerName', sellerName.trim());
    formData.set('sellerMobile', sellerMobile.trim());
    formData.set('make', selectedMake);
    formData.set('model', selectedModel);
    formData.set('registration', registrationInput.trim().toUpperCase());
    if (yearInput) formData.set('year', yearInput);
    formData.set('purchasePrice', (purchasePrice || '0').replace(/,/g, ''));
    if (!isLegacy) {
      formData.set('purchaseDate', purchaseDate || getLocalDateString());
    } else if (legacyPaidAmount.trim()) {
      formData.set('legacyPaidAmount', legacyPaidAmount.replace(/,/g, '').trim());
    }

    const firmPaymentsData = firmPayments
      .map((p) => ({
        mode: p.mode,
        accountId: p.accountId,
        amount: parseFloat((p.amount || '0').replace(/,/g, '')),
        agentPaymentMode: p.agentPaymentMode || 'CASH',
      }))
      .filter((p) => p.amount > 0);
    formData.set('firmPaymentsJson', JSON.stringify(firmPaymentsData));
    formData.set('receivedDocsJson', JSON.stringify(receivedDocs));
    formData.set('uploadedDocsJson', JSON.stringify(uploadedDocs));
    formData.set('payableAccountId', '');

    if (partnerAccountId) formData.set('partnerAccountId', partnerAccountId);
    formData.set('partnerInvestment', (partnerInvestment || '0').replace(/,/g, ''));
    formData.set('profitSharePercentage', profitSharePercentage || '0');
    if (!isLegacy) {
      if (partnerPayment1Mode) formData.set('partnerPayment1Mode', partnerPayment1Mode);
      if (partnerPayment1AccountId) formData.set('partnerPayment1AccountId', partnerPayment1AccountId);
      if (partnerPaid1Amount) formData.set('partnerPaid1Amount', partnerPaid1Amount.replace(/,/g, ''));
      if (partnerPayment2Mode) formData.set('partnerPayment2Mode', partnerPayment2Mode);
      if (partnerPayment2AccountId) formData.set('partnerPayment2AccountId', partnerPayment2AccountId);
      if (partnerPaid2Amount) formData.set('partnerPaid2Amount', partnerPaid2Amount.replace(/,/g, ''));
    }

    try {
      const result = await addVehicleAction(formData);

      if (result && !result.success) {
        const msg = result.error || 'Failed to add vehicle';
        toast.error(msg);
        if (/year|registration|make|model|mobile|price/i.test(msg)) {
          goToStep(1);
        }
        setError(msg);
      } else {
        // Clear saved draft immediately once DB save succeeds so closing/refreshing on Step 3 never restores a saved car
        try { localStorage.removeItem('addVehicleDraft'); } catch { }
        setDraftRestored(false);
        setDraftSavedAt(null);
        toast.success('Vehicle added successfully!');
        const createdVehicle = result?.vehicle;
        const shouldAutoPdf =
          createdVehicle?.id &&
          createdVehicle.purchasePartyType === 'CUSTOMER' &&
          !isLegacy;
        const docsSnapshot = [...receivedDocs];

        if (shouldAutoPdf) {
          const label = `${createdVehicle.make} ${createdVehicle.model} (${createdVehicle.registration || 'UNREG'})`;
          setSavedVehicleInfo({
            id: createdVehicle.id,
            sellerName: createdVehicle.sellerName || sellerName,
            purchasePrice: createdVehicle.purchasePrice,
            docsCount: uploadedDocs.length,
            checklistCount: docsSnapshot.length,
            docsSnapshot,
          });
          setPreviewVehicleLabel(label);
          goToStep(3);

          const agrRes = await generateVehicleAgreement({
            vehicleId: createdVehicle.id,
            agreementType: 'PURCHASE',
            checklistDocs: docsSnapshot,
            ...buildPurchaseAgreementExtras(),
          });
          if (agrRes?.success && agrRes.agreement) {
            setPreviewAgreement(agrRes.agreement);
            setAgreementModalOpen(true);
          } else {
            toast.error(agrRes?.error || 'Vehicle saved, but PDF generation failed. You can retry on Step 3.');
          }
        } else {
          setIsOpen(false);
          resetAllState();
        }
      }
    } catch (err) {
      setError(err.message || 'An unexpected error occurred');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const cashAccId = accounts?.find((a) => a.type === 'CASH')?.id || '';

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 w-full px-2 py-2.5 md:px-4 bg-slate-900 text-white font-bold rounded-lg hover:bg-slate-800 transition-all shadow-md whitespace-nowrap text-xs md:text-sm"
      >
        <PlusCircle size={18} className="mb-0.5 md:mb-0 md:w-[18px] md:h-[18px]" />
        <span>Add</span>
      </button>

      {mounted && isOpen && createPortal(
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:justify-center md:items-center bg-slate-900/60 backdrop-blur-md p-0 md:p-4 transition-all">
          <div className="absolute inset-0" onClick={handleDiscardClose}></div>
          <div role="dialog" aria-modal="true" aria-label="Add Vehicle" className="bg-white rounded-t-[1.75rem] md:rounded-[2rem] shadow-[0_20px_60px_-15px_rgba(0,0,0,0.3)] w-full max-w-full h-[90dvh] md:h-[85dvh] md:max-w-3xl overflow-hidden overflow-x-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full md:slide-in-from-bottom-8 duration-500 ease-out border border-slate-100">
            {/* Mobile Drag Indicator */}
            <div className="md:hidden flex justify-center pt-3 pb-1 bg-white shrink-0">
              <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
            </div>

            <div className="px-6 py-4 md:py-5 border-b border-slate-100 bg-white flex items-center justify-between sticky top-0 z-20 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center border border-indigo-100">
                  <PlusCircle size={20} className="text-indigo-600" />
                </div>
                <h2 className="text-xl font-black text-slate-900 m-0 tracking-tight">Add Vehicle</h2>
              </div>
              <button
                type="button"
                aria-label="Close Add Vehicle modal"
                onClick={handleDiscardClose}
                className="text-slate-400 hover:text-slate-700 bg-slate-50 hover:bg-slate-100 border-none cursor-pointer p-2 rounded-full transition-colors"
              >
                <X size={20} strokeWidth={2.5} />
              </button>
            </div>

            <DealProgressStepper
              partyType={isLegacy ? 'DEALER' : purchasePartyType}
              hasDealInfo={Boolean(purchasePrice && selectedMake && selectedModel && registrationInput)}
              hasDocs={receivedDocs.length > 0 || uploadedDocs.length > 0}
              activeStep={currentStep}
              onStepClick={(step) => {
                if (step === 1 && currentStep !== 3) goToStep(1);
                if (step === 2 && currentStep === 1) handleNextToDocs();
              }}
            />

            <form ref={formBodyRef} onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 min-w-0 w-full max-w-full p-3.5 sm:p-6 flex flex-col gap-4 sm:gap-6 box-border" style={{ scrollbarWidth: 'thin', overscrollBehaviorX: 'contain' }}>
              {error && (
                <div className="bg-red-50 text-red-600 border border-red-200 p-3 rounded-lg text-sm font-bold flex items-center gap-2">
                  <AlertCircle size={16} />
                  {error}
                </div>
              )}

              {currentStep === 1 && (
                <>
                  {/* Restored Draft Banner (2-click safe clear) */}
                  {draftRestored && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                      <span>
                        Draft restored
                        {draftSavedAt
                          ? ` (${new Date(draftSavedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})`
                          : ''}
                        — please verify details before saving. (Uploaded photos are not saved in draft — attach again if needed.)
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
                              try { localStorage.removeItem('addVehicleDraft'); } catch { }
                              setDraftRestored(false);
                              setDraftSavedAt(null);
                              setConfirmClearDraft(false);
                              resetAllState();
                              toast.success('Draft cleared.');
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

                  {/* RC-First On-Device Photo OCR Scanner (auto-straightens & saves to R2) */}
                  <RcPhotoScanner
                    onParsed={handleRcPhotoParsed}
                    onDocUploaded={handleRcDocUploaded}
                    onDocRemoved={handleRcDocRemoved}
                    uploadedDocs={uploadedDocs}
                    disabled={isSubmitting}
                    rcLocked={rcLocked}
                    hardAdd={hardAdd}
                    rcUploaded={rcUploaded}
                    onEnableHardAdd={() => setHardAdd(true)}
                    onDisableHardAdd={() => setHardAdd(false)}
                  />

                  <div className="shrink-0 flex items-center gap-3 bg-amber-50/50 p-4 rounded-xl border border-amber-200/60 shadow-[0_2px_10px_-4px_rgba(245,158,11,0.1)]">
                    <input
                      type="checkbox"
                      id="isLegacy"
                      checked={isLegacy}
                      onChange={(e) => setIsLegacy(e.target.checked)}
                      className="w-5 h-5 text-amber-600 rounded border-amber-300 focus:ring-amber-500 focus:ring-offset-0 transition-all"
                    />
                    <label htmlFor="isLegacy" className="m-0 font-bold text-amber-800 cursor-pointer text-xs uppercase tracking-wider">
                      Legacy Stock (Already here)
                    </label>
                  </div>

                  <fieldset
                    disabled={rcLocked}
                    aria-label={rcLocked ? 'Locked until RC Front and Back are uploaded or Hard Add is enabled' : undefined}
                    className={`shrink-0 border-0 p-0 m-0 min-w-0 w-full max-w-full overflow-x-clip flex flex-col gap-4 transition-opacity duration-200 ${
                      rcLocked ? 'opacity-50 pointer-events-none select-none' : 'opacity-100'
                    }`}
                  >
                  <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200 flex flex-col gap-4">
                    <PartyTypeToggle
                      value={purchasePartyType}
                      onChange={setPurchasePartyType}
                      name="purchasePartyType"
                      label="Purchase From"
                      customerHint="Aadhaar e-Sign + KYC"
                      dealerHint="Fast Entry (No OTP)"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">
                          {purchasePartyType === 'DEALER' ? 'Dealer / Broker Name' : 'Seller Name'}
                        </label>
                        <input
                          type="text"
                          value={sellerName}
                          onChange={(e) => setSellerName(e.target.value)}
                          placeholder={purchasePartyType === 'DEALER' ? 'e.g. Patel Motors' : 'e.g. Sureshbhai'}
                          className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-slate-900 text-sm outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 font-semibold transition-all"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">
                          {purchasePartyType === 'DEALER' ? 'Dealer Mobile' : 'Seller Mobile'}{' '}
                          {purchasePartyType === 'CUSTOMER' && !isLegacy && (
                            <span className="text-indigo-600 text-[10px] lowercase font-medium">(for e-Sign / SMS)</span>
                          )}
                        </label>
                        <input
                          type="tel"
                          value={sellerMobile}
                          onChange={(e) => setSellerMobile(e.target.value)}
                          maxLength={10}
                          placeholder="10-digit mobile number"
                          className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-slate-900 text-sm outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 font-semibold transition-all"
                        />
                      </div>
                    </div>

                    {needsEsignStep && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">
                            Seller Full Address (Village / City) <span className="text-red-500">*</span>
                          </label>
                          <AddressScanButton
                            compact
                            existingDocs={(uploadedDocs || []).filter((d) =>
                              /aadhaa?r|rc\s*(back|front|book)/i.test(String(d?.docType || '')) &&
                              !String(d?.mimeType || '').includes('pdf')
                            )}
                            onAddressCaptured={(addr) => {
                              setSellerAddress(addr);
                              setSellerCity(addr);
                            }}
                          />
                        </div>
                        <input
                          type="text"
                          required
                          value={sellerAddress}
                          onChange={(e) => {
                            setSellerAddress(e.target.value);
                            setSellerCity(e.target.value);
                          }}
                          maxLength={140}
                          placeholder="Type full address or tap Scan Address (Aadhaar Back / RC)"
                          className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-slate-900 text-sm outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 font-semibold transition-all"
                        />
                      </div>
                    )}

                    {/* Collapsible Gujarati Purchase Bill-Book Details (AUTO-HIDDEN in DEALER mode for speed) */}
                    {needsEsignStep && (
                      <div className="shrink-0 mt-1 rounded-2xl border border-rose-200/70 bg-white overflow-hidden shadow-sm">
                        <button
                          type="button"
                          onClick={() => setShowPurchaseBillFields((v) => !v)}
                          className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-rose-50/70 hover:bg-rose-50 transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-rose-900/10 text-rose-900 flex items-center justify-center shrink-0">
                              <ScrollText size={16} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-black text-rose-950 tracking-tight truncate">
                                Purchase Bill-Book &amp; Docs Note (વાહન ખરીદ ખત)
                              </div>
                              <div className="text-[11px] font-medium text-rose-800/80 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                {purchaseWeekdayInfo.combined && <span>Day: {purchaseWeekdayInfo.combined}</span>}
                                <span>· {chassisAsPerRc && engineAsPerRc ? 'RC: As per RC Book' : 'Custom RC Specs'}</span>
                                {deductionNum > 0 && <span className="num">· Deduct: ₹{deductionNum.toLocaleString('en-IN')}</span>}
                                {useEnglishFallback && <span className="font-bold text-indigo-700">· EN Fallback</span>}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-bold text-rose-900">
                            <span className="hidden sm:inline">{showPurchaseBillFields ? 'Hide' : 'Edit'}</span>
                            {showPurchaseBillFields ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </div>
                        </button>

                        {showPurchaseBillFields && (
                          <div className="p-4 flex flex-col gap-3.5 border-t border-rose-100">
                            <p className="text-[11px] text-slate-600 bg-amber-50/80 border border-amber-200/70 rounded-xl px-3 py-2 font-medium leading-relaxed m-0">
                              Tip: Enter dynamic names &amp; addresses in <strong>English / Roman letters</strong> for crisp PDF print. All static Gujarati headings, checklist labels &amp; 6 rules print automatically.
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="text-[11px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                                  Handover Time (સમય)
                                </label>
                                <input
                                  type="text"
                                  value={handoverTime}
                                  onChange={(e) => setHandoverTime(e.target.value)}
                                  maxLength={20}
                                  placeholder="e.g. 11:30 AM"
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px]"
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[11px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                                    Aadhaar Last 4
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={4}
                                    value={aadhaarLast4}
                                    onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                    placeholder="1234"
                                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px] tracking-widest"
                                  />
                                </div>
                                <div>
                                  <label className="text-[11px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                                    PAN Last 4
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={4}
                                    value={panLast4}
                                    onChange={(e) => setPanLast4(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                                    placeholder="123F"
                                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px] tracking-widest"
                                  />
                                </div>
                              </div>
                            </div>
                            {(aadhaarLast4 || panLast4) && (
                              <div className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                                Masked preview: {aadhaarLast4 ? `Aadhaar XXXX-XXXX-${aadhaarLast4}` : ''}
                                {aadhaarLast4 && panLast4 ? ' · ' : ''}
                                {panLast4 ? `PAN XXXXXX${panLast4}` : ''} (Only last 4 stored — full IDs never saved)
                              </div>
                            )}

                            <div>
                              <label className="text-[11px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                                Auto Day of Week (વાર)
                              </label>
                              <div className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-900 min-h-[40px] flex items-center gap-2">
                                <CalendarClock size={14} className="text-emerald-700 shrink-0" />
                                <span>{purchaseWeekdayInfo.combined || 'Select Purchase Date'}</span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="text-[11px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                                  Color (કલર)
                                </label>
                                <input
                                  type="text"
                                  value={vehicleColor}
                                  onChange={(e) => setVehicleColor(e.target.value)}
                                  maxLength={24}
                                  placeholder="e.g. White / Grey"
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px]"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between mb-1">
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
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px] disabled:text-slate-500 disabled:bg-slate-100"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between mb-1">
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
                                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 focus:bg-white min-h-[40px] disabled:text-slate-500 disabled:bg-slate-100"
                                />
                              </div>
                            </div>

                            {/* 5-Row Purchase Financial Preview (display-only Deduction/Loan Closure) */}
                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[11px] font-black uppercase tracking-wider text-rose-900">
                                  5-Row Purchase Bill-Book Preview
                                </span>
                                <span className="text-[10px] font-semibold text-slate-500">
                                  Deduction / Loan is PDF display-only (zero ledger impact)
                                </span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                                <div className="bg-white rounded-lg border border-slate-200 p-2">
                                  <div className="text-[10px] font-bold text-slate-500">Price (ખરીદ)</div>
                                  <div className="font-black text-slate-900 num mt-0.5">₹{totalCost.toLocaleString('en-IN')}</div>
                                </div>
                                <div className="bg-white rounded-lg border border-rose-200 p-2">
                                  <label className="text-[10px] font-bold text-rose-700 block">Deduct / Loan</label>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={deductionAmount}
                                    onChange={(e) => setDeductionAmount(formatIndianNumber(e.target.value))}
                                    placeholder="0"
                                    className="w-full text-xs font-black text-rose-900 outline-none bg-transparent num mt-0.5"
                                  />
                                </div>
                                <div className="bg-rose-50/80 rounded-lg border border-rose-200 p-2">
                                  <div className="text-[10px] font-bold text-rose-800">Net (કુલ)</div>
                                  <div className="font-black text-rose-950 num mt-0.5">₹{billNetPayable.toLocaleString('en-IN')}</div>
                                </div>
                                <div className="bg-emerald-50/80 rounded-lg border border-emerald-200 p-2">
                                  <div className="text-[10px] font-bold text-emerald-700">Paid / Token</div>
                                  <div className="font-black text-emerald-900 num mt-0.5">₹{billPaidTotal.toLocaleString('en-IN')}</div>
                                </div>
                                <div className="bg-amber-50/80 rounded-lg border border-amber-200 p-2 col-span-2 sm:col-span-1">
                                  <div className="text-[10px] font-bold text-amber-800">Balance (બાકી)</div>
                                  <div className="font-black text-amber-950 num mt-0.5">₹{billBalanceRemaining.toLocaleString('en-IN')}</div>
                                </div>
                              </div>
                            </div>

                            {/* Pending Docs / NOC Window & Custom Note */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                  Pending Docs / NOC Days
                                </label>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={pendingDocsDueDays}
                                  onChange={(e) => setPendingDocsDueDays(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                                  placeholder="e.g. 15"
                                  className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 min-h-[38px] num"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                  Checklist / Pending Docs Note (Optional)
                                </label>
                                <input
                                  type="text"
                                  value={docsNote}
                                  onChange={(e) => setDocsNote(e.target.value)}
                                  maxLength={120}
                                  placeholder="e.g. Bank NOC & Form 35 pending; hold balance till verified"
                                  className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-rose-400 min-h-[38px]"
                                />
                              </div>
                            </div>
                            {pendingDocsDueInfo && (
                              <div className="text-[11px] font-bold text-rose-900 bg-rose-50 border border-rose-200/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
                                <span>NOC / Docs due in {pendingDocsDueInfo.days} day(s): {pendingDocsDueInfo.formatted}</span>
                                <span>{pendingDocsDueInfo.weekday.combined}</span>
                              </div>
                            )}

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

                  {/* Optional Smart RC Text Auto-Fill (Zero-Dependency, Review Before Apply) */}
                  <div className="shrink-0 rounded-xl border border-indigo-200/80 bg-indigo-50/50 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowRcPaste((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-indigo-50 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                        <Sparkles size={13} className="text-indigo-600 shrink-0" />
                        Smart RC Auto-Fill (Paste text from Lens / Live Text / Vahan)
                      </span>
                      {showRcPaste ? <ChevronUp size={15} className="text-indigo-700" /> : <ChevronDown size={15} className="text-indigo-700" />}
                    </button>
                    {showRcPaste && (
                      <div className="p-3.5 border-t border-indigo-200/70 bg-white flex flex-col gap-2.5">
                        <textarea
                          rows={3}
                          value={rcRawText}
                          onChange={(e) => setRcRawText(e.target.value)}
                          placeholder="Paste copied RC smart-card text here (e.g. Regn No, Owner Name, Maker, Model, Chassis No, Engine No)..."
                          className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 outline-none focus:border-indigo-400 focus:bg-white resize-none"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={handleParseRcText}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Parse RC Text
                          </button>
                          {rcParsedPreview && (
                            <button
                              type="button"
                              onClick={handleApplyRcParsed}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                            >
                              Apply Detected Fields
                            </button>
                          )}
                        </div>
                        {rcParsedPreview && (
                          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-[11px] text-emerald-950 grid grid-cols-1 sm:grid-cols-2 gap-1">
                            {rcParsedPreview.registration && <div><strong>Reg:</strong> {rcParsedPreview.registration}</div>}
                            {rcParsedPreview.sellerName && <div><strong>Owner:</strong> {rcParsedPreview.sellerName}</div>}
                            {rcParsedPreview.make && <div><strong>Make:</strong> {rcParsedPreview.make}</div>}
                            {rcParsedPreview.modelText && <div><strong>Model:</strong> {rcParsedPreview.modelText}</div>}
                            {rcParsedPreview.modelYear && <div><strong>Year:</strong> {rcParsedPreview.modelYear}</div>}
                            {rcParsedPreview.colour && <div><strong>Colour:</strong> {rcParsedPreview.colour}</div>}
                            {rcParsedPreview.chassisNo && <div className="truncate"><strong>Chassis:</strong> {rcParsedPreview.chassisNo}</div>}
                            {rcParsedPreview.engineNo && <div className="truncate"><strong>Engine:</strong> {rcParsedPreview.engineNo}</div>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Make (Brand)</label>
                      <select
                        value={selectedMake}
                        onChange={(e) => {
                          setSelectedMake(e.target.value);
                          setSelectedModel('');
                        }}
                        className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-slate-900 text-[15px] outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 focus:bg-white font-bold transition-all appearance-none cursor-pointer"
                      >
                        <option value="">Select Brand</option>
                        {Array.from(new Set(vehicleModels?.map((m) => m.make))).map((make) => (
                          <option key={make} value={make}>{make}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Model</label>
                      <select
                        value={selectedModel}
                        onChange={(e) => setSelectedModel(e.target.value)}
                        className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-slate-900 text-[15px] outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 focus:bg-white font-bold transition-all appearance-none cursor-pointer"
                      >
                        <option value="">Select Model</option>
                        {vehicleModels?.filter((m) => m.make === selectedMake).map((m) => (
                          <option key={m.id} value={m.model}>{m.model}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Reg. Number</label>
                      <input
                        type="text"
                        value={registrationInput}
                        placeholder="e.g. GJ05DE1234"
                        onChange={(e) => setRegistrationInput(e.target.value.toUpperCase())}
                        className={`w-full p-4 rounded-xl border bg-slate-100 shadow-inner text-slate-900 text-[15px] outline-none focus:ring-4 focus:bg-white font-black uppercase tracking-wider transition-all ${duplicateInStock
                            ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500 bg-rose-50/40'
                            : 'border-transparent focus:ring-indigo-500/15 focus:border-indigo-500'
                          }`}
                      />
                      {duplicateInStock && (
                        <p className="m-0 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                          <AlertCircle size={13} className="shrink-0" />
                          <span>
                            {duplicateInStock.registration || registrationInput} is already IN STOCK ({duplicateInStock.make} {duplicateInStock.model}{duplicateInStock.year ? ` ${duplicateInStock.year}` : ''}). Do not add again.
                          </span>
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">
                        Model Year <span className="text-slate-400 text-[10px] lowercase font-medium">(optional, 1980–2040)</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={yearInput}
                        onChange={(e) => setYearInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="e.g. 2022"
                        className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-slate-900 text-[15px] outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 focus:bg-white font-bold transition-all"
                      />
                    </div>
                  </div>

                  {repeatMatches.length > 0 && (
                    <div className="bg-indigo-50/95 border border-indigo-200 rounded-xl p-3.5 flex flex-col gap-2.5 animate-in fade-in duration-200">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-black text-indigo-950">
                            <History size={14} className="text-indigo-600 shrink-0" />
                            <span>Welcome Back — Previously Handled at Hariram Motors ({repeatMatches.length})</span>
                          </div>
                          <div className="text-[11px] text-indigo-800 mt-1">
                            <strong>{repeatMatches[0].make} {repeatMatches[0].model}{repeatMatches[0].year ? ` (${repeatMatches[0].year})` : ''}</strong>
                            {repeatMatches[0].customerName ? ` · Last Buyer: ${repeatMatches[0].customerName}` : ''}
                            {repeatMatches[0].salePrice ? ` · Prior Sale: ₹${Number(repeatMatches[0].salePrice).toLocaleString('en-IN')}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setRepeatHistoryExpanded((prev) => !prev)}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-indigo-100/70 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            {repeatHistoryExpanded ? 'Hide History' : 'View History'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAutoFillFromHistory(repeatMatches[0])}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                          >
                            <Sparkles size={13} />
                            <span>1-Tap Auto-Fill</span>
                          </button>
                        </div>
                      </div>
                      {repeatHistoryExpanded && (
                        <div className="border-t border-indigo-200/80 pt-2 space-y-1.5 text-[11px] text-indigo-900">
                          {repeatMatches.map((m) => (
                            <div key={m.id} className="bg-white/80 border border-indigo-200/70 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                              <span>
                                <strong>{m.make} {m.model}{m.year ? ` (${m.year})` : ''}</strong>
                                {' · '}Buy: {m.purchaseDate ? new Date(m.purchaseDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                                {' · '}Sold: {m.saleDate ? new Date(m.saleDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                              </span>
                              <span className="font-bold text-indigo-700">
                                {m.salePrice ? `₹${Number(m.salePrice).toLocaleString('en-IN')}` : '-'}
                                {m.customerName ? ` (${m.customerName})` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] uppercase tracking-wider font-bold text-indigo-700">Car Price (₹)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="e.g. 1,50,000"
                        value={purchasePrice}
                        onChange={handlePriceChange}
                        className="w-full p-4 rounded-xl border border-indigo-100 bg-white text-indigo-950 text-[16px] outline-none focus:ring-4 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-[0_2px_10px_-4px_rgba(79,70,229,0.15)] font-black transition-all placeholder:text-indigo-200"
                      />
                    </div>
                    {!isLegacy ? (
                      <div className="flex flex-col gap-2">
                        <label className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Purchase Date</label>
                        <input
                          type="date"
                          value={purchaseDate}
                          onChange={(e) => setPurchaseDate(e.target.value)}
                          className="w-full p-4 rounded-xl border border-transparent bg-slate-100 shadow-inner text-slate-700 text-[15px] outline-none focus:ring-4 focus:ring-indigo-500/15 focus:border-indigo-500 focus:bg-white font-bold transition-all"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        <label className="text-[11px] uppercase tracking-wider font-bold text-emerald-600">Amount Paid (₹)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={legacyPaidAmount}
                          onChange={(e) => setLegacyPaidAmount(formatIndianNumber(e.target.value))}
                          placeholder="Leave blank if fully paid"
                          className="w-full p-4 rounded-xl border border-transparent bg-emerald-50 shadow-inner text-emerald-900 text-[15px] outline-none focus:ring-4 focus:ring-emerald-500/15 focus:border-emerald-500 focus:bg-white font-bold transition-all placeholder:text-emerald-300"
                        />
                      </div>
                    )}
                  </div>

                  {!isLegacy && (
                    <div className="bg-slate-50/50 p-3.5 sm:p-5 rounded-2xl border border-slate-100 flex flex-col gap-3">
                      <p className="m-0 mb-1 text-xs uppercase tracking-wider font-bold text-slate-700">Auto-Deduct from Rojmel</p>

                      {firmPayments.map((p, idx) => (
                        <div key={p.id} className="flex gap-2 mb-2 items-start">
                          <div className="flex flex-col sm:flex-row gap-2 flex-1">
                            <select
                              value={p.mode}
                              onChange={(e) => updateFirmPayment(p.id, 'mode', e.target.value)}
                              className="flex-1 text-xs font-bold p-3 rounded-xl border-0 bg-slate-100 shadow-inner text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                            >
                              <option value="">No Entry</option>
                              <option value="CASH">Cash</option>
                              <option value="BANK">Bank</option>
                              <option value="AGENT">Agent/Financier</option>
                            </select>
                            {p.mode === 'CASH' ? (
                              <div className="flex-1 text-xs font-bold p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center">
                                💵 Cash (Auto)
                              </div>
                            ) : (
                              <select
                                value={p.accountId}
                                onChange={(e) => updateFirmPayment(p.id, 'accountId', e.target.value)}
                                className="flex-[1.5] text-xs font-bold p-3 rounded-xl border-0 bg-slate-100 shadow-inner text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                              >
                                <option value="">Account...</option>
                                {accounts?.filter((acc) => p.mode === '' || (p.mode === 'AGENT' ? acc.type === 'DSA_AGENT' || acc.type === 'FINANCIER' : acc.type === p.mode)).map((acc) => (
                                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                                ))}
                              </select>
                            )}
                            {p.mode === 'AGENT' && (
                              <select
                                value={p.agentPaymentMode || ''}
                                onChange={(e) => updateFirmPayment(p.id, 'agentPaymentMode', e.target.value)}
                                className="flex-1 text-xs font-bold p-3 rounded-xl border-0 bg-slate-100 shadow-inner text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                              >
                                <option value="">Cash/Bank</option>
                                <option value="CASH">Cash</option>
                                <option value="BANK">Bank</option>
                              </select>
                            )}
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="Amount (₹)"
                              value={p.amount}
                              onChange={(e) => updateFirmPayment(p.id, 'amount', e.target.value)}
                              className="flex-1 text-[13px] font-black p-3 rounded-xl border-0 bg-slate-100 shadow-inner text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 placeholder:font-semibold transition-all"
                            />
                          </div>
                          {idx > 0 && (
                            <button
                              type="button"
                              aria-label="Remove payment source"
                              onClick={() => removeFirmPayment(p.id)}
                              className="shrink-0 w-11 h-11 flex items-center justify-center rounded-xl bg-red-50 text-red-500 hover:bg-red-100 hover:text-red-600 transition-colors"
                            >
                              <X size={16} strokeWidth={2.5} />
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={addFirmPayment}
                        className="text-xs font-bold text-indigo-600 bg-indigo-50/80 hover:bg-indigo-100/80 p-2.5 rounded-xl transition-colors border border-indigo-100 w-full flex items-center justify-center gap-1.5"
                      >
                        <PlusCircle size={14} /> Add Payment Source
                      </button>

                      <div className="mt-2 border-t border-slate-200/60 pt-4">
                        <div className="flex justify-between items-end">
                          <p className="m-0 text-[11px] uppercase tracking-wider font-bold text-amber-600">Pending Balance (Not Paid)</p>
                          {overpaidAmount > 0 ? (
                            <strong className="text-red-600 text-sm font-black tracking-tight bg-red-50 px-2 py-0.5 rounded border border-red-200">
                              Exceeds by ₹{overpaidAmount.toLocaleString('en-IN')}
                            </strong>
                          ) : pendingBalance > 0 ? (
                            <strong className="text-amber-600 text-sm font-black tracking-tight">₹{pendingBalance.toLocaleString('en-IN')}</strong>
                          ) : (
                            <span className="text-slate-400 text-sm font-bold">₹0</span>
                          )}
                        </div>
                        {totalCost > 0 && pendingBalance > 0 && overpaidAmount === 0 && (
                          <p className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 m-0 mt-2">
                            Payment total ₹{(totalFirmPaid + totalPartnerInv).toLocaleString('en-IN')} vs Car Price ₹{totalCost.toLocaleString('en-IN')} — pending ₹{pendingBalance.toLocaleString('en-IN')} will remain unpaid.
                          </p>
                        )}
                        {overpaidAmount > 0 && (
                          <p className="text-xs font-bold text-red-500 m-0 text-right mt-2 flex justify-end items-center gap-1">
                            <AlertCircle size={12} /> Payment exceeds Total Price!
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="bg-purple-50/60 p-3.5 sm:p-5 rounded-2xl border border-purple-200/70 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="m-0 text-xs uppercase tracking-wider font-black text-purple-700">Partnership (Optional)</p>
                      {partnerAccountId && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">Active</span>
                      )}
                    </div>
                    <div className="flex flex-col gap-3">
                      <div className="min-w-0">
                        <label className="text-[10px] uppercase tracking-wider font-bold text-purple-700/80 mb-1 block">Partner / Dealer Account</label>
                        <select
                          value={partnerAccountId}
                          onChange={(e) => setPartnerAccountId(e.target.value)}
                          className="w-full min-w-0 text-[13px] font-bold px-3 py-3 rounded-xl border border-purple-100 bg-white shadow-2xs text-purple-950 outline-none focus:ring-4 focus:ring-purple-500/20 focus:border-purple-500 transition-all"
                        >
                          <option value="">Select Partner / Dealer</option>
                          {accounts?.filter((a) => a.type === 'PARTNER' && Number(a.profitShare || 0) === 0 && !['bhaudip', 'bhavdip', 'afeel'].includes(a.name.toLowerCase())).map((acc) => (
                            <option key={acc.id} value={acc.id}>{acc.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="min-w-0">
                          <label className="text-[10px] uppercase tracking-wider font-bold text-purple-700/80 mb-1 block">Investment (₹)</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="e.g. 2,00,000"
                            value={partnerInvestment}
                            onChange={handleInvestmentChange}
                            className="w-full min-w-0 num text-[14px] font-black px-3 py-3 rounded-xl border border-purple-100 bg-white shadow-2xs text-purple-950 outline-none focus:ring-4 focus:ring-purple-500/20 focus:border-purple-500 placeholder:text-purple-300 transition-all"
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="text-[10px] uppercase tracking-wider font-bold text-purple-700/80 mb-1 block">Profit Share (%)</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="e.g. 50"
                            value={profitSharePercentage}
                            onChange={handlePercentageChange}
                            className="w-full min-w-0 num text-[14px] font-black px-3 py-3 rounded-xl border border-purple-100 bg-white shadow-2xs text-purple-950 outline-none focus:ring-4 focus:ring-purple-500/20 focus:border-purple-500 placeholder:text-purple-300 transition-all"
                          />
                        </div>
                      </div>
                      {!isLegacy && (
                        <div className="flex flex-col gap-2.5 mt-0.5 pt-3 border-t border-purple-200/70">
                          <p className="m-0 text-[10px] uppercase tracking-wider font-bold text-purple-700">Payment Received from Partner</p>

                          {/* Payment 1 — Flutter stacked mobile layout */}
                          <div className="rounded-xl bg-white/90 border border-purple-100 p-2.5 flex flex-col gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600">Payment 1</span>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div className="grid grid-cols-2 sm:contents gap-2">
                                <select
                                  value={partnerPayment1Mode}
                                  onChange={(e) => {
                                    const m = e.target.value;
                                    setPartnerPayment1Mode(m);
                                    setPartnerPayment1AccountId(m === 'CASH' ? cashAccId : '');
                                  }}
                                  className="w-full min-w-0 text-[13px] font-bold px-3 py-2.5 rounded-xl border border-purple-100 bg-slate-50/70 sm:bg-white text-purple-950 outline-none focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 transition-all"
                                >
                                  <option value="">No Entry</option>
                                  <option value="CASH">Cash</option>
                                  <option value="BANK">Bank</option>
                                </select>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="Amt 1 (₹)"
                                  value={partnerPaid1Amount}
                                  onChange={(e) => setPartnerPaid1Amount(formatIndianNumber(e.target.value))}
                                  className="w-full min-w-0 num text-[14px] font-black px-3 py-2.5 rounded-xl border border-purple-100 bg-slate-50/70 sm:bg-white text-purple-950 outline-none focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 placeholder:text-purple-300 transition-all sm:order-3"
                                />
                              </div>
                              {partnerPayment1Mode === 'CASH' ? (
                                <div className="w-full text-[13px] font-bold px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center sm:order-2">
                                  Cash Drawer (Auto)
                                </div>
                              ) : (
                                <select
                                  value={partnerPayment1AccountId}
                                  onChange={(e) => setPartnerPayment1AccountId(e.target.value)}
                                  className="w-full min-w-0 text-[13px] font-bold px-3 py-2.5 rounded-xl border border-purple-100 bg-slate-50/70 sm:bg-white text-purple-950 outline-none focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 transition-all sm:order-2"
                                >
                                  <option value="">Select Account...</option>
                                  {accounts?.filter((acc) => partnerPayment1Mode === '' || acc.type === partnerPayment1Mode).map((acc) => (
                                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>

                          {/* Payment 2 — Flutter stacked mobile layout */}
                          <div className="rounded-xl bg-white/90 border border-purple-100 p-2.5 flex flex-col gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600">Payment 2 (Optional)</span>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div className="grid grid-cols-2 sm:contents gap-2">
                                <select
                                  value={partnerPayment2Mode}
                                  onChange={(e) => {
                                    const m = e.target.value;
                                    setPartnerPayment2Mode(m);
                                    setPartnerPayment2AccountId(m === 'CASH' ? cashAccId : '');
                                  }}
                                  className="w-full min-w-0 text-[13px] font-bold px-3 py-2.5 rounded-xl border border-purple-100 bg-slate-50/70 sm:bg-white text-purple-950 outline-none focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 transition-all"
                                >
                                  <option value="">No Entry</option>
                                  <option value="CASH">Cash</option>
                                  <option value="BANK">Bank</option>
                                </select>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="Amt 2 (₹)"
                                  value={partnerPaid2Amount}
                                  onChange={(e) => setPartnerPaid2Amount(formatIndianNumber(e.target.value))}
                                  className="w-full min-w-0 num text-[14px] font-black px-3 py-2.5 rounded-xl border border-purple-100 bg-slate-50/70 sm:bg-white text-purple-950 outline-none focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 placeholder:text-purple-300 transition-all sm:order-3"
                                />
                              </div>
                              {partnerPayment2Mode === 'CASH' ? (
                                <div className="w-full text-[13px] font-bold px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center sm:order-2">
                                  Cash Drawer (Auto)
                                </div>
                              ) : (
                                <select
                                  value={partnerPayment2AccountId}
                                  onChange={(e) => setPartnerPayment2AccountId(e.target.value)}
                                  className="w-full min-w-0 text-[13px] font-bold px-3 py-2.5 rounded-xl border border-purple-100 bg-slate-50/70 sm:bg-white text-purple-950 outline-none focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 transition-all sm:order-2"
                                >
                                  <option value="">Select Account...</option>
                                  {accounts?.filter((acc) => partnerPayment2Mode === '' || acc.type === partnerPayment2Mode).map((acc) => (
                                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  </fieldset>
                </>
              )}

              {currentStep === 2 && (
                <>
                  {/* Compact Step 1 Summary */}
                  <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                          Step 1 Summary
                        </span>
                        <span className="text-sm font-black text-slate-900 truncate">
                          {selectedMake} {selectedModel}{yearInput ? ` (${yearInput})` : ''}
                        </span>
                        <span className="text-[11px] font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-indigo-200">
                          {registrationInput.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>From: <strong className="text-slate-900">{sellerName || 'Not entered'}</strong> ({isLegacy ? 'Legacy' : purchasePartyType === 'DEALER' ? 'Dealer' : 'Customer'})</span>
                        <span>Price: <strong className="text-indigo-700">₹{totalCost.toLocaleString('en-IN')}</strong></span>
                        {!isLegacy && pendingBalance > 0 && (
                          <span className="text-amber-700 font-bold">Pending: ₹{pendingBalance.toLocaleString('en-IN')}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="text-xs font-bold text-indigo-700 bg-white hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors shrink-0 self-start sm:self-center"
                    >
                      Edit Deal
                    </button>
                  </div>

                  {/* Document Verification Section */}
                  <div className="bg-slate-50/60 p-3.5 sm:p-5 rounded-2xl border border-slate-200 flex flex-col gap-4 flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="m-0 text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-2">
                        <FolderCheck size={15} className="text-indigo-600" /> Document Verification
                      </h3>
                      <div className="text-[10px] font-bold uppercase tracking-widest bg-white border border-slate-200 text-slate-500 px-2.5 py-0.5 rounded-full shadow-sm">
                        {receivedDocs.length} / {REQUIRED_DOCS.length} Received
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {REQUIRED_DOCS.map((doc) => {
                        const isReceived = receivedDocs.includes(doc);
                        return (
                          <button
                            type="button"
                            key={doc}
                            onClick={() => toggleDocument(doc)}
                            className={`flex items-center justify-between p-3 rounded-xl border transition-all text-left shadow-2xs ${isReceived
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-inner'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                              }`}
                          >
                            <span className="text-[11px] font-bold tracking-tight">{doc}</span>
                            <div
                              className={`w-4 h-4 rounded-full flex items-center justify-center border ${isReceived ? 'bg-emerald-500 border-emerald-600 text-white' : 'border-slate-300 bg-slate-100'
                                }`}
                            >
                              {isReceived && <CheckCircle2 size={10} strokeWidth={4} />}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-3 mt-1 border-t border-slate-200/80">
                      <div className="text-[10px] uppercase font-bold text-slate-500 tracking-wider mb-2">
                        Snap Camera or Upload RC Book, Aadhaar, PAN &amp; Vehicle Docs (Cloud Vault)
                      </div>
                      <DocumentUploader
                        documents={uploadedDocs}
                        onChange={setUploadedDocs}
                        onUploadingChange={(_busy, meta) => setUploadState(meta || { active: 0, total: 0 })}
                        stage="PURCHASE"
                        onDocTypeUploaded={(docType) => {
                          if (REQUIRED_DOCS.includes(docType)) {
                            setReceivedDocs((prev) => (prev.includes(docType) ? prev : [...prev, docType]));
                          }
                        }}
                      />
                    </div>
                  </div>
                </>
              )}

              {currentStep === 3 && (
                <div className="flex flex-col gap-5 py-2">
                  {(() => {
                    const isSignedPurchase = ['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement?.status);
                    return (
                      <div className={`rounded-2xl p-5 flex items-start gap-4 border ${isSignedPurchase ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-300'}`}>
                        <div className={`w-11 h-11 rounded-full text-white flex items-center justify-center shrink-0 shadow-sm ${isSignedPurchase ? 'bg-emerald-600' : 'bg-amber-600'}`}>
                          {isSignedPurchase ? <CheckCircle2 size={22} /> : <Fingerprint size={22} />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className={`text-base font-black ${isSignedPurchase ? 'text-emerald-900' : 'text-amber-950'}`}>
                            {isSignedPurchase
                              ? 'Purchase Saved & e-Sign Verified!'
                              : 'Vehicle Added — Seller e-Sign Pending!'}
                          </h3>
                          <p className={`text-xs font-medium mt-1 ${isSignedPurchase ? 'text-emerald-800/80' : 'text-amber-900'}`}>
                            {previewVehicleLabel} has been saved to inventory
                            {savedVehicleInfo?.sellerName ? ` from ${savedVehicleInfo.sellerName}` : ''}
                            {savedVehicleInfo?.purchasePrice ? ` for ₹${Number(savedVehicleInfo.purchasePrice).toLocaleString('en-IN')}` : ''}.
                            {savedVehicleInfo?.docsCount > 0 ? ` ${savedVehicleInfo.docsCount} document(s) archived.` : ''}
                            {!isSignedPurchase && ' Agreement is NOT signed yet — complete Seller Aadhaar e-Sign below so the signed PDF saves to Drive & auto-sends on WhatsApp.'}
                          </p>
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
                            A4 Purchase Agreement PDF &amp; Aadhaar e-Sign
                          </div>
                          <div className="text-xs text-slate-500 font-medium">
                            Preview the agreement, share the signing link/QR, or upload an offline signed copy.
                          </div>
                        </div>
                      </div>
                      {previewAgreement?.status && (
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${['COMPLETED', 'OFFLINE_SIGNED'].includes(previewAgreement.status)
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

              <div className="sticky -bottom-3.5 sm:-bottom-6 z-20 bg-white pt-3 sm:pt-4 mt-auto border-t border-slate-100 shrink-0 w-[calc(100%+1.75rem)] sm:w-[calc(100%+3rem)] -mx-3.5 sm:-mx-6 -mb-3.5 sm:-mb-6 px-3.5 sm:px-6 py-3 sm:py-4 pb-[max(env(safe-area-inset-bottom,0px),14px)] flex items-center justify-between gap-2.5 sm:gap-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.45)] box-border">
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
                      onClick={() => {
                        if (rcLocked) {
                          toast.error('Upload RC Front + Back first — or tap Hard Add (Manual) to fill without RC.');
                          formBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                          return;
                        }
                        handleNextToDocs();
                      }}
                      className={`px-4 sm:px-6 py-3 rounded-xl font-bold transition-all shadow-sm flex items-center gap-2 text-xs sm:text-sm whitespace-nowrap ${
                        rcLocked
                          ? 'bg-amber-600 hover:bg-amber-700 text-white'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      }`}
                    >
                      {rcLocked ? '🔒 RC / Hard Add' : 'Next: Docs & List'}
                      <ArrowRight size={18} />
                    </button>
                  </>
                )}

                {currentStep === 2 && (
                  <>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => goToStep(1)}
                      className="px-5 py-3 rounded-xl font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors flex items-center gap-2 disabled:opacity-50"
                    >
                      <ArrowLeft size={16} />
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || isUploadingDocs}
                      className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm transition-all focus:ring-4 focus:ring-indigo-500/20 disabled:opacity-70 flex items-center justify-center gap-2"
                    >
                      {isUploadingDocs
                        ? `Uploading (${Math.max(1, uploadState.total - uploadState.active + 1)}/${Math.max(1, uploadState.total)})...`
                        : isSubmitting ? 'Saving...' : needsEsignStep ? (
                          <>
                            Save &amp; Next: PDF &amp; e-Sign
                            <ArrowRight size={18} />
                          </>
                        ) : (
                          <>
                            <PlusCircle size={18} />
                            Add to Stock
                          </>
                        )}
                    </button>
                  </>
                )}

                {currentStep === 3 && (
                  <div className="flex justify-end w-full">
                    <button
                      type="button"
                      onClick={handleFinish}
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

      <AgreementPreviewModal
        isOpen={agreementModalOpen && Boolean(previewAgreement)}
        onClose={() => setAgreementModalOpen(false)}
        agreement={previewAgreement}
        vehicleLabel={previewVehicleLabel}
        onAgreementUpdated={setPreviewAgreement}
      />
    </>
  );
}
