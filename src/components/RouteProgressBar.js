'use client';

import { useEffect, useState, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Lightweight 2px top progress bar for instant tap-to-navigate feedback on mobile & desktop.
 * Listens for internal link clicks and completes automatically on route change.
 */
export default function RouteProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef(null);
  const trickleRef = useRef(null);

  const stopTimers = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (trickleRef.current) clearInterval(trickleRef.current);
    timerRef.current = null;
    trickleRef.current = null;
  };

  useEffect(() => {
    stopTimers();
    const finishTimer = setTimeout(() => {
      setProgress(100);
      const hideTimer = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 180);
      timerRef.current = hideTimer;
    }, 0);
    return () => {
      clearTimeout(finishTimer);
      stopTimers();
    };
  }, [pathname, searchParams]);

  useEffect(() => {
    const handleClick = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }
      const anchor = e.target?.closest?.('a[href]');
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref.startsWith('/') || rawHref.startsWith('//') || rawHref.startsWith('/api/')) {
        return;
      }

      const targetUrl = new URL(anchor.href, window.location.origin);
      if (targetUrl.origin !== window.location.origin) return;
      if (
        targetUrl.pathname === window.location.pathname &&
        targetUrl.search === window.location.search
      ) {
        return;
      }

      stopTimers();
      setVisible(true);
      setProgress(22);

      trickleRef.current = setInterval(() => {
        setProgress((prev) => (prev < 86 ? prev + Math.max(2, (86 - prev) * 0.16) : prev));
      }, 160);

      // Safety net so the bar never hangs if navigation is aborted
      timerRef.current = setTimeout(() => {
        stopTimers();
        setVisible(false);
        setProgress(0);
      }, 6000);
    };

    const handleMonthLoading = (e) => {
      const active = Boolean(e?.detail?.active);
      if (active) {
        stopTimers();
        setVisible(true);
        setProgress((prev) => (prev > 10 && prev < 85 ? prev : 28));
        trickleRef.current = setInterval(() => {
          setProgress((prev) => (prev < 88 ? prev + Math.max(2, (88 - prev) * 0.18) : prev));
        }, 140);
        timerRef.current = setTimeout(() => {
          stopTimers();
          setVisible(false);
          setProgress(0);
        }, 8000);
      } else {
        stopTimers();
        setProgress(100);
        timerRef.current = setTimeout(() => {
          setVisible(false);
          setProgress(0);
        }, 160);
      }
    };

    document.addEventListener('click', handleClick, true);
    window.addEventListener('global-month-loading', handleMonthLoading);
    return () => {
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener('global-month-loading', handleMonthLoading);
      stopTimers();
    };
  }, []);

  if (!visible && progress === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-[100000] h-[2.5px] pointer-events-none erp-fixed-chrome"
    >
      <div
        className="h-full bg-gradient-to-r from-[#6d4fc4] via-[#9d8bf0] to-[#34d399] shadow-[0_0_8px_rgba(139,117,215,0.65)] transition-[width,opacity] duration-150 ease-out"
        style={{
          width: `${progress}%`,
          opacity: visible ? 1 : 0,
        }}
      />
    </div>
  );
}
