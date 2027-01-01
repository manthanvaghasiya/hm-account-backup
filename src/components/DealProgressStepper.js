'use client';

import { CheckCircle2, FileText, Fingerprint, FastForward } from 'lucide-react';

/**
 * Compact, non-blocking 3-Step header for Buy, Sell, and Token modals.
 */
export default function DealProgressStepper({
  partyType = 'CUSTOMER',
  hasDealInfo = false,
  hasDocs = false,
  activeStep = null,
  onStepClick = null,
}) {
  const isDealer = partyType === 'DEALER';
  const isControlled = activeStep !== null;
  const step1Done = isControlled ? activeStep > 1 || hasDealInfo : hasDealInfo;
  const step2Done = isControlled ? activeStep > 2 || (activeStep !== 2 && hasDocs) : hasDocs;
  const step1Current = isControlled ? activeStep === 1 : !hasDealInfo;
  const step2Current = isControlled ? activeStep === 2 : hasDealInfo && !hasDocs;
  const step3Current = isControlled ? activeStep === 3 : false;

  const canClick = (step) => {
    if (!onStepClick) return false;
    if (step === 1) return activeStep !== 3;
    if (step === 2) return hasDealInfo && activeStep !== 3;
    return false;
  };

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden px-3 sm:px-6 py-2.5 bg-slate-50/90 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800 shrink-0 box-border">
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {/* Step 1 */}
        <button
          type="button"
          disabled={!canClick(1)}
          onClick={() => canClick(1) && onStepClick(1)}
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold transition-colors text-left ${
            canClick(1) ? 'cursor-pointer hover:border-indigo-300' : 'cursor-default'
          } ${
            step1Current
              ? 'bg-white dark:bg-slate-800 border-indigo-300 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300 shadow-2xs ring-2 ring-indigo-500/15'
              : step1Done
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-100/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
          }`}
        >
          {step1Done && !step1Current ? (
            <CheckCircle2 size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[9px] flex items-center justify-center shrink-0">
              1
            </span>
          )}
          <span className="truncate">Deal &amp; Amount</span>
        </button>

        {/* Step 2 */}
        <button
          type="button"
          disabled={!canClick(2)}
          onClick={() => canClick(2) && onStepClick(2)}
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold transition-colors text-left ${
            canClick(2) ? 'cursor-pointer hover:border-indigo-300' : 'cursor-default'
          } ${
            step2Current
              ? 'bg-white dark:bg-slate-800 border-indigo-300 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300 shadow-2xs ring-2 ring-indigo-500/15'
              : step2Done
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-100/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
          }`}
        >
          {step2Done && !step2Current ? (
            <CheckCircle2 size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : isControlled ? (
            <span className={`w-4 h-4 rounded-full text-[9px] flex items-center justify-center shrink-0 ${step2Current ? 'bg-indigo-600 text-white' : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
              2
            </span>
          ) : (
            <FileText size={13} className="shrink-0 opacity-80" />
          )}
          <span className="truncate">Docs &amp; List</span>
        </button>

        {/* Step 3 */}
        <div
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold transition-colors ${
            isDealer
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              : step3Current
              ? 'bg-white dark:bg-slate-800 border-indigo-300 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300 shadow-2xs ring-2 ring-indigo-500/15'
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
              <span className="truncate">Fast · No e-Sign</span>
            </>
          ) : isControlled ? (
            <>
              <span className={`w-4 h-4 rounded-full text-[9px] flex items-center justify-center shrink-0 ${step3Current ? 'bg-indigo-600 text-white' : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
                3
              </span>
              <span className="truncate">PDF &amp; e-Sign</span>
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
