'use client';

import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Calendar, RotateCcw } from 'lucide-react';

export default function GlobalMonthSelector({
  isExpanded,
  currentDate,
  onChangeMonth,
  variant = 'default',
  onTooltipEnter,
  onTooltipLeave,
}) {
  const router = useRouter();
  const isSidebar = variant === 'sidebar';

  const dateToUse = currentDate || new Date();

  const handlePrevMonth = () => {
    const newDate = new Date(dateToUse.getFullYear(), dateToUse.getMonth() - 1, 1);
    onChangeMonth(newDate);
    router.refresh();
  };

  const handleNextMonth = () => {
    const newDate = new Date(dateToUse.getFullYear(), dateToUse.getMonth() + 1, 1);
    onChangeMonth(newDate);
    router.refresh();
  };

  const now = new Date();
  const isPresentMonth =
    dateToUse.getFullYear() === now.getFullYear() &&
    dateToUse.getMonth() === now.getMonth();

  const handleResetToPresent = () => {
    onChangeMonth(new Date());
    router.refresh();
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

  if (isSidebar) {
    return (
      <div
        suppressHydrationWarning
        className={`rounded-xl p-2 transition-all duration-200 border ${
          isPresentMonth
            ? 'bg-white/[0.035] border-white/[0.07]'
            : 'bg-[#E5B53A]/[0.07] border-[#E5B53A]/30 shadow-[0_0_20px_rgba(229,181,58,0.08)]'
        }`}
      >
        <div className="flex items-center justify-between mb-1.5 px-1">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPresentMonth
                  ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                  : 'bg-[#E5B53A] shadow-[0_0_6px_rgba(229,181,58,0.8)]'
              }`}
            />
            <span className="text-[9.5px] font-semibold text-slate-400 uppercase tracking-[0.16em]">
              {isPresentMonth ? 'Active Period' : 'Past Period'}
            </span>
          </div>
          {!isPresentMonth && (
            <button
              type="button"
              onClick={handleResetToPresent}
              className="inline-flex items-center gap-1 text-[9.5px] font-bold text-[#F4CD64] hover:text-[#FFE08A] transition-colors bg-[#E5B53A]/15 hover:bg-[#E5B53A]/25 px-1.5 py-0.5 rounded-md border border-[#E5B53A]/30 cursor-pointer"
            >
              <RotateCcw size={9} />
              Today
            </button>
          )}
        </div>

        <div className="flex items-center justify-between bg-black/25 rounded-lg p-0.5 border border-white/[0.05]">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous Month"
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] rounded-md transition-all cursor-pointer"
            title="Previous Month"
          >
            <ChevronLeft size={14} />
          </button>
          <span
            suppressHydrationWarning
            className={`text-[11.5px] font-bold uppercase tracking-[0.12em] select-none ${
              isPresentMonth ? 'text-slate-100' : 'text-[#F4CD64]'
            }`}
          >
            {monthName}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next Month"
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] rounded-md transition-all cursor-pointer"
            title="Next Month"
          >
            <ChevronRight size={14} />
          </button>
        </div>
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
          className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          title="Previous Month"
        >
          <ChevronLeft size={16} />
        </button>
        <span
          suppressHydrationWarning
          className={`text-xs font-black uppercase tracking-wider ${
            isPresentMonth ? 'text-slate-800 dark:text-slate-200' : 'text-amber-600 dark:text-amber-300'
          }`}
        >
          {monthName}
        </span>
        <button
          type="button"
          onClick={handleNextMonth}
          aria-label="Next Month"
          className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          title="Next Month"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
