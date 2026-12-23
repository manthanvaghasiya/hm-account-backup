import withPWAInit from '@ducanh2912/next-pwa';

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {},
  outputFileTracingIncludes: {
    '/api/agreements/[id]/pdf': [
      './public/without_background_logo.png',
      './public/icon-192.png',
      './public/templates/sale-bg.png',
      './public/templates/purchase-bg.png',
    ],
    '/api/vehicles/[id]/dossier': ['./public/without_background_logo.png', './public/icon-192.png'],
  },
  experimental: {
    agentUpgrade: 'security',
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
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
        urlPattern: /^https?:\/\/[^/]+\/(?:api|agreements|esign)(?:\/.*)?$/i,
        handler: 'NetworkOnly',
        options: {
          cacheName: 'hariram-private-network-only',
        },
      },
    ],
  },
});

export default withPWA(nextConfig);
