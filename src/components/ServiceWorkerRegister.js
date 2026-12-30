'use client';

import { useEffect } from 'react';
import toast from 'react-hot-toast';

/**
 * Registers our self-owned, Turbopack-safe Service Worker (`public/sw.js`).
 * Uses `updateViaCache: 'none'` so deploys always pull fresh SW code immediately
 * and shows a subtle tap-to-update toast when a newer version is ready.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') return;

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const promptUpdate = (worker) => {
      if (!worker) return;
      toast(
        (t) => (
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold">New version ready</span>
            <button
              type="button"
              onClick={() => {
                toast.dismiss(t.id);
                worker.postMessage({ type: 'SKIP_WAITING' });
              }}
              className="px-2.5 py-1 rounded-lg bg-[#6d4fc4] text-white font-bold cursor-pointer"
            >
              Tap to update
            </button>
          </div>
        ),
        { id: 'sw-update', duration: 15000 }
      );
    };

    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) {
          promptUpdate(reg.waiting);
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              promptUpdate(installing);
            }
          });
        });
      })
      .catch(() => {
        // Silent failure in unsupported WebViews / private mode
      });

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  return null;
}
