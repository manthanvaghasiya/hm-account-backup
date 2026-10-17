'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ArrowDownRight,
  ArrowUpRight,
  Wallet,
  Building2,
  Car,
  Clock,
  Calendar,
  CreditCard,
  Tag,
  FileText,
  CheckCircle2,
  Pencil,
  Trash2,
  Share2,
  Copy,
  Check,
  MessageSquare
} from 'lucide-react';
import toast from 'react-hot-toast';
import TransactionReceiptModal from './TransactionReceiptModal';
import { openWhatsAppQuery, shareTransactionNative } from '@/lib/shareHelper';

export default function TransactionDetailModal({
  transaction,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  accounts = []
}) {
  const [mounted, setMounted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !transaction || !mounted) return null;

  const isIncome = transaction.expenseType === 'INCOME' ||
    transaction.type === 'CREDIT' ||
    (!transaction.type && !transaction.expenseType && transaction.amount > 0);

  const isTransfer = transaction.isTransfer || transaction.category === 'INTERNAL_TRANSFER';
  const isCarExpense = transaction.expenseType === 'CAR_EXPENSE' || (transaction.category === 'VEHICLE_PURCHASE');
  const isOffice = transaction.expenseType === 'OFFICE_EXPENSE';

  // Format Date and Time in IST
  const d = new Date(transaction.date);
  const formattedDate = !isNaN(d.getTime())
    ? d.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata'
    })
    : 'Unknown Date';

  const timeVal = transaction.createdAt || transaction.date;
  const timeDate = timeVal ? new Date(timeVal) : null;
  const formattedTime = timeDate && !isNaN(timeDate.getTime())
    ? timeDate.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    })
    : null;

  // Resolve Payment Source name
  let sourceDisplay = transaction.paymentSource || transaction.transactionMode || 'CASH';
  if (typeof sourceDisplay === 'string' && sourceDisplay.startsWith('{') && sourceDisplay.includes('"payments"')) {
    try {
      const parsed = JSON.parse(sourceDisplay);
      if (parsed.payments && Array.isArray(parsed.payments)) {
        sourceDisplay = parsed.payments.map(p => {
          const acc = accounts.find(a => a.id === p.accountId);
          return `${acc ? acc.name : p.mode} (₹${Number(p.amount || 0).toLocaleString('en-IN')})`;
        }).join(', ');
      }
    } catch (e) { }
  } else if (sourceDisplay === 'UGHRANI') {
    sourceDisplay = 'MARKET PLACE';
  }

  const copyDescription = () => {
    if (transaction.description) {
      navigator.clipboard.writeText(transaction.description);
      setCopied(true);
      toast.success('Description copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-t-[28px] sm:rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col max-h-[90vh] animate-in slide-in-from-bottom duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Indicator */}
        <div className="pt-3 pb-1 flex justify-center sm:hidden">
          <div className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700" />
        </div>

        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${isTransfer
                ? 'bg-blue-50 text-blue-600 border border-blue-100'
                : isIncome
                  ? 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                  : isOffice
                    ? 'bg-red-50 text-red-600 border border-red-100'
                    : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
              }`}>
              {isTransfer ? <Wallet size={16} /> : isIncome ? <ArrowDownRight size={16} /> : isOffice ? <Building2 size={16} /> : <Car size={16} />}
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block leading-tight">
                {isTransfer ? 'Internal Transfer' : isIncome ? 'Income Transaction' : isOffice ? 'Office Expense' : 'Car Expense'}
              </span>
              <span className="text-sm font-black text-slate-800">
                Transaction Details
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openWhatsAppQuery(transaction, accounts)}
              className="w-8 h-8 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-600 flex items-center justify-center transition-colors cursor-pointer"
              title="Share Query on WhatsApp"
            >
              <MessageSquare size={15} />
            </button>
            <button
              type="button"
              onClick={() => shareTransactionNative(transaction, accounts, () => toast.success('Details copied to clipboard!'))}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
              title="Share via device"
            >
              <Share2 size={15} />
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Hero Amount */}
          <div className={`p-4 rounded-2xl flex flex-col items-center justify-center text-center ${isTransfer
              ? 'bg-blue-50/70 border border-blue-100'
              : isIncome
                ? 'bg-emerald-50/70 border border-emerald-100'
                : 'bg-rose-50/70 border border-rose-100'
            }`}>
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">
              {isTransfer ? 'Transferred Amount' : isIncome ? 'Total Received' : 'Total Amount Paid'}
            </span>
            <div className={`text-3xl sm:text-4xl font-black tracking-tight ${isTransfer ? 'text-blue-600' : isIncome ? 'text-emerald-600' : 'text-rose-600'
              }`}>
              {isIncome ? '+' : '-'}₹{Number(transaction.amount || 0).toLocaleString('en-IN')}
            </div>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white border border-slate-200/80 text-slate-700 shadow-2xs">
                {transaction.status || 'APPROVED'}
              </span>
              {transaction.accountType && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white border border-slate-200/80 text-slate-500 shadow-2xs">
                  {transaction.accountType}
                </span>
              )}
            </div>

            {/* Quick Action: Ask on WhatsApp */}
            <button
              type="button"
              onClick={() => openWhatsAppQuery(transaction, accounts)}
              className="mt-3.5 w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer"
            >
              <MessageSquare size={15} />
              <span>Share on WhatsApp (Ask What This Is)</span>
              <Share2 size={13} className="opacity-80 ml-auto" />
            </button>
          </div>

          {/* Full Description Card */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 relative group">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <FileText size={12} /> Full Description
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openWhatsAppQuery(transaction, accounts)}
                  className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
                  title="Share on WhatsApp"
                >
                  <MessageSquare size={11} />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={copyDescription}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 px-2 py-0.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
                  title="Copy text"
                >
                  {copied ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
            <p className="text-[14px] font-semibold text-slate-900 leading-snug break-words whitespace-pre-wrap select-text m-0">
              {transaction.description || 'No description provided'}
            </p>
          </div>

          {/* Meta Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Date & Time */}
            <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                <Calendar size={16} />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Date</span>
                <span className="font-bold text-slate-800 text-[13px]">{formattedDate}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                <Clock size={16} />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Entry Time (IST)</span>
                <span className="font-bold text-slate-800 text-[13px]">{formattedTime || 'Standard Entry'}</span>
              </div>
            </div>

            {/* Payment Source */}
            <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                <CreditCard size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Payment Source</span>
                <span className="font-bold text-slate-800 text-[13px] truncate block">{sourceDisplay}</span>
              </div>
            </div>

            {/* Transfer Details / Recipient */}
            {(transaction.transferDetails || transaction.recipient) && (
              <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Wallet size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    {transaction.transferDetails ? 'Transfer To' : 'Party / Recipient'}
                  </span>
                  <span className="font-bold text-slate-800 text-[13px] truncate block">
                    {transaction.transferDetails || transaction.recipient}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Linked Vehicle Badge if available */}
          {transaction.vehicle && (
            <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Car size={16} />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">Linked Vehicle Khata</span>
                  <span className="font-bold text-slate-900 text-xs sm:text-sm">
                    {transaction.vehicle.make} {transaction.vehicle.model}
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-black uppercase tracking-wider bg-white border border-indigo-200 text-indigo-700 px-2 py-0.5 rounded shadow-2xs">
                {(transaction.vehicle.registration || 'UNREGISTERED').toUpperCase()}
              </span>
            </div>
          )}
        </div>

        {/* Modal Actions Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <button
            type="button"
            onClick={() => openWhatsAppQuery(transaction, accounts)}
            className="py-3 px-3.5 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer"
            title="Ask on WhatsApp: What is this entry for?"
          >
            <MessageSquare size={16} />
            <span className="font-bold">WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => shareTransactionNative(transaction, accounts, () => toast.success('Details copied to clipboard!'))}
            className="py-3 px-3 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.98] text-slate-700 border border-slate-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1 transition-all shadow-xs cursor-pointer"
            title="Share Query via Device"
          >
            <Share2 size={15} />
          </button>
          {(transaction.customerMobile || transaction.account?.phone) && (
            <button
              onClick={() => setShowReceipt(true)}
              className="py-3 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 active:scale-[0.98] text-emerald-700 border border-emerald-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1 transition-all shadow-xs cursor-pointer"
              title="Send Voucher / SMS Receipt"
            >
              <FileText size={15} />
            </button>
          )}
          {onDelete && (
            <button
              onClick={() => {
                onClose();
                onDelete(transaction);
              }}
              className="py-3 px-3.5 sm:px-4 rounded-xl bg-rose-50 hover:bg-rose-100 active:scale-[0.98] text-rose-600 border border-rose-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
              title="Delete this transaction"
            >
              <Trash2 size={15} /> Delete
            </button>
          )}
          {onEdit && (
            <button
              onClick={() => {
                onClose();
                onEdit(transaction);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 transition-all cursor-pointer"
            >
              <Pencil size={15} /> Edit
            </button>
          )}
          <button
            onClick={onClose}
            className="flex-1 py-3 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 active:scale-[0.98] text-slate-700 font-bold text-xs sm:text-sm transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {showReceipt && (
        <TransactionReceiptModal
          isOpen={showReceipt}
          onClose={() => setShowReceipt(false)}
          receiptData={{
            partyName: transaction.customerName || transaction.account?.name || transaction.submittedBy?.name || 'Party',
            phone: transaction.customerMobile || transaction.account?.phone || '',
            amount: transaction.amount,
            date: transaction.date,
            type: isIncome ? 'CREDIT' : 'DEBIT',
            transactionMode: transaction.transactionMode || transaction.paymentMode || 'CASH',
            description: transaction.description || '',
            vehicleInfo: transaction.vehicle ? `${transaction.vehicle.make} ${transaction.vehicle.model} (${transaction.vehicle.registration || 'Unregistered'})` : ''
          }}
        />
      )}
    </div>,
    document.body
  );
}
