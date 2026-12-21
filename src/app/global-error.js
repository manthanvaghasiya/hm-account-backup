'use client';

import Image from 'next/image';

export default function GlobalError({ error, reset }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#090C15',
          color: '#F8FAFC',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: '24px',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '420px',
            backgroundColor: '#101524',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '24px',
            padding: '32px 24px',
            textAlign: 'center',
            boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
          }}
        >
          <Image
            src="/without_background_logo.png"
            alt="Hariram Motors"
            width={600}
            height={179}
            style={{ height: '32px', width: 'auto', margin: '0 auto 12px' }}
          />
          <h1 style={{ fontSize: '20px', fontWeight: 800, margin: '8px 0' }}>
            Application Error
          </h1>
          <p style={{ fontSize: '13px', color: '#94A3B8', lineHeight: 1.5, margin: '0 0 20px' }}>
            Hariram Motors Accounting encountered a critical error. Please reload to continue.
          </p>
          {error?.digest && (
            <p style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace', marginBottom: '16px' }}>
              Ref: {error.digest}
            </p>
          )}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => reset?.()}
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: '#8B75D7',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') window.location.assign('/');
              }}
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                border: '1px solid rgba(255,255,255,0.15)',
                backgroundColor: 'transparent',
                color: '#E2E8F0',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Back to Home
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
