'use client';

import { Toaster } from 'react-hot-toast';

export default function ToastProvider() {
  return (
    <Toaster
      position="top-center"
      containerStyle={{
        top: 'max(calc(env(safe-area-inset-top, 0px) + 12px), 64px)',
        left: 'calc(env(safe-area-inset-left, 0px) + 12px)',
        right: 'calc(env(safe-area-inset-right, 0px) + 12px)',
        zIndex: 99999,
      }}
      toastOptions={{
        duration: 4000,
        style: {
          background: '#1e293b',
          color: '#fff',
          fontWeight: '600',
          fontSize: '13.5px',
          lineHeight: '1.45',
          padding: '12px 16px',
          borderRadius: '12px',
          boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.35)',
          maxWidth: 'min(560px, calc(100vw - 24px))',
          width: 'fit-content',
          boxSizing: 'border-box',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          textAlign: 'left',
          border: '1px solid rgba(255,255,255,0.08)',
        },
        success: {
          iconTheme: {
            primary: '#10b981',
            secondary: '#fff',
          },
        },
        error: {
          duration: 6000,
          iconTheme: {
            primary: '#ef4444',
            secondary: '#fff',
          },
        },
      }}
    />
  );
}
