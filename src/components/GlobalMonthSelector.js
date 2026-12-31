'use client';

import { useRef, useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Calendar, RotateCcw, Loader2 } from 'lucide-react';

export default function GlobalMonthSelector({
  isExpanded,
  currentDate,
  onChangeMonth,
  variant = 'default',
  onTooltipEnter,
  onTooltipLeave,
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const refreshTimerRef = useRef(null);
  const isSidebar = variant === 'sidebar';
  const isTopbar = variant === 'topbar';

  const dateToUse = currentDate || new Date();

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('global-month-loading', { detail: { active: isPending } }));
  }, [isPending]);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const scheduleRefresh = () => {
    // Immediate visual loading bar feedback at 0ms while coalescing rapid prev/next taps
    window.dispatchEvent(new CustomEvent('global-month-loading', { detail: { active: true } }));
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      startTransition(() => {
        router.refresh();
      });
    }, 150);
  };

  const handlePrevMonth = () => {
    const newDate = new Date(dateToUse.getFullYear(), dateToUse.getMonth() - 1, 1);
    onChangeMonth(newDate);
    scheduleRefresh();
  };

  const handleNextMonth = () => {
    const newDate = new Date(dateToUse.getFullYear(), dateToUse.getMonth() + 1, 1);
    onChangeMonth(newDate);
    scheduleRefresh();
  };

  const now = new Date();
  const isPresentMonth =
    dateToUse.getFullYear() === now.getFullYear() &&
    dateToUse.getMonth() === now.getMonth();

  const handleResetToPresent = () => {
    onChangeMonth(new Date());
    scheduleRefresh();
  };

  const monthName = dateToUse.toLocaleString('en-US', { month: 'short', year: 'numeric' });
  const shortMonth = dateToUse.toLocaleString('en-US', { month: 'short' });
  const shortYear = String(dateToUse.getFullYear()).slice(-2);

  if (!isExpanded) {
    const label = isPresentMonth
      ? `Month: ${monthName}`
      : `${monthName} · Click to reset`;
    return (
      <button
        type="button"
        suppressHydrationWarning
        onClick={!isPresentMonth ? handleResetToPresent : undefined}
        onMouseEnter={(e) => onTooltipEnter?.(e, label, isPresentMonth ? 'Current period' : 'Historical view')}
        onMouseLeave={onTooltipLeave}
        onFocus={(e) => onTooltipEnter?.(e, label, isPresentMonth ? 'Current period' : 'Historical view')}
        onBlur={onTooltipLeave}
        aria-label={label}
        className={`w-full aspect-square max-h-12 flex flex-col items-center justify-center rounded-xl transition-all duration-200 border relative ${
          isPresentMonth
            ? 'bg-white/[0.035] border-white/[0.08] text-slate-300 cursor-default'
            : 'bg-[#E5B53A]/[0.12] border-[#E5B53A]/40 text-[#F4CD64] hover:bg-[#E5B53A]/20 cursor-pointer shadow-[0_0_16px_rgba(229,181,58,0.16)]'
        }`}
      >
        {!isPresentMonth && (
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#E5B53A] shadow-[0_0_6px_rgba(229,181,58,0.9)]" />
        )}
        <Calendar size={14} className={isPresentMonth ? 'text-[#A794EB] mb-0.5' : 'text-[#F4CD64] mb-0.5'} />
        <span suppressHydrationWarning className="text-[9px] font-bold uppercase tracking-wider leading-none">
          {shortMonth}
        </span>
        <span suppressHydrationWarning className="text-[8px] font-medium text-slate-500 leading-none mt-0.5">
          &apos;{shortYear}
        </span>
      </button>
    );
  }

  if (isTopbar) {
    return (
      <div
        suppressHydrationWarning
        className={`h-9 rounded-full px-1 flex items-center gap-0.5 border transition-colors ${
          isPresentMonth
            ? 'bg-[var(--erp-surface-subtle)] border-[var(--erp-border)]'
            : 'bg-[var(--erp-warning-soft)] border-[var(--erp-warning-border)]'
        }`}
      >
        <button
          type="button"
          onClick={handlePrevMonth}
          aria-label="Previous Month"
          className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] hover:bg-[var(--erp-surface)] transition-colors cursor-pointer"
        >
          <ChevronLeft size={14} />
        </button>

        <div className="flex items-center gap-1.5 px-1.5 min-w-[96px] justify-center">
          {isPending ? (
            <Loader2 size={11} className="animate-spin text-[var(--erp-accent)] shrink-0" />
          ) : (
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isPresentMonth ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
          )}
          <span
            suppressHydrationWarning
            className={`num text-xs font-semibold tracking-tight select-none whitespace-nowrap ${
              isPresentMonth
                ? 'text-[var(--erp-text-primary)]'
                : 'text-[var(--erp-warning)]'
            }`}
          >
            {monthName}
          </span>
          {!isPresentMonth && (
            <button
              type="button"
              onClick={handleResetToPresent}
              title="Back to current month"
              aria-label="Back to current month"
              className="p-0.5 rounded-full text-[var(--erp-warning)] hover:bg-amber-500/15 transition-colors cursor-pointer"
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleNextMonth}
          aria-label="Next Month"
          className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] hover:bg-[var(--erp-surface)] transition-colors cursor-pointer"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    );
  }

  if (isSidebar) {
    return (
      <div
        suppressHydrationWarning
        className={`h-[34px] rounded-xl px-1 flex items-center justify-between gap-1 transition-all duration-200 border ${
          isPresentMonth
            ? 'bg-white/[0.035] border-white/[0.07]'
            : 'bg-[#E5B53A]/[0.09] border-[#E5B53A]/35 shadow-[0_0_16px_rgba(229,181,58,0.1)]'
        }`}
      >
        <button
          type="button"
          onClick={handlePrevMonth}
          aria-label="Previous Month"
          className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all cursor-pointer shrink-0"
          title="Previous Month"
        >
          <ChevronLeft size={13} />
        </button>

        <div
          className="flex items-center justify-center gap-1.5 min-w-0 flex-1"
          title={isPresentMonth ? `Active period: ${monthName}` : `Viewing past period: ${monthName}`}
        >
          {isPending ? (
            <Loader2 size={11} className="animate-spin text-[#F4CD64] shrink-0" />
          ) : (
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isPresentMonth
                  ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
                  : 'bg-[#E5B53A] shadow-[0_0_6px_rgba(229,181,58,0.85)]'
              }`}
            />
          )}
          <span
            suppressHydrationWarning
            className={`text-[11px] font-bold uppercase tracking-[0.1em] select-none truncate ${
              isPresentMonth ? 'text-slate-100' : 'text-[#F4CD64]'
            }`}
          >
            {monthName}
          </span>
          {!isPresentMonth && (
            <button
              type="button"
              onClick={handleResetToPresent}
              title="Return to current month"
              aria-label="Return to current month"
              className="p-0.5 text-[#F4CD64] hover:text-[#FFE08A] hover:bg-[#E5B53A]/20 rounded transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw size={10} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleNextMonth}
          aria-label="Next Month"
          className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all cursor-pointer shrink-0"
          title="Next Month"
        >
          <ChevronRight size={13} />
        </button>
      </div>
    );
  }

  return (
    <div suppressHydrationWarning className="px-1">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
          Global Month
        </div>
        {!isPresentMonth && (
          <button
            type="button"
            onClick={handleResetToPresent}
            className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/25 cursor-pointer"
          >
            <RotateCcw size={10} />
            Today
          </button>
        )}
      </div>
      <div className="flex items-center justify-between bg-slate-100 dark:bg-slate-900 rounded-xl p-1 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={handlePrevMonth}
          aria-label="Previous Month"
          className="w-10 h-10 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          title="Previous Month"
        >
          <ChevronLeft size={16} />
        </button>
        <span
          suppressHydrationWarning
          className={`inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider ${
            isPresentMonth ? 'text-slate-800 dark:text-slate-200' : 'text-amber-600 dark:text-amber-300'
          }`}
        >
          {isPending && <Loader2 size={12} className="animate-spin shrink-0" />}
          {monthName}
        </span>
        <button
          type="button"
          onClick={handleNextMonth}
          aria-label="Next Month"
          className="w-10 h-10 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          title="Next Month"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
