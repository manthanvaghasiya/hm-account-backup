import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import { getSession } from "@/lib/session";
import ToastProvider from "@/components/ToastProvider";
import NetworkStatusBanner from "@/components/NetworkStatusBanner";
import { cookies } from "next/headers";
import { getEffectiveGlobalMonth } from "@/lib/monthHelper";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export const viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#080c15' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1, // Prevents iOS auto-zoom on inputs
  userScalable: false,
  viewportFit: 'cover',
};

export const metadata = {
  title: "Hariram Accounting",
  description: "Hariram Motors Accounting & Inventory Software",
  applicationName: "Hariram",
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: "Hariram",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' }
    ],
    apple: [
      { url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }
    ]
  },
};

export default async function RootLayout({ children }) {
  const session = await getSession();
  const cookieStore = await cookies();
  const { dateString: initialMonth } = getEffectiveGlobalMonth(cookieStore);
  const theme = cookieStore.get('theme')?.value || 'light';
  const initialSidebarCollapsed = cookieStore.get('sidebar_collapsed')?.value === '1';

  return (
    <html 
      lang="en" 
      className={`${geistSans.variable} ${geistMono.variable} h-full bg-slate-50 ${theme === 'dark' ? 'dark' : ''}`}
      data-theme={theme}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem('theme');
                  var isDark = stored === 'dark' || (!stored && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
                  if (isDark) {
                    document.documentElement.classList.add('dark');
                    document.documentElement.setAttribute('data-theme', 'dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                    document.documentElement.setAttribute('data-theme', 'light');
                  }
                  var meta = document.querySelector('meta[name="theme-color"]');
                  if (meta) {
                    meta.setAttribute('content', isDark ? '#080c15' : '#f8fafc');
                  }
                } catch(e) {}
              })();
            `
          }}
        />
      </head>
      <body className="flex flex-col md:flex-row h-[100dvh] md:h-screen w-full overflow-hidden text-slate-900 dark:text-slate-100 m-0 relative bg-slate-50 dark:bg-slate-950 transition-colors duration-200">
        <ToastProvider />
        <NetworkStatusBanner />
        <Sidebar session={session} initialMonth={initialMonth} initialCollapsed={initialSidebarCollapsed} />
        <div 
          className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 md:pb-0 relative scroll-smooth transition-colors duration-200 mobile-safe-main"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 20px) + 5.5rem)' }}
        >
          {children}
        </div>
      </body>
    </html>
  );
}
