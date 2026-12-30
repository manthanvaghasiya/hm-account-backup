'use client';

import toast, { Toaster, ToastBar } from 'react-hot-toast';
import { useEffect, useState } from 'react';

/**
 * Floating pill-style ToastProvider:
 * - On mobile (<1024px): anchored cleanly ABOVE MobileBottomNav (bottom-center)
 * - On desktop (>=1024px): anchored top-center with safe spacing
 * - Tap any toast to dismiss immediately (Flutter SnackBar feel)
 */
export default function ToastProvider() {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return (
    <Toaster
      position={isMobile ? 'bottom-center' : 'top-center'}
      containerStyle={
        isMobile
          ? {
              bottom: 'max(calc(env(safe-area-inset-bottom, 0px) + 78px), 84px)',
              left: 'calc(env(safe-area-inset-left, 0px) + 12px)',
              right: 'calc(env(safe-area-inset-right, 0px) + 12px)',
              zIndex: 100050,
            }
          : {
              top: 'max(calc(env(safe-area-inset-top, 0px) + 12px), 64px)',
              left: '12px',
              right: '12px',
              zIndex: 100050,
            }
      }
      toastOptions={{
        duration: 3800,
        style: {
          background: '#0f172a',
          color: '#f8fafc',
          fontWeight: '600',
          fontSize: '13px',
          lineHeight: '1.4',
          padding: '10px 14px',
          borderRadius: '999px',
          boxShadow: '0 12px 30px -6px rgba(2, 6, 23, 0.5)',
          maxWidth: 'min(520px, calc(100vw - 24px))',
          width: 'fit-content',
          boxSizing: 'border-box',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          textAlign: 'left',
          border: '1px solid rgba(167, 148, 235, 0.25)',
          cursor: 'pointer',
        },
        success: {
          iconTheme: {
            primary: '#10b981',
            secondary: '#fff',
          },
        },
        error: {
          duration: 5500,
          iconTheme: {
            primary: '#fb7185',
            secondary: '#fff',
          },
        },
      }}
    >
      {(t) => (
        <div onClick={() => toast.dismiss(t.id)} role="status" aria-live="polite">
          <ToastBar toast={t} />
        </div>
      )}
    </Toaster>
  );
}
