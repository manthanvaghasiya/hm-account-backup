'use client';

import { CheckCircle2, FileText, Fingerprint, FastForward } from 'lucide-react';

/**
 * Compact, non-blocking 3-Step header for Buy, Sell, and Token modals.
 */
export default function DealProgressStepper({
  partyType = 'CUSTOMER',
  hasDealInfo = false,
  hasDocs = false,
}) {
  const isDealer = partyType === 'DEALER';

  return (
    <div className="px-4 sm:px-6 py-2.5 bg-slate-50/90 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {/* Step 1 */}
        <div
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold transition-colors ${
            hasDealInfo
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-white dark:bg-slate-800 border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 shadow-2xs'
          }`}
        >
          {hasDealInfo ? (
            <CheckCircle2 size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[9px] flex items-center justify-center shrink-0">
              1
            </span>
          )}
          <span className="truncate">Deal &amp; Amount</span>
        </div>

        {/* Step 2 */}
        <div
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold transition-colors ${
            hasDocs
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : hasDealInfo
              ? 'bg-white dark:bg-slate-800 border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 shadow-2xs'
              : 'bg-slate-100/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
          }`}
        >
          {hasDocs ? (
            <CheckCircle2 size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <FileText size={13} className="shrink-0 opacity-80" />
          )}
          <span className="truncate">Docs &amp; List</span>
        </div>

        {/* Step 3 */}
        <div
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold transition-colors ${
            isDealer
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              : 'bg-slate-100/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
          title={
            isDealer
              ? 'Dealer fast entry skips Aadhaar OTP e-Sign cleanly'
              : 'Opens A4 PDF + No-Email Aadhaar e-Sign after saving'
          }
        >
          {isDealer ? (
            <>
              <FastForward size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="truncate">Skipped — Fast Dealer</span>
            </>
          ) : (
            <>
              <Fingerprint size={13} className="shrink-0 text-indigo-500 dark:text-indigo-400" />
              <span className="truncate">PDF &amp; e-Sign</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
