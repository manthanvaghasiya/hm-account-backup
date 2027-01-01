'use client';

import { useState, useMemo, useRef } from 'react';
import { RotateCcw, Plus, Trash2, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import ResponsiveModal from '@/components/ui/ResponsiveModal';
import { returnSoldVehicle } from '@/actions/inventory';
import { handleAmountFormat } from '@/lib/amountHelper';

const stripCommas = (v) => String(v || '').replace(/,/g, '').trim();
const getTodayIso = () => {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
};

export default function ReturnVehicleModal({
  car,
  accounts = [],
  isOpen,
  onClose,
  onSuccess,
}) {
  const cashAccounts = useMemo(() => (accounts || []).filter((a) => a.type === 'CASH'), [accounts]);
  const bankAccounts = useMemo(() => (accounts || []).filter((a) => a.type === 'BANK'), [accounts]);

  const salePrice = Number(car?.salePrice || 0);
  const pendingBalance = Math.max(0, Number(car?.salePendingBalance || 0));
  const receivedFromSale = Math.max(0, salePrice - pendingBalance);
  const prevProfit = Number(car?.profit || 0);
  const restoredCost = Number(car?.purchasePrice || 0);
  const appliedTokensTotal = useMemo(
    () =>
      (car?.tokens || [])
        .filter((t) => t.status === 'APPLIED')
        .reduce((s, t) => s + Number(t.amount || 0), 0),
    [car?.tokens]
  );

  const defaultAccountId = cashAccounts[0]?.id || bankAccounts[0]?.id || '';
  const defaultMode = cashAccounts[0]?.id ? 'CASH' : 'BANK';

  const [returnDate, setReturnDate] = useState(getTodayIso);
  const [reason, setReason] = useState('');
  const [refundAppliedToken, setRefundAppliedToken] = useState(true);
  const [refunds, setRefunds] = useState(() => [
    {
      id: 'r-1',
      mode: defaultMode,
      accountId: defaultAccountId,
      amount: receivedFromSale > 0 ? handleAmountFormat(String(receivedFromSale)) : '',
    },
  ]);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const totalRefund = useMemo(
    () =>
      refunds.reduce(
        (sum, r) => sum + (parseFloat(stripCommas(r.amount || '0')) || 0),
        0
      ),
    [refunds]
  );

  const maxRefundable = Math.max(
    0,
    receivedFromSale - (refundAppliedToken ? 0 : appliedTokensTotal)
  );

  const updateRefund = (id, field, value) => {
    setRefunds((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (field === 'mode') {
          const list = value === 'BANK' ? bankAccounts : cashAccounts;
          return { ...r, mode: value, accountId: list[0]?.id || '' };
        }
        if (field === 'amount') {
          return { ...r, amount: handleAmountFormat(value) };
        }
        return { ...r, [field]: value };
      })
    );
  };

  const addSplitRow = () => {
    const remaining = Math.max(0, maxRefundable - totalRefund);
    const nextMode = bankAccounts.length > 0 ? 'BANK' : 'CASH';
    const nextAcc = (nextMode === 'BANK' ? bankAccounts : cashAccounts)[0]?.id || '';
    setRefunds((prev) => [
      ...prev,
      {
        id: `r-${Date.now()}`,
        mode: nextMode,
        accountId: nextAcc,
        amount: remaining > 0 ? handleAmountFormat(String(remaining)) : '',
      },
    ]);
  };

  const removeSplitRow = (id) => {
    setRefunds((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (submittingRef.current) return;
    setError(null);

    if (!returnDate) {
      setError('Please select a return date.');
      return;
    }
    if (confirmText.trim().toUpperCase() !== 'RETURN') {
      setError('Type RETURN below to confirm reversing this sale.');
      return;
    }

    const cleanRefunds = refunds
      .map((r) => ({
        mode: r.mode,
        accountId: r.accountId,
        amount: parseFloat(stripCommas(r.amount || '0')) || 0,
      }))
      .filter((r) => r.amount > 0);

    for (let i = 0; i < cleanRefunds.length; i++) {
      if (!cleanRefunds[i].accountId) {
        setError(`Select a Cash/Bank account for Refund #${i + 1}.`);
        return;
      }
    }

    if (totalRefund > maxRefundable + 0.01) {
      setError(
        `Total refund (₹${totalRefund.toLocaleString('en-IN')}) cannot exceed amount received (₹${maxRefundable.toLocaleString('en-IN')}).`
      );
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const fd = new FormData();
      fd.set('vehicleId', car.id);
      fd.set('returnDate', returnDate);
      fd.set('reason', reason.trim() || 'Customer returned vehicle');
      fd.set('refundAppliedToken', String(refundAppliedToken));
      fd.set('refunds', JSON.stringify(cleanRefunds));

      const res = await returnSoldVehicle(fd);
      if (res?.success) {
        toast.success(
          `${car.make} ${car.model} returned to stock at ₹${restoredCost.toLocaleString('en-IN')}.`
        );
        onSuccess?.(res.summary);
        onClose?.();
      } else {
        setError(res?.error || 'Could not process sale return.');
      }
    } catch (err) {
      setError(err?.message || 'Could not process sale return.');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (!car) return null;

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={isSubmitting ? undefined : onClose}
      title="Return Car / Cancel Sale"
      subtitle={`${car.make} ${car.model}${car.registration ? ` · ${car.registration}` : ''}`}
      icon={RotateCcw}
      size="md"
      footer={
        <>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] hover:bg-[var(--erp-border)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="return-vehicle-form"
            disabled={isSubmitting || confirmText.trim().toUpperCase() !== 'RETURN'}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm disabled:opacity-50 transition-all cursor-pointer"
          >
            {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
            <span>{isSubmitting ? 'Processing...' : 'Confirm Return'}</span>
          </button>
        </>
      }
    >
      <form
        id="return-vehicle-form"
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 overflow-x-hidden min-w-0 w-full max-w-full"
      >
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Accounting Impact Preview */}
        <div className="shrink-0 rounded-2xl border border-amber-200 dark:border-amber-700/50 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 space-y-2 text-xs">
          <div className="font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-amber-600 shrink-0" />
            <span>Exact Accounting Reversal (Zero Fake Profit)</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg bg-white/80 dark:bg-[#0d1322] p-2 border border-amber-100 dark:border-amber-900/40">
              <div className="text-[10px] font-bold uppercase text-slate-500">Sale Reversed</div>
              <div className="num font-black text-slate-900 dark:text-slate-100">
                ₹{salePrice.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-lg bg-white/80 dark:bg-[#0d1322] p-2 border border-amber-100 dark:border-amber-900/40">
              <div className="text-[10px] font-bold uppercase text-slate-500">Profit Reversed</div>
              <div className="num font-black text-rose-600 dark:text-rose-400">
                {prevProfit >= 0 ? '-' : '+'}₹{Math.abs(prevProfit).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-lg bg-white/80 dark:bg-[#0d1322] p-2 border border-amber-100 dark:border-amber-900/40">
              <div className="text-[10px] font-bold uppercase text-slate-500">Back In Stock At</div>
              <div className="num font-black text-emerald-700 dark:text-emerald-400">
                ₹{restoredCost.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-lg bg-white/80 dark:bg-[#0d1322] p-2 border border-amber-100 dark:border-amber-900/40">
              <div className="text-[10px] font-bold uppercase text-slate-500">Pending Cancelled</div>
              <div className="num font-black text-slate-800 dark:text-slate-200">
                ₹{pendingBalance.toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>

        {/* Date & Reason */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)] mb-1">
              Return Date
            </label>
            <input
              type="date"
              required
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              className="w-full p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] text-sm font-bold outline-none focus:border-[var(--erp-accent)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--erp-text-muted)] mb-1">
              Reason (Optional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Same-price return / loan rejected"
              className="w-full p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] text-sm font-medium outline-none focus:border-[var(--erp-accent)]"
            />
          </div>
        </div>

        {appliedTokensTotal > 0 && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/70 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={refundAppliedToken}
              onChange={(e) => setRefundAppliedToken(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-rose-600"
            />
            <span>
              <strong>Include Applied Token (₹{appliedTokensTotal.toLocaleString('en-IN')}) in refund</strong>
              <span className="block text-[10.5px] text-[var(--erp-text-muted)] mt-0.5">
                Marks the booking token as REFUNDED so the full amount returned reconciles to ₹0.
              </span>
            </span>
          </label>
        )}

        {/* Refund Payment Split */}
        <div className="shrink-0 rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--erp-text-secondary)]">
              Refund From (Max ₹{maxRefundable.toLocaleString('en-IN')})
            </span>
            <button
              type="button"
              onClick={addSplitRow}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--erp-accent)] hover:underline cursor-pointer"
            >
              <Plus size={12} /> Split
            </button>
          </div>

          {refunds.map((row) => {
            const list = row.mode === 'BANK' ? bankAccounts : cashAccounts;
            return (
              <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={row.mode}
                  onChange={(e) => updateRefund(row.id, 'mode', e.target.value)}
                  className="col-span-4 p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text-primary)] text-xs font-bold"
                >
                  <option value="CASH">Cash</option>
                  <option value="BANK">Bank</option>
                </select>
                <select
                  value={row.accountId}
                  onChange={(e) => updateRefund(row.id, 'accountId', e.target.value)}
                  className="col-span-8 p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text-primary)] text-xs font-bold"
                >
                  <option value="">Select Account...</option>
                  {list.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  inputMode="decimal"
                  value={row.amount}
                  onChange={(e) => updateRefund(row.id, 'amount', e.target.value)}
                  placeholder="Refund ₹"
                  className="col-span-10 p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text-primary)] text-sm font-black num"
                />
                <button
                  type="button"
                  disabled={refunds.length === 1}
                  onClick={() => removeSplitRow(row.id)}
                  aria-label="Remove refund row"
                  className="col-span-2 p-2.5 rounded-xl flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}

          <div className="pt-2 border-t border-[var(--erp-border)] flex items-center justify-between text-xs font-bold">
            <span className="text-[var(--erp-text-muted)]">Total Refund Outflow</span>
            <span className="num text-rose-600 dark:text-rose-400 text-sm">
              ₹{totalRefund.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Safety Confirmation */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 mb-1">
            Type RETURN to confirm
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="RETURN"
            autoCapitalize="characters"
            className="w-full p-3 rounded-xl border border-rose-300 dark:border-rose-700/70 bg-rose-50/40 dark:bg-rose-950/20 text-[var(--erp-text-primary)] text-sm font-black tracking-widest uppercase outline-none focus:ring-2 focus:ring-rose-500/30"
          />
          <p className="text-[10.5px] text-[var(--erp-text-muted)] mt-1 m-0 leading-snug">
            History &amp; signed PDFs stay preserved. If a partner payout was already settled, reverse that payout first.
          </p>
        </div>
      </form>
    </ResponsiveModal>
  );
}
