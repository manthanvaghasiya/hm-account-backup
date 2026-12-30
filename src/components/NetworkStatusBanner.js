'use client';

import { useState, useEffect, useRef } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

/**
 * Lightweight connectivity banner for showroom staff working on patchy yard/basement 4G.
 * Renders nothing while online normally.
 */
export default function NetworkStatusBanner() {
  const [status, setStatus] = useState('online'); // 'online' | 'offline' | 'reconnected'
  const timerRef = useRef(null);

  useEffect(() => {
    const syncInitial = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('offline');
      }
    };
    const handleOffline = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setStatus('offline');
    };
    const handleOnline = () => {
      setStatus('reconnected');
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setStatus('online'), 3200);
    };

    const raf = requestAnimationFrame(syncInitial);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      cancelAnimationFrame(raf);
      if (timerRef.current) clearTimeout(timerRef.current);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (status === 'online') return null;

  const isOffline = status === 'offline';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed top-3 left-1/2 -translate-x-1/2 z-[100020] px-3.5 py-1.5 rounded-full shadow-md border backdrop-blur-xl flex items-center gap-2 text-xs font-semibold transition-all fade-in-up max-w-[calc(100vw-24px)] ${
        isOffline
          ? 'bg-[var(--erp-surface-elevated)]/95 border-[var(--erp-danger-border)] text-[var(--erp-danger)]'
          : 'bg-[var(--erp-surface-elevated)]/95 border-[var(--erp-success-border)] text-[var(--erp-success)]'
      }`}
    >
      {isOffline ? (
        <>
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
          <WifiOff size={13} className="shrink-0" />
          <span className="truncate">Offline — changes save once reconnected</span>
        </>
      ) : (
        <>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          <Wifi size={13} className="shrink-0" />
          <span>Back online</span>
        </>
      )}
    </div>
  );
}
