import withPWAInit from '@ducanh2912/next-pwa';

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {},
  compress: true,
  poweredByHeader: false,
  outputFileTracingIncludes: {
    '/api/agreements/[id]/pdf': [
      './public/without_background_logo.png',
      './public/icon-192.png',
      './public/templates/sale-bg.png',
      './public/templates/purchase-bg.png',
    ],
    '/api/vehicles/[id]/dossier': [
      './public/without_background_logo.png',
      './public/hariram-mark.png',
      './public/icon-192.png',
    ],
  },
  experimental: {
    agentUpgrade: 'security',
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
  async headers() {
    const scriptEval = process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'";
    const cspDirectives = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${scriptEval} https://cdn.jsdelivr.net`,
      "worker-src 'self' blob: https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' blob: https://*.r2.cloudflarestorage.com https://*.leegality.com https://*.signzy.app https://cdn.jsdelivr.net https://tessdata.projectnaptha.com",
      "frame-src 'self' blob: https://*.leegality.com https://*.signzy.app",
      "object-src 'self' blob:",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; ');

    return [
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, max-age=0',
          },
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
        ],
      },
      {
        source: '/:path(icon.*|apple-icon.*|hariram-mark.*|without_background_logo.*|navbar-logo.*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=2592000, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
          {
            key: 'Content-Security-Policy',
            value: cspDirectives,
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(), geolocation=()',
          },
        ],
      },
    ];
  },
};

const withPWA = withPWAInit({
  dest: 'public',
  cacheOnFrontEndNav: false,
  aggressiveFrontEndNavCaching: false,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === 'development',
  workboxOptions: {
    disableDevLogs: true,
    runtimeCaching: [
      {
        urlPattern: /^https?:\/\/[^/]+\/(?:api|agreements|agree|esign|bill-desk|tools)(?:\/.*)?$/i,
        handler: 'NetworkOnly',
        options: {
          cacheName: 'hariram-private-network-only',
        },
      },
    ],
  },
});

export default withPWA(nextConfig);
