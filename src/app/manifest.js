export default function manifest() {
  return {
    name: 'Hariram Accounting & Inventory',
    short_name: 'Hariram',
    description: 'Hariram Motors Accounting & Inventory Software',
    start_url: '/login', // Always start at login, proxy redirects authenticated users
    display: 'standalone',
    background_color: '#f6f7f9',
    theme_color: '#6d4fc4',
    orientation: 'portrait-primary',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
