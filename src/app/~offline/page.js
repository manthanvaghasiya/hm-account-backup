import Image from 'next/image';
import { WifiOff, RefreshCw } from 'lucide-react';
import Link from 'next/link';

export const metadata = {
  title: 'Offline | Hariram Accounting',
};

export default function OfflinePage() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[100dvh] bg-[var(--erp-canvas)] text-[var(--erp-text-primary)] p-6 text-center">
      <div className="w-full max-w-md rounded-2xl surface-elevated overflow-hidden">
        <div className="bg-[#0b0f17] px-6 py-5 border-b border-white/[0.08] flex flex-col items-center">
          <Image
            src="/without_background_logo.png"
            alt="Hariram Motors"
            width={600}
            height={179}
            className="h-8 w-auto object-contain"
          />
        </div>

        <div className="p-7 flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] text-[var(--erp-accent)] flex items-center justify-center">
            <WifiOff size={26} />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--erp-text-primary)] m-0">
              You are offline
            </h1>
            <p className="text-[13px] text-[var(--erp-text-muted)] max-w-xs leading-relaxed m-0">
              Your internet connection appears interrupted. Reconnect to sync live ledger and agreement data.
            </p>
          </div>

          <Link
            href="/"
            className="mt-2 inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white dark:text-[#0b0f17] font-semibold text-sm transition-colors w-full max-w-[240px]"
          >
            <RefreshCw size={15} />
            Try Again
          </Link>
        </div>
      </div>
    </div>
  );
}
