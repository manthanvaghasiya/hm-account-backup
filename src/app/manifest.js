export default function manifest() {
  return {
    name: 'Hariram Accounting & Inventory',
    short_name: 'Hariram',
    description: 'Hariram Motors Accounting & Inventory Software',
    start_url: '/login', // Always start at login, proxy redirects authenticated users
    display: 'standalone',
    background_color: '#0b0f17',
    theme_color: '#0b0f17',
    orientation: 'portrait-primary',
    icons: [
      {
        src: '/icon-192.png?v=3',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-192-maskable.png?v=3',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon-512.png?v=3',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512-maskable.png?v=3',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg?v=3',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
