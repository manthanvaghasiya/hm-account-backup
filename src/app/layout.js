import { Suspense } from "react";
import { Plus_Jakarta_Sans, Geist_Mono } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import MobileBottomNav from "@/components/MobileBottomNav";
import TopBar from "@/components/TopBar";
import RouteProgressBar from "@/components/RouteProgressBar";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import { getSession } from "@/lib/session";
import ToastProvider from "@/components/ToastProvider";
import NetworkStatusBanner from "@/components/NetworkStatusBanner";
import { cookies } from "next/headers";
import { getEffectiveGlobalMonth } from "@/lib/monthHelper";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  preload: false,
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export const viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f7f9' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0f17' },
  ],
  width: 'device-width',
  initialScale: 1,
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
      { url: '/icon-192.png?v=3', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png?v=3', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg?v=3', type: 'image/svg+xml' }
    ],
    apple: [
      { url: '/apple-icon.png?v=3', sizes: '180x180', type: 'image/png' }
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
      className={`${plusJakarta.variable} ${geistMono.variable} lg:h-full bg-[#f6f7f9] ${theme === 'dark' ? 'dark' : ''}`}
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
                    meta.setAttribute('content', isDark ? '#0b0f17' : '#f6f7f9');
                  }
                  if (localStorage.getItem('hm_text_scale') === 'large') {
                    document.documentElement.setAttribute('data-text-scale', 'large');
                  }
                } catch(e) {}
              })();
            `
          }}
        />
      </head>
      <body className="flex flex-col lg:flex-row min-h-[100svh] lg:h-screen w-full max-w-full overflow-x-clip lg:overflow-hidden text-[var(--erp-text-primary)] m-0 relative bg-[var(--erp-canvas)] transition-colors duration-200">
        <Suspense fallback={null}>
          <RouteProgressBar />
        </Suspense>
        <ServiceWorkerRegister />
        <ToastProvider />
        <NetworkStatusBanner />
        <Sidebar session={session} initialMonth={initialMonth} initialCollapsed={initialSidebarCollapsed} />
        <MobileBottomNav session={session} initialMonth={initialMonth} />
        <div 
          className="flex-1 w-full max-w-full min-w-0 flex flex-col overflow-x-clip lg:overflow-y-auto bg-[var(--erp-canvas)] pb-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] lg:pb-0 relative scroll-smooth transition-colors duration-200 mobile-safe-main"
        >
          <TopBar session={session} initialMonth={initialMonth} />
          <div className="flex-1 min-w-0">
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
