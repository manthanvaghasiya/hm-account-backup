'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  FileText,
  Printer,
  Download,
  MessageSquare,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  CarFront,
  Sparkles,
  Clock,
  RotateCcw,
  HandCoins,
  BadgeCent,
  PlusCircle,
  Send,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { createStaffBillPdf, submitStaffDealForApproval } from '@/actions/billDesk';
import { usePreferences, hapticTap } from '@/lib/usePreferences';
import { parseRcText } from '@/lib/rcParser';
import { PageHeader, Card } from '@/components/ui';

const REQUIRED_DOCS = ['RC Book', 'Aadhar Card', 'PAN Card', 'NOC', 'Second Key', 'TTO', 'Insurance'];

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nowTime() {
  return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export default function BillDeskClient({ inStockCars = [], vehicleModels = [], initialRecentBills = [], initialPendingApprovals = [], currentUser }) {
  const [prefs, updatePrefs] = usePreferences();
  const waLang = prefs.waLang === 'GU' ? 'GU' : 'EN';
  const [agreementType, setAgreementType] = useState('SALE');
  const [partyType, setPartyType] = useState('CUSTOMER');
  const [selectedCarId, setSelectedCarId] = useState('');
  const [dealDate, setDealDate] = useState(() => todayIso());
  const [handoverTime, setHandoverTime] = useState(() => nowTime());
  const [place, setPlace] = useState('Surat, Gujarat');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [registration, setRegistration] = useState('');
  const [color, setColor] = useState('');
  const [chassisNumber, setChassisNumber] = useState('As per RC Book');
  const [engineNumber, setEngineNumber] = useState('As per RC Book');
  const [odometerKm, setOdometerKm] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyMobile, setPartyMobile] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [buyerCity, setBuyerCity] = useState('Surat, Gujarat');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [deductionAmount, setDeductionAmount] = useState('');
  const [balanceDueDays, setBalanceDueDays] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [panLast4, setPanLast4] = useState('');
  const [docsNote, setDocsNote] = useState('');
  const [checklistDocs, setChecklistDocs] = useState(['RC Book', 'Insurance']);
  const [useEnglishFallback, setUseEnglishFallback] = useState(false);

  const [rcPaste, setRcPaste] = useState('');
  const [showRcPaste, setShowRcPaste] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedPdf, setGeneratedPdf] = useState(null); // { billRef, fileName, blobUrl, pendingAmount }
  const [recentBills, setRecentBills] = useState(initialRecentBills);
  const [pendingApprovals, setPendingApprovals] = useState(initialPendingApprovals);
  const [isSubmittingApproval, setIsSubmittingApproval] = useState(false);
  const [submittedRef, setSubmittedRef] = useState(null);

  // Revoke active PDF blob URL on unmount or replacement (prevents low-RAM Android tab crashes)
  useEffect(() => {
    const activeUrl = generatedPdf?.blobUrl;
    return () => {
      if (activeUrl) {
        try { URL.revokeObjectURL(activeUrl); } catch {}
      }
    };
  }, [generatedPdf?.blobUrl]);

  const makes = useMemo(() => Array.from(new Set(vehicleModels.map((m) => m.make))), [vehicleModels]);
  const modelsForMake = useMemo(
    () => vehicleModels.filter((m) => m.make === make).map((m) => m.model),
    [vehicleModels, make]
  );

  const totalNum = parseFloat(String(totalAmount || '0').replace(/,/g, '')) || 0;
  const paidNum = parseFloat(String(paidAmount || '0').replace(/,/g, '')) || 0;
  const deductNum = parseFloat(String(deductionAmount || '0').replace(/,/g, '')) || 0;
  const netNum = Math.max(0, totalNum - deductNum);
  const pendingNum = Math.max(0, netNum - paidNum);

  const handlePickExistingCar = (carId) => {
    setSelectedCarId(carId);
    const car = inStockCars.find((c) => c.id === carId);
    if (!car) return;
    setMake(car.make || '');
    setModel(car.model || '');
    setYear(car.year ? String(car.year) : '');
    setRegistration(car.registration || '');
    toast.success(`Selected ${car.make} ${car.model} (${car.registration || 'UNREG'})`);
  };

  const handleApplyRcPaste = () => {
    const parsed = parseRcText(rcPaste);
    if (!parsed) {
      toast.error('Paste RC details text first.');
      return;
    }
    if (parsed.registration) setRegistration(parsed.registration.toUpperCase());
    if (parsed.modelYear) setYear(String(parsed.modelYear));
    if (parsed.colour) setColor(parsed.colour);
    if (parsed.chassisNo) setChassisNumber(parsed.chassisNo);
    if (parsed.engineNo) setEngineNumber(parsed.engineNo);
    if (parsed.sellerName && agreementType === 'PURCHASE') setPartyName(parsed.sellerName);
    if (parsed.make) {
      const matched = makes.find((m) => m.toLowerCase() === parsed.make.toLowerCase());
      if (matched) setMake(matched);
    }
    setShowRcPaste(false);
    setRcPaste('');
    toast.success('Auto-filled details from RC text — verify before printing.');
  };

  const toggleDoc = (doc) => {
    setChecklistDocs((prev) => (prev.includes(doc) ? prev.filter((d) => d !== doc) : [...prev, doc]));
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (isGenerating) return;
    setIsGenerating(true);
    try {
      const res = await createStaffBillPdf({
        agreementType,
        partyType,
        dealDate,
        place,
        make,
        model,
        year,
        registration,
        color,
        chassisNumber,
        engineNumber,
        odometerKm,
        partyName,
        partyMobile,
        partyAddress,
        buyerCity,
        handoverTime,
        totalAmount: totalNum,
        paidAmount: paidNum,
        deductionAmount: deductNum,
        balanceDueDays,
        docsNote,
        aadhaarLast4,
        panLast4,
        checklistDocs,
        useEnglishFallback,
      });
      if (!res?.success || !res.pdfBase64) {
        toast.error(res?.error || 'Could not generate bill PDF.');
        return;
      }
      if (generatedPdf?.blobUrl) URL.revokeObjectURL(generatedPdf.blobUrl);
      const bin = atob(res.pdfBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);
      setGeneratedPdf({
        billRef: res.billRef,
        fileName: res.fileName,
        blobUrl,
        pendingAmount: res.pendingAmount,
      });
      setSubmittedRef(null);
      const typeLabel =
        agreementType === 'PURCHASE' ? 'BUY' : agreementType === 'BOOKING_TOKEN' ? 'TOKEN' : 'SELL';
      setRecentBills((prev) => [
        {
          id: res.billRef,
          actor: currentUser?.username || 'staff',
          action:
            agreementType === 'PURCHASE'
              ? 'BILL_DESK_PURCHASE_PDF'
              : agreementType === 'BOOKING_TOKEN'
                ? 'BILL_DESK_TOKEN_PDF'
                : 'BILL_DESK_SALE_PDF',
          detail: `${res.billRef} · ${typeLabel} · ${make} ${model} ${registration.toUpperCase()} · ${partyName} · Rs.${totalNum.toLocaleString('en-IN')}`,
          createdAt: res.createdAt,
        },
        ...prev.slice(0, 11),
      ]);
      hapticTap(12);
      toast.success(`${typeLabel} PDF ready (${res.billRef})!`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrint = () => {
    if (!generatedPdf?.blobUrl) return;
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.src = generatedPdf.blobUrl;
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(generatedPdf.blobUrl, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => frame.remove(), 60_000);
    };
    document.body.appendChild(frame);
  };

  const handleSubmitForApproval = async () => {
    if (!generatedPdf || isSubmittingApproval || submittedRef === generatedPdf.billRef) return;
    setIsSubmittingApproval(true);
    try {
      const res = await submitStaffDealForApproval({
        billRef: generatedPdf.billRef,
        agreementType,
        partyType,
        make,
        model,
        registration,
        partyName,
        partyMobile,
        totalAmount: totalNum,
        paidAmount: paidNum,
      });
      if (res?.success) {
        setSubmittedRef(generatedPdf.billRef);
        const typeLabel = agreementType === 'PURCHASE' ? 'BUY' : agreementType === 'BOOKING_TOKEN' ? 'TOKEN' : 'SELL';
        setPendingApprovals((prev) => [
          {
            id: `${generatedPdf.billRef}-pending`,
            actor: currentUser?.username || 'staff',
            entityId: generatedPdf.billRef,
            detail: `PENDING_APPROVAL · ${generatedPdf.billRef} · ${typeLabel} (${partyType}) · ${make} ${model} ${registration.toUpperCase()} · ${partyName} · Total Rs.${totalNum.toLocaleString('en-IN')}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 14),
        ]);
        hapticTap(15);
        toast.success('Submitted to Admin! Ledger & e-Sign will run after Admin approves.');
      } else {
        toast.error(res?.error || 'Could not submit for approval.');
      }
    } finally {
      setIsSubmittingApproval(false);
    }
  };

  const handleShareWa = () => {
    if (!generatedPdf) return;
    hapticTap(8);
    const mob = String(partyMobile || '').replace(/\D/g, '').slice(-10);
    const isPurchase = agreementType === 'PURCHASE';
    const isToken = agreementType === 'BOOKING_TOKEN';
    const msg = waLang === 'GU'
      ? `નમસ્તે ${partyName}, હરિરામ મોટર્સ ${isToken ? 'બુકિંગ ટોકન રસીદ' : isPurchase ? 'ખરીદી બિલ' : 'વેચાણ બિલ'} (${generatedPdf.billRef}) — ${make} ${model} (${registration.toUpperCase()}) • ${isToken ? 'નક્કી કરેલ કિંમત' : 'સોદાની રકમ'}: ₹${totalNum.toLocaleString('en-IN')}${paidNum > 0 ? ` • ${isToken ? 'ટોકન મળેલ' : 'જમા'}: ₹${paidNum.toLocaleString('en-IN')}` : ''}${generatedPdf.pendingAmount > 0 ? ` • બાકી રકમ: ₹${generatedPdf.pendingAmount.toLocaleString('en-IN')}` : ''}. આભાર!`
      : `Namaste ${partyName}, Hariram Motors ${isToken ? 'Booking Token Receipt' : isPurchase ? 'Purchase Bill' : 'Sale Bill'} (${generatedPdf.billRef}) for ${make} ${model} (${registration.toUpperCase()}) — ${isToken ? 'Agreed Price' : 'Deal Amount'}: ₹${totalNum.toLocaleString('en-IN')}${paidNum > 0 ? `, ${isToken ? 'Token Paid' : 'Paid'}: ₹${paidNum.toLocaleString('en-IN')}` : ''}${generatedPdf.pendingAmount > 0 ? `, Balance: ₹${generatedPdf.pendingAmount.toLocaleString('en-IN')}` : ''}.`;
    const url = mob.length === 10
      ? `https://wa.me/91${mob}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleReset = () => {
    if (generatedPdf?.blobUrl) URL.revokeObjectURL(generatedPdf.blobUrl);
    setGeneratedPdf(null);
    setSelectedCarId('');
    setMake('');
    setModel('');
    setYear('');
    setRegistration('');
    setColor('');
    setChassisNumber('As per RC Book');
    setEngineNumber('As per RC Book');
    setOdometerKm('');
    setPartyName('');
    setPartyMobile('');
    setPartyAddress('');
    setTotalAmount('');
    setPaidAmount('');
    setDeductionAmount('');
    setBalanceDueDays('');
    setAadhaarLast4('');
    setPanLast4('');
    setDocsNote('');
  };

  const inputCls =
    'w-full h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] text-sm font-medium outline-none focus:ring-2 focus:ring-[var(--erp-accent-ring)] focus:border-[var(--erp-accent)] focus:bg-[var(--erp-surface)]';
  const labelCls = 'block text-[11px] uppercase tracking-wider font-bold text-[var(--erp-text-muted)] mb-1';

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto flex flex-col gap-5 text-[var(--erp-text-primary)] pb-24 lg:pb-10">
      <PageHeader
        title="Staff Bill Desk"
        subtitle="Create official Gujarati Buy & Sell Bill-Book PDFs when Admin is away. Every bill is audit-logged under your login."
        icon={FileText}
        actions={
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            <ShieldCheck size={14} />
            Safe Mode (No Profit / Bank Access)
          </span>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <form onSubmit={handleGenerate} className="lg:col-span-2 flex flex-col gap-4">
          <Card title="1. Bill Type & Vehicle" subtitle="Pick an in-stock car or enter details manually.">
            <div className="grid grid-cols-3 gap-2 mb-4">
              {[
                { id: 'SALE', label: 'Sell', sub: 'વેચાણ', Icon: HandCoins, active: 'bg-emerald-600 text-white border-emerald-600 shadow-sm' },
                { id: 'BOOKING_TOKEN', label: 'Token', sub: 'ટોકન', Icon: BadgeCent, active: 'bg-sky-600 text-white border-sky-600 shadow-sm' },
                { id: 'PURCHASE', label: 'Add / Buy', sub: 'ખરીદી', Icon: PlusCircle, active: 'bg-[var(--erp-accent)] text-white dark:text-[#0b0f17] border-transparent shadow-sm' },
              ].map((tab) => {
                const TabIcon = tab.Icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => { hapticTap(6); setAgreementType(tab.id); setSubmittedRef(null); }}
                    className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-black border transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${
                      agreementType === tab.id
                        ? tab.active
                        : 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-muted)] border-[var(--erp-border)] hover:bg-[var(--erp-surface)]'
                    }`}
                  >
                    <TabIcon size={15} className="shrink-0" />
                    <span className="truncate">{tab.label}</span>
                    <span className="text-[9.5px] font-bold opacity-80 hidden sm:inline">({tab.sub})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className="flex-1 min-w-[200px]">
                <label className={labelCls}>Quick Pick In-Stock Car (Optional)</label>
                <select value={selectedCarId} onChange={(e) => handlePickExistingCar(e.target.value)} className={inputCls}>
                  <option value="">-- Enter Car Manually --</option>
                  {inStockCars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.make} {c.model} {c.year ? `(${c.year})` : ''} · {c.registration || 'UNREG'}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowRcPaste((v) => !v)}
                className="mt-5 h-10 px-3 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles size={14} />
                Paste RC Text
              </button>
            </div>

            {showRcPaste && (
              <div className="mb-4 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-col gap-2">
                <textarea
                  rows={3}
                  value={rcPaste}
                  onChange={(e) => setRcPaste(e.target.value)}
                  placeholder="Paste Vahan / mParivahan / RC OCR text here to auto-fill..."
                  className="w-full p-2.5 rounded-lg border border-indigo-200 bg-white text-xs text-slate-800 outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyRcPaste}
                  className="self-end px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  Auto-Fill Fields
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Make (Brand) *</label>
                <input
                  list="billdesk-makes"
                  required
                  value={make}
                  onChange={(e) => setMake(e.target.value)}
                  placeholder="e.g. Hyundai"
                  className={inputCls}
                />
                <datalist id="billdesk-makes">
                  {makes.map((m) => <option key={m} value={m} />)}
                </datalist>
              </div>
              <div>
                <label className={labelCls}>Model *</label>
                <input
                  list="billdesk-models"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. Creta SX(O)"
                  className={inputCls}
                />
                <datalist id="billdesk-models">
                  {modelsForMake.map((m) => <option key={m} value={m} />)}
                </datalist>
              </div>
              <div>
                <label className={labelCls}>Registration Number *</label>
                <input
                  required
                  value={registration}
                  onChange={(e) => setRegistration(e.target.value.toUpperCase())}
                  placeholder="e.g. GJ05AB1234"
                  className={`${inputCls} font-mono font-bold uppercase`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Year</label>
                  <input
                    inputMode="numeric"
                    maxLength={4}
                    value={year}
                    onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="2023"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Color</label>
                  <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="White" className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Chassis No.</label>
                <input value={chassisNumber} onChange={(e) => setChassisNumber(e.target.value.toUpperCase())} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Engine No.</label>
                <input value={engineNumber} onChange={(e) => setEngineNumber(e.target.value.toUpperCase())} className={inputCls} />
              </div>
            </div>
          </Card>

          <Card title="2. Customer / Party & Amount" subtitle="Full 12-digit IDs are never accepted — masked last 4 only.">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Party Type</label>
                <select value={partyType} onChange={(e) => setPartyType(e.target.value)} className={inputCls}>
                  <option value="CUSTOMER">Customer</option>
                  <option value="DEALER">Dealer / Broker</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Deal Date *</label>
                <input type="date" required value={dealDate} onChange={(e) => setDealDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>{agreementType === 'PURCHASE' ? 'Seller Name *' : 'Buyer Name *'}</label>
                <input required value={partyName} onChange={(e) => setPartyName(e.target.value)} placeholder="Full name" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Mobile (10 digits)</label>
                <input
                  inputMode="numeric"
                  maxLength={10}
                  value={partyMobile}
                  onChange={(e) => setPartyMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="98XXXXXXXX"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Full Address (English / Roman letters)</label>
                <input value={partyAddress} onChange={(e) => setPartyAddress(e.target.value)} maxLength={140} placeholder="House / Society, Area, Landmark" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>City / Place</label>
                <input value={buyerCity} onChange={(e) => { setBuyerCity(e.target.value); setPlace(e.target.value || 'Surat, Gujarat'); }} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Handover Time</label>
                <input value={handoverTime} onChange={(e) => setHandoverTime(e.target.value)} placeholder="11:30 AM" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Total Deal Price (₹) *</label>
                <input required inputMode="decimal" value={totalAmount} onChange={(e) => setTotalAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="e.g. 950000" className={`${inputCls} font-bold`} />
              </div>
              <div>
                <label className={labelCls}>Paid / Token Amount (₹)</label>
                <input inputMode="decimal" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="e.g. 200000" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Deduction / Loan Closure (₹)</label>
                <input inputMode="decimal" value={deductionAmount} onChange={(e) => setDeductionAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Balance Due (Auto)</label>
                <div className="h-10 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-black flex items-center">
                  ₹{pendingNum.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Aadhaar Last 4</label>
                  <input inputMode="numeric" maxLength={4} value={aadhaarLast4} onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1234" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>PAN Last 4</label>
                  <input maxLength={4} value={panLast4} onChange={(e) => setPanLast4(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))} placeholder="123F" className={`${inputCls} uppercase`} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Due / NOC Days</label>
                  <input inputMode="numeric" maxLength={3} value={balanceDueDays} onChange={(e) => setBalanceDueDays(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="15" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Odometer (km)</label>
                  <input inputMode="numeric" maxLength={8} value={odometerKm} onChange={(e) => setOdometerKm(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="45000" className={inputCls} />
                </div>
              </div>
            </div>

            <div className="mt-4">
              <span className={labelCls}>Documents Checklist</span>
              <div className="flex flex-wrap gap-2">
                {REQUIRED_DOCS.map((doc) => {
                  const active = checklistDocs.includes(doc);
                  return (
                    <button
                      key={doc}
                      type="button"
                      onClick={() => toggleDoc(doc)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-muted)] border-[var(--erp-border)]'
                      }`}
                    >
                      {active ? '✓ ' : ''}{doc}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
              <input value={docsNote} onChange={(e) => setDocsNote(e.target.value)} maxLength={120} placeholder="Optional note printed on bill..." className={inputCls} />
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--erp-text-muted)] shrink-0 cursor-pointer">
                <input type="checkbox" checked={useEnglishFallback} onChange={(e) => setUseEnglishFallback(e.target.checked)} />
                English Fallback PDF
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isGenerating}
                className="flex-1 min-w-[200px] h-11 px-5 rounded-xl bg-[var(--erp-accent)] hover:opacity-95 disabled:opacity-60 text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                {isGenerating ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
                {isGenerating ? 'Generating PDF...' : `Generate ${agreementType === 'PURCHASE' ? 'Buy Bill' : agreementType === 'BOOKING_TOKEN' ? 'Token Receipt' : 'Sell Bill'} PDF`}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="h-11 px-4 rounded-xl border border-[var(--erp-border)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={14} /> Reset
              </button>
            </div>
          </Card>
        </form>

        <div className="flex flex-col gap-4">
          <Card title="Bill Preview & Actions" subtitle="Print directly for wet signature or share on WhatsApp.">
            {generatedPdf ? (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-2.5 text-emerald-800">
                  <CheckCircle2 size={18} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-black">Bill Ready: {generatedPdf.billRef}</div>
                    <div className="text-[11px] font-medium truncate">{generatedPdf.fileName}</div>
                  </div>
                </div>
                <iframe
                  src={generatedPdf.blobUrl}
                  title="Generated Bill PDF"
                  className="w-full h-[360px] rounded-xl border border-[var(--erp-border)] bg-white"
                />
                <button type="button" onClick={handlePrint} className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                  <Printer size={14} /> 1-Click Print Bill
                </button>
                <a href={generatedPdf.blobUrl} download={generatedPdf.fileName} className="w-full h-10 rounded-xl border border-[var(--erp-border)] text-xs font-bold flex items-center justify-center gap-2">
                  <Download size={14} /> Download PDF
                </a>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)]">WhatsApp Language</span>
                  <div className="inline-flex rounded-lg bg-[var(--erp-surface-subtle)] p-0.5 border border-[var(--erp-border)]">
                    <button
                      type="button"
                      onClick={() => { hapticTap(6); updatePrefs({ waLang: 'EN' }); }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${waLang === 'EN' ? 'bg-[var(--erp-surface)] text-[var(--erp-text-primary)] shadow-2xs' : 'text-[var(--erp-text-muted)]'}`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => { hapticTap(6); updatePrefs({ waLang: 'GU' }); }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${waLang === 'GU' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-[var(--erp-text-muted)]'}`}
                    >
                      ગુજરાતી
                    </button>
                  </div>
                </div>
                <button type="button" onClick={handleShareWa} className="w-full h-10 rounded-xl bg-[#25D366] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                  <MessageSquare size={14} /> Share Summary on WhatsApp ({waLang === 'GU' ? 'ગુજરાતી' : 'EN'})
                </button>
                <button
                  type="button"
                  disabled={isSubmittingApproval || submittedRef === generatedPdf.billRef}
                  onClick={handleSubmitForApproval}
                  className={`w-full h-10 rounded-xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    submittedRef === generatedPdf.billRef
                      ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/50'
                      : 'bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white dark:text-[#0b0f17]'
                  }`}
                >
                  {isSubmittingApproval ? (
                    <><Loader2 size={14} className="animate-spin" /> Submitting...</>
                  ) : submittedRef === generatedPdf.billRef ? (
                    <><CheckCircle2 size={14} /> Submitted for Admin Approval</>
                  ) : (
                    <><Send size={14} /> Submit for Admin Approval (e-Sign &amp; Ledger)</>
                  )}
                </button>
                <p className="m-0 text-[10px] text-[var(--erp-text-muted)] leading-relaxed">
                  Admin reviews &amp; approves the ledger entry and sends the Aadhaar e-Sign OTP in 1 tap. Logged permanently under <strong>{currentUser?.username}</strong>.
                </p>
              </div>
            ) : (
              <div className="py-10 text-center flex flex-col items-center gap-2 text-[var(--erp-text-muted)]">
                <CarFront size={32} className="opacity-40" />
                <p className="text-xs font-medium m-0">Fill the form and click Generate to preview &amp; print the official Gujarati A4 Bill-Book PDF.</p>
              </div>
            )}
          </Card>

          <Card title="Recent Bills Generated" subtitle={currentUser?.role === 'ADMIN' ? 'All staff & admin bills' : 'Your generated bills'}>
            {pendingApprovals.length > 0 && (
              <div className="mb-3 pb-3 border-b border-[var(--erp-border)] flex flex-col gap-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Pending Admin Approval ({pendingApprovals.length})
                </div>
                {pendingApprovals.slice(0, 5).map((p) => (
                  <div key={p.id} className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-2.5 py-2 text-[11px] text-amber-900 dark:text-amber-200 leading-snug break-words">
                    <span className="font-bold">{p.actor}:</span> {String(p.detail || '').replace(/^PENDING_APPROVAL\s*·\s*/i, '')}
                  </div>
                ))}
              </div>
            )}
            {recentBills.length === 0 ? (
              <p className="text-xs text-[var(--erp-text-muted)] m-0">No Bill Desk PDFs generated yet.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {recentBills.map((b) => (
                  <div key={b.id} className="p-2.5 rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[11px] flex flex-col gap-0.5">
                    <div className="font-bold text-[var(--erp-text-primary)] leading-snug">{b.detail}</div>
                    <div className="flex items-center justify-between text-[10px] text-[var(--erp-text-muted)]">
                      <span>By: {b.actor}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock size={10} />
                        {b.createdAt ? new Date(b.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
