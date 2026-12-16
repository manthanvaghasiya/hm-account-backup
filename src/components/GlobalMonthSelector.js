'use client';

import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';

export default function GlobalMonthSelector({ isExpanded, currentDate, onChangeMonth }) {
  const router = useRouter();

  // If no date is provided yet (e.g., during some hydration phase), fallback to current date
  const dateToUse = currentDate || new Date();

  const handlePrevMonth = () => {
    const newDate = new Date(dateToUse.getFullYear(), dateToUse.getMonth() - 1, 1);
    onChangeMonth(newDate);
    router.refresh(); // Refresh Server Components
  };

  const handleNextMonth = () => {
    const newDate = new Date(dateToUse.getFullYear(), dateToUse.getMonth() + 1, 1);
    onChangeMonth(newDate);
    router.refresh();
  };

  const now = new Date();
  const isPresentMonth = dateToUse.getFullYear() === now.getFullYear() && dateToUse.getMonth() === now.getMonth();

  const handleResetToPresent = () => {
    onChangeMonth(new Date());
    router.refresh();
  };

  const monthName = dateToUse.toLocaleString('en-US', { month: 'short', year: 'numeric' });

  if (!isExpanded) {
    return (
      <div 
        suppressHydrationWarning 
        onClick={!isPresentMonth ? handleResetToPresent : undefined}
        className={`flex flex-col items-center justify-center p-2 mt-4 border-t border-slate-800 ${!isPresentMonth ? 'cursor-pointer hover:bg-slate-800/50' : 'cursor-default'}`} 
        title={!isPresentMonth ? `${monthName} (Click to return to present month)` : monthName}
      >
        <Calendar size={18} className={isPresentMonth ? "text-slate-500 mb-1" : "text-amber-400 mb-1"} />
        <span suppressHydrationWarning className={`text-[9px] font-bold uppercase ${isPresentMonth ? 'text-slate-400' : 'text-amber-400'}`}>
          {dateToUse.toLocaleString('en-US', { month: 'short' })}
        </span>
      </div>
    );
  }

  return (
    <div suppressHydrationWarning className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 px-1">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Global Month</div>
        {!isPresentMonth && (
          <button 
            type="button"
            onClick={handleResetToPresent}
            className="text-[10px] font-bold text-amber-500 dark:text-amber-400 hover:text-amber-600 dark:hover:text-amber-300 transition-colors bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20"
          >
            Today
          </button>
        )}
      </div>
      <div className="flex items-center justify-between bg-slate-100 dark:bg-slate-900 rounded-xl p-1 border border-slate-200 dark:border-slate-800">
        <button onClick={handlePrevMonth} className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer" title="Previous Month">
          <ChevronLeft size={16} />
        </button>
        <span suppressHydrationWarning className={`text-xs font-black uppercase tracking-wider ${isPresentMonth ? 'text-slate-800 dark:text-slate-200' : 'text-amber-600 dark:text-amber-300'}`}>
          {monthName}
        </span>
        <button onClick={handleNextMonth} className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer" title="Next Month">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
