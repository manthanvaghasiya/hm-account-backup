import Link from 'next/link';
import Image from 'next/image';
import { FileQuestion, Home, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[80vh] w-full flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl surface-elevated overflow-hidden text-center fade-in-up">
        <div className="bg-[#0b0f17] px-6 py-5 border-b border-white/[0.08] flex flex-col items-center">
          <Image
            src="/without_background_logo.png"
            alt="Hariram Motors"
            width={600}
            height={179}
            className="h-8 w-auto object-contain"
          />
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.22em] text-slate-400 mt-1.5">
            Dealership Accounting ERP
          </span>
        </div>

        <div className="p-6 sm:p-8 flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] flex items-center justify-center text-[var(--erp-accent)]">
            <FileQuestion size={24} />
          </div>

          <div className="space-y-1.5">
            <div className="num text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--erp-accent)]">
              404 Not Found
            </div>
            <h1 className="text-lg font-semibold text-[var(--erp-text-primary)] m-0">
              Page unavailable
            </h1>
            <p className="text-[13px] text-[var(--erp-text-muted)] m-0 leading-relaxed">
              The page you requested does not exist, has moved, or is disabled in this environment.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 w-full pt-2">
            <Link
              href="/"
              className="flex-1 min-w-[140px] h-10 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white dark:text-[#0b0f17] text-sm font-semibold transition-colors"
            >
              <Home size={15} />
              Go to Dashboard
            </Link>
            <Link
              href="/inventory"
              className="flex-1 min-w-[130px] h-10 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[var(--erp-surface-subtle)] hover:bg-[var(--erp-border)] text-[var(--erp-text-primary)] border border-[var(--erp-border)] text-sm font-semibold transition-colors"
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
