import Link from 'next/link';
import Image from 'next/image';
import { FileQuestion, Home, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[80vh] w-full flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0D111D] border border-slate-200 dark:border-white/[0.1] shadow-xl overflow-hidden text-center">
        <div className="bg-gradient-to-br from-[#0F1424] via-[#0B0F1A] to-[#080A12] px-6 py-5 border-b border-white/[0.08] flex flex-col items-center">
          <Image
            src="/without_background_logo.png"
            alt="Hariram Motors"
            width={600}
            height={179}
            className="h-8 w-auto object-contain drop-shadow-[0_2px_10px_rgba(139,117,215,0.28)]"
          />
          <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-400 mt-1.5">
            Deal Desk &amp; Accounts
          </span>
        </div>

        <div className="p-6 sm:p-8 flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#8B75D7]/15 border border-[#8B75D7]/30 flex items-center justify-center text-[#8B75D7] dark:text-[#C4B5FD]">
            <FileQuestion size={24} />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-black uppercase tracking-[0.2em] text-[#8B75D7]">
              404 Not Found
            </div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white m-0">
              Page unavailable
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 m-0 leading-relaxed">
              The page you requested does not exist, has moved, or is disabled in this environment.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 w-full pt-2">
            <Link
              href="/"
              className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors"
            >
              <Home size={15} />
              Back to Dashboard
            </Link>
            <Link
              href="/inventory"
              className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold transition-colors"
            >
              <ArrowLeft size={15} />
              Vehicle Khata
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
