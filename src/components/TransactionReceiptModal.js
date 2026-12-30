'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, 
  MessageSquare, 
  Share2, 
  Copy, 
  Check, 
  Phone, 
  ArrowDownRight, 
  ArrowUpRight, 
  Receipt,
  Save,
  CheckCircle2,
  ExternalLink,
  CarFront,
  Building2
} from 'lucide-react';
import toast from 'react-hot-toast';
import { updateAccountPhone } from '@/actions/accounts';
import { usePreferences, hapticTap } from '@/lib/usePreferences';
import { sendTransactionReceiptNotification } from '@/actions/agreements';

export default function TransactionReceiptModal({
  isOpen,
  onClose,
  receiptData
}) {
  const [mounted, setMounted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [phone, setPhone] = useState('');
  const [isSavingPhone, setIsSavingPhone] = useState(false);
  const [phoneSaved, setPhoneSaved] = useState(false);
  const [isDispatching, setIsDispatching] = useState(false);
  const [prefs, updatePrefs] = usePreferences();
  const msgLang = prefs.waLang === 'GU' ? 'GU' : 'EN';
  const setMsgLang = (nextLang) => {
    hapticTap(8);
    updatePrefs({ waLang: nextLang === 'GU' ? 'GU' : 'EN' });
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (receiptData) {
      setPhone(receiptData.phone || '');
      setPhoneSaved(false);
      setCopied(false);
    }
  }, [receiptData]);

  if (!isOpen || !receiptData || !mounted) return null;

  const {
    accountId,
    partyName = 'Customer / Agent',
    partyType = '',
    amount = 0,
    date = new Date(),
    type = 'DEBIT', // 'DEBIT' = Paid Out / Gave Advance | 'CREDIT' = Received In / Borrowed
    transactionMode = 'CASH',
    paymentAccountName = '',
    description = '',
    vehicleInfo = '',
    currentBalance = null,
    // Loan Agent Booking Voucher fields:
    isLoanBooking = false,
    salePrice = 0,
    downPayment = 0,
    customerName = '',
    customerMobile = ''
  } = receiptData;

  const isIncoming = type === 'CREDIT' || type === 'INCOMING';
  const numericAmount = Math.abs(Number(amount) || 0);
  const formattedAmount = numericAmount.toLocaleString('en-IN');
  const formattedSalePrice = Number(salePrice || 0).toLocaleString('en-IN');
  const formattedDownPayment = Number(downPayment || 0).toLocaleString('en-IN');

  const d = new Date(date);
  const formattedDate = !isNaN(d.getTime())
    ? d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : new Date().toLocaleDateString('en-GB');

  // Clean phone number for WhatsApp and SMS (handles 10-digit, 0XXXXXXXXXX, +91XXXXXXXXXX without double-91)
  const rawDigits = (phone || '').replace(/[^\d]/g, '');
  const cleanPhone =
    rawDigits.length === 11 && rawDigits.startsWith('0')
      ? rawDigits.slice(1)
      : rawDigits.length === 12 && rawDigits.startsWith('91')
        ? rawDigits.slice(2)
        : rawDigits;
  const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  let messageLines;

  if (msgLang === 'GU') {
    if (isLoanBooking) {
      messageLines = [
        '🚗 *હરિરામ મોટર્સ - કાર લોન ફાઇલ કન્ફર્મેશન* 🚗',
        '━━━━━━━━━━━━━━━━━━━━',
        `👤 *લોન એજન્ટ (DSA)*: ${partyName}`,
        `🚘 *વાહન*: ${vehicleInfo || 'કાર'}`,
        `👤 *ગ્રાહક*: ${customerName || 'N/A'}${customerMobile ? ` (${customerMobile})` : ''}`,
        `📅 *તારીખ*: ${formattedDate}`,
        `💰 *ગાડીની કિંમત*: ₹${formattedSalePrice}`,
        `💵 *ડાઉન પેમેન્ટ મળેલ*: ₹${formattedDownPayment}`,
        `🏦 *બાકી લોન રકમ*: ₹${formattedAmount}`,
        '━━━━━━━━━━━━━━━━━━━━',
        `વાહનના વેચાણની નોંધ થઈ ગઈ છે અને ₹${formattedAmount} ની બાકી લોન રકમ તમારા ખાતામાં નોંધવામાં આવી છે.`,
        `મહેરબાની કરીને લોન ડિસબર્સમેન્ટ ઝડપથી કરાવી આપવા વિનંતી.`,
        'આભાર!',
        '*- હરિરામ મોટર્સ, સુરત*',
      ];
    } else {
      const transactionTitleGu = isIncoming
        ? 'પેમેન્ટ મળેલ છે (જમા)'
        : 'પેમેન્ટ / એડવાન્સ આપેલ છે (ઉધાર)';
      const modeTextGu =
        transactionMode === 'BANK'
          ? paymentAccountName
            ? `બેંક (${paymentAccountName})`
            : 'બેંક ટ્રાન્સફર / UPI'
          : 'રોકડ (Cash)';

      messageLines = [
        '🚗 *હરિરામ મોટર્સ - પેમેન્ટ રસીદ* 🚗',
        '━━━━━━━━━━━━━━━━━━━━',
        `👤 *પાર્ટી*: ${partyName}${partyType ? ` (${partyType})` : ''}`,
        `📅 *તારીખ*: ${formattedDate}`,
        `📝 *વિગત*: ${transactionTitleGu}`,
        `💰 *રકમ*: ₹${formattedAmount}`,
        `💳 *ચુકવણી મોડ*: ${modeTextGu}`,
      ];

      if (vehicleInfo) {
        messageLines.push(`🚘 *વાહન*: ${vehicleInfo}`);
      }

      if (currentBalance !== null && currentBalance !== undefined) {
        const balNum = Number(currentBalance);
        const balFormatted = Math.abs(balNum).toLocaleString('en-IN');
        const balStatusGu = balNum > 0 ? 'લેવાના બાકી' : balNum < 0 ? 'દેવાના બાકી' : 'હિસાબ ક્લિયર';
        messageLines.push(`📊 *નવું બેલેન્સ*: ₹${balFormatted} [${balStatusGu}]`);
      }

      if (description && description.trim()) {
        messageLines.push(`ℹ️ *નોંધ*: ${description.trim()}`);
      }

      messageLines.push('━━━━━━━━━━━━━━━━━━━━');
      messageLines.push('તમારો વ્યવહાર સફળતાપૂર્વક નોંધાઈ ગયો છે. આભાર!');
      messageLines.push('*- હરિરામ મોટર્સ, સુરત*');
    }
  } else if (isLoanBooking) {
    // Dedicated Car Loan Booking Voucher for DSA / Loan Agent
    messageLines = [
      '🚗 *HARIRAM MOTORS - CAR LOAN FILE CONFIRMATION* 🚗',
      '━━━━━━━━━━━━━━━━━━━━',
      `👤 *Loan Agent (DSA)*: ${partyName}`,
      `🚘 *Vehicle*: ${vehicleInfo || 'Car'}`,
      `👤 *Buyer*: ${customerName || 'N/A'}${customerMobile ? ` (${customerMobile})` : ''}`,
      `📅 *Date*: ${formattedDate}`,
      `💰 *Vehicle Price*: ₹${formattedSalePrice}`,
      `💵 *Down Payment Received*: ₹${formattedDownPayment}`,
      `🏦 *Pending Loan Amount*: ₹${formattedAmount}`,
      '━━━━━━━━━━━━━━━━━━━━',
      `The vehicle sale has been recorded and pending loan amount ₹${formattedAmount} is logged in your account.`,
      `Please expedite the loan disbursement and deposit the amount.`,
      'Thank you!',
      '*- Hariram Motors*'
    ];
  } else {
    // Build English Receipt Message
    const transactionTitle = isIncoming
      ? 'Payment Received'
      : 'Payment / Advance Given';

    const modeText = transactionMode === 'BANK' 
      ? (paymentAccountName ? `Bank (${paymentAccountName})` : 'Bank Transfer / UPI')
      : 'Cash';

    messageLines = [
      '🚗 *HARIRAM MOTORS - PAYMENT RECEIPT* 🚗',
      '━━━━━━━━━━━━━━━━━━━━',
      `👤 *Party*: ${partyName}${partyType ? ` (${partyType})` : ''}`,
      `📅 *Date*: ${formattedDate}`,
      `📝 *Transaction*: ${transactionTitle}`,
      `💰 *Amount*: ₹${formattedAmount}`,
      `💳 *Payment Mode*: ${modeText}`
    ];

    if (vehicleInfo) {
      messageLines.push(`🚘 *Vehicle*: ${vehicleInfo}`);
    }

    if (currentBalance !== null && currentBalance !== undefined) {
      const balNum = Number(currentBalance);
      const balFormatted = Math.abs(balNum).toLocaleString('en-IN');
      const balStatus = balNum > 0 ? 'Receivable' : (balNum < 0 ? 'Payable' : 'Settled');
      messageLines.push(`📊 *New Balance*: ₹${balFormatted} [${balStatus}]`);
    }

    if (description && description.trim()) {
      messageLines.push(`ℹ️ *Note*: ${description.trim()}`);
    }

    messageLines.push('━━━━━━━━━━━━━━━━━━━━');
    messageLines.push('Your transaction has been recorded successfully. Thank you!');
    messageLines.push('*- Hariram Motors*');
  }

  const receiptMessage = messageLines.join('\n');

  const handleCopy = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(receiptMessage);
      } else {
        const el = document.createElement('textarea');
        el.value = receiptMessage;
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      toast.success('Receipt copied to clipboard!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleSavePhone = async () => {
    if (!accountId) return;
    setIsSavingPhone(true);
    try {
      const res = await updateAccountPhone(accountId, phone);
      if (res?.success) {
        setPhoneSaved(true);
        toast.success('Mobile number saved to account!');
      } else {
        toast.error(res?.error || 'Failed to save');
      }
    } catch (err) {
      toast.error('Error saving mobile');
    } finally {
      setIsSavingPhone(false);
    }
  };

  const handleWhatsAppSend = async () => {
    if (!cleanPhone) {
      toast.error('Please enter a mobile number first!');
      return;
    }
    if (accountId && phone && !phoneSaved) {
      updateAccountPhone(accountId, phone);
    }
    setIsDispatching(true);
    try {
      const res = await sendTransactionReceiptNotification({
        mobile: cleanPhone,
        message: receiptMessage,
        channel: 'WHATSAPP',
        eventType: isLoanBooking ? 'LOAN_BOOKING_VOUCHER' : 'TRANSACTION_RECEIPT',
        referenceId: accountId || null,
      });
      if (res?.success && !res?.isMock) {
        toast.success('WhatsApp receipt dispatched automatically!');
        return;
      }
      const url = res?.fallbackUrl || `https://wa.me/${targetPhone}?text=${encodeURIComponent(receiptMessage)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      toast.success('Opened WhatsApp with receipt');
    } catch {
      const url = `https://wa.me/${targetPhone}?text=${encodeURIComponent(receiptMessage)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setIsDispatching(false);
    }
  };

  const handleSmsSend = async () => {
    if (!cleanPhone) {
      toast.error('Please enter a mobile number first!');
      return;
    }
    if (accountId && phone && !phoneSaved) {
      updateAccountPhone(accountId, phone);
    }
    setIsDispatching(true);
    try {
      const res = await sendTransactionReceiptNotification({
        mobile: cleanPhone,
        message: receiptMessage,
        channel: 'SMS',
        eventType: isLoanBooking ? 'LOAN_BOOKING_VOUCHER' : 'TRANSACTION_RECEIPT',
        referenceId: accountId || null,
      });
      if (res?.success && !res?.isMock) {
        toast.success('SMS receipt dispatched automatically!');
        return;
      }
      const url = res?.fallbackUrl || `sms:+${targetPhone}?body=${encodeURIComponent(receiptMessage)}`;
      window.location.href = url;
    } catch {
      const url = `sms:+${targetPhone}?body=${encodeURIComponent(receiptMessage)}`;
      window.location.href = url;
    } finally {
      setIsDispatching(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100002] flex flex-col justify-end md:justify-center md:items-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} />
      
      <div role="dialog" aria-modal="true" aria-label={isLoanBooking ? 'Loan File Voucher' : 'Digital Payment Receipt'} className="bg-[var(--erp-surface)] rounded-t-3xl md:rounded-2xl shadow-2xl border border-[var(--erp-border)] w-full max-w-lg overflow-hidden flex flex-col relative z-10 fade-in-up max-h-[92dvh]">
        {/* Mobile Drag Indicator */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1 bg-[#0b0f17] shrink-0">
          <div className="w-10 h-1 bg-white/25 rounded-full" />
        </div>

        {/* Branded Obsidian Receipt Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#0b0f17] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isLoanBooking 
                ? 'bg-amber-500/15 border-amber-400/30 text-amber-300' 
                : (isIncoming ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300' : 'bg-[#8b75d7]/20 border-[#9d8bf0]/35 text-[#c4b5fd]')
            }`}>
              {isLoanBooking ? <CarFront size={18} /> : <Receipt size={18} />}
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-white m-0 leading-tight truncate">
                {isLoanBooking ? 'Loan File Voucher' : 'Digital Payment Receipt'}
              </h3>
              <p className="text-[11px] font-medium text-slate-400 m-0 truncate">
                Hariram Motors · {formattedDate} · <span className="num text-slate-200 font-semibold">₹{formattedAmount}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close receipt"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors border-none bg-transparent cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 md:p-6 overflow-y-auto flex flex-col gap-4 text-slate-900 text-sm">
          
          {/* Party and Mobile Input Card */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  {isLoanBooking ? 'Loan Agent / DSA' : 'Recipient Party'}
                </span>
                <span className="text-sm font-black text-slate-900">{partyName}</span>
              </div>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                isLoanBooking
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : isIncoming 
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                    : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}>
                {isLoanBooking ? 'DSA Loan File' : (isIncoming ? 'Money Received' : 'Payment Given')}
              </span>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Phone size={12} className="text-indigo-600" />
                  Mobile Number (SMS / WhatsApp)
                </span>
                {accountId && phone && (
                  <button
                    type="button"
                    onClick={handleSavePhone}
                    disabled={isSavingPhone || phoneSaved}
                    className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded transition-colors disabled:opacity-60"
                  >
                    {phoneSaved ? (
                      <>
                        <CheckCircle2 size={11} className="text-emerald-600" /> Saved
                      </>
                    ) : (
                      <>
                        <Save size={11} /> Save to Account
                      </>
                    )}
                  </button>
                )}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setPhoneSaved(false);
                }}
                placeholder={isLoanBooking ? "Enter DSA agent's 10-digit mobile number" : "Enter 10-digit mobile number e.g. 9876543210"}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white shadow-xs text-slate-900 font-bold text-sm outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all placeholder:text-slate-400 placeholder:font-normal"
              />
              {!phone && (
                <p className="text-[11px] text-amber-600 font-medium m-0 mt-1">
                  💡 {isLoanBooking ? 'Type DSA agent mobile number to directly send confirmation on WhatsApp.' : 'Type mobile number to directly send SMS or WhatsApp to this party.'}
                </p>
              )}
            </div>

            {/* Vehicle & Customer summary for loan bookings */}
            {isLoanBooking && (
              <div className="bg-amber-50/60 p-2.5 rounded-lg border border-amber-200/60 flex flex-col gap-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Vehicle</span>
                  <span className="font-bold text-slate-900">{vehicleInfo}</span>
                </div>
                {(customerName || customerMobile) && (
                  <div className="flex items-center justify-between pt-1 border-t border-amber-200/40">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Buyer</span>
                    <span className="font-semibold text-slate-800">
                      {customerName} {customerMobile ? `(${customerMobile})` : ''}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Amount Badge Banner */}
          <div className={`p-3.5 rounded-xl border flex items-center justify-between ${
            isLoanBooking
              ? 'bg-amber-50/80 border-amber-200 text-amber-950'
              : (isIncoming 
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950' 
                : 'bg-blue-50/70 border-blue-200 text-blue-950')
          }`}>
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                isLoanBooking
                  ? 'bg-amber-100 border-amber-300 text-amber-700'
                  : (isIncoming 
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-700' 
                    : 'bg-blue-100 border-blue-300 text-blue-700')
              }`}>
                {isLoanBooking ? <Building2 size={22} /> : (isIncoming ? <ArrowDownRight size={22} /> : <ArrowUpRight size={22} />)}
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-80 block">
                  {isLoanBooking ? 'Pending Loan Amount' : (isIncoming ? 'Amount Received' : 'Amount Paid')}
                </span>
                <span className="text-xl font-black tracking-tight">
                  ₹{formattedAmount}
                </span>
              </div>
            </div>
            <div className="text-right">
              {isLoanBooking ? (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-80 block">Car Price</span>
                  <span className="text-xs font-black text-slate-800">₹{formattedSalePrice}</span>
                  {Number(downPayment) > 0 && (
                    <div className="text-[10px] font-bold text-emerald-700 mt-0.5">
                      DP: ₹{formattedDownPayment}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-80 block">Mode</span>
                  <span className="text-xs font-bold">{transactionMode}</span>
                </>
              )}
            </div>
          </div>

          {/* Live Message Text Preview */}
          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                SMS / WhatsApp Preview
              </span>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setMsgLang('EN')}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      msgLang === 'EN' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setMsgLang('GU')}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      msgLang === 'GU' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    ગુજરાતી
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-[11px] font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded transition-colors"
                >
                  {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                  {copied ? 'Copied!' : 'Copy Text'}
                </button>
              </div>
            </div>
            
            <div className="bg-slate-900 text-slate-100 p-3.5 rounded-xl font-mono text-xs leading-relaxed whitespace-pre-wrap select-all shadow-inner border border-slate-800 max-h-44 overflow-y-auto">
              {receiptMessage}
            </div>
          </div>

          {/* Quick Info */}
          <div className="p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-100 text-[11px] text-indigo-900 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0 animate-pulse" />
            <span>
              <strong>100% Free:</strong> Sends directly from your WhatsApp or mobile carrier SMS. No recharge or gateway fees needed!
            </span>
          </div>

        </div>

        {/* Modal Actions Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row items-center gap-2">
          {/* Send via WhatsApp Button */}
          <button
            type="button"
            disabled={isDispatching}
            onClick={handleWhatsAppSend}
            className="w-full sm:flex-1 py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-60"
          >
            <span className="text-base">🟢</span>
            <span>{isLoanBooking ? 'Send WhatsApp to DSA' : 'Send WhatsApp'}</span>
          </button>

          {/* Send via Direct SMS Button */}
          <button
            type="button"
            disabled={isDispatching}
            onClick={handleSmsSend}
            className="w-full sm:flex-1 py-3 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 transition-all cursor-pointer disabled:opacity-60"
          >
            <MessageSquare size={16} />
            <span>Send Direct SMS</span>
          </button>

          {/* Copy Receipt Button */}
          <button
            type="button"
            onClick={handleCopy}
            className="w-full sm:w-auto py-3 px-3.5 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.98] text-slate-700 border border-slate-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
            title="Copy Receipt"
          >
            {copied ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
            <span className="sm:hidden">Copy</span>
          </button>

          {/* Done / Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto py-3 px-4 rounded-xl bg-slate-200 hover:bg-slate-300 active:scale-[0.98] text-slate-700 font-bold text-xs sm:text-sm transition-all cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
