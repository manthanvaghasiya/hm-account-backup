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
      className={`fixed top-3 left-1/2 -translate-x-1/2 z-[100020] px-4 py-2 rounded-full shadow-lg border backdrop-blur-xl flex items-center gap-2 text-xs font-bold transition-all animate-in fade-in slide-in-from-top-2 duration-200 max-w-[calc(100vw-24px)] ${
        isOffline
          ? 'bg-rose-950/95 border-rose-500/40 text-rose-100'
          : 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
      }`}
    >
      {isOffline ? (
        <>
          <WifiOff size={14} className="text-rose-400 shrink-0" />
          <span className="truncate">No internet — changes won&apos;t save until reconnected.</span>
        </>
      ) : (
        <>
          <Wifi size={14} className="text-emerald-400 shrink-0" />
          <span>Back online — ready to save.</span>
        </>
      )}
    </div>
  );
}
