'use client';

import { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Search } from 'lucide-react';
import { usePreferences, hapticTap } from '@/lib/usePreferences';
import GlobalMonthSelector from './GlobalMonthSelector';
import GlobalQuickSearch from './GlobalQuickSearch';
import ThemeToggle from './ThemeToggle';

const PAGE_META = [
  { prefix: '/profit', section: 'Overview', title: 'Profit Dashboard' },
  { prefix: '/inventory', section: 'Showroom Deals', title: 'Vehicle Khata' },
  { prefix: '/agreements', section: 'Showroom Deals', title: 'Agreements Hub' },
  { prefix: '/expenses', section: 'Showroom Deals', title: 'Daily Expenses' },
  { prefix: '/bill-desk', section: 'Showroom Deals', title: 'Bill Desk' },
  { prefix: '/accounts', section: 'Money & Ledgers', title: 'Master Capital' },
  { prefix: '/history', section: 'Money & Ledgers', title: 'Ledger History' },
  { prefix: '/staff-ledger', section: 'Money & Ledgers', title: 'My Ledger' },
  { prefix: '/users', section: 'System', title: 'Users & Staff' },
  { prefix: '/export', section: 'System', title: 'Export & Reports' },
  { prefix: '/health', section: 'System', title: 'System Health' },
  { prefix: '/tools', section: 'System', title: 'Admin Tools' },
  { prefix: '/', section: 'Overview', title: 'Dashboard' },
];

function resolvePageMeta(pathname) {
  if (!pathname) return PAGE_META[PAGE_META.length - 1];
  return (
    PAGE_META.find((m) =>
      m.prefix === '/'
        ? pathname === '/'
        : pathname === m.prefix || pathname.startsWith(`${m.prefix}/`)
    ) || PAGE_META[PAGE_META.length - 1]
  );
}

function setBrowserCookie(name, value, maxAgeSeconds) {
  if (typeof document === 'undefined') return;
  const maxAgePart = typeof maxAgeSeconds === 'number' ? `; max-age=${maxAgeSeconds}` : '';
  document.cookie = `${name}=${value}; path=/${maxAgePart}; SameSite=Lax`;
}

function clearBrowserCookie(name) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

function parseInitialMonth(initialMonth) {
  const now = new Date();
  if (initialMonth) {
    const [y, m] = String(initialMonth).split('-').map(Number);
    if (!Number.isNaN(y) && !Number.isNaN(m)) {
      return new Date(y, m, 1);
    }
  }
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export default function TopBar({ session, initialMonth }) {
  const pathname = usePathname();
  const [globalMonth, setGlobalMonth] = useState(() => parseInitialMonth(initialMonth));
  const [prefs, updatePrefs] = usePreferences();
  const isLargeText = prefs.textScale === 'large';

  const toggleTextScale = useCallback(() => {
    hapticTap(8);
    updatePrefs({ textScale: isLargeText ? 'normal' : 'large' });
  }, [isLargeText, updatePrefs]);

  useEffect(() => {
    const onMonthSync = (e) => {
      const next = e?.detail?.date;
      if (next instanceof Date && !Number.isNaN(next.getTime())) {
        setGlobalMonth(next);
      }
    };
    window.addEventListener('global-month-change', onMonthSync);
    return () => window.removeEventListener('global-month-change', onMonthSync);
  }, []);

  const handleMonthChange = useCallback((newDate) => {
    setGlobalMonth(newDate);
    const now = new Date();
    const year = newDate.getFullYear();
    const month = String(newDate.getMonth()).padStart(2, '0');
    if (year === now.getFullYear() && newDate.getMonth() === now.getMonth()) {
      setBrowserCookie('global_month', `${year}-${month}`, 86400);
      clearBrowserCookie('global_month_session');
    } else {
      setBrowserCookie('global_month_session', '1');
      setBrowserCookie('global_month', `${year}-${month}`, 86400);
    }
    window.dispatchEvent(new CustomEvent('global-month-change', { detail: { date: newDate } }));
  }, []);

  const openSearch = useCallback(() => {
    window.dispatchEvent(new CustomEvent('open-quick-search'));
  }, []);

  if (
    !session ||
    pathname === '/login' ||
    pathname === '/setup' ||
    pathname?.startsWith('/store') ||
    pathname?.startsWith('/esign/mock')
  ) {
    return null;
  }

  const meta = resolvePageMeta(pathname);
  const homePath = session?.role === 'STAFF' ? '/expenses' : '/profit';
  const isStaff = session?.role === 'STAFF';

  return (
    <header className="sticky top-0 z-20 shrink-0 pt-[env(safe-area-inset-top,0px)] bg-[var(--erp-surface)]/95 backdrop-blur-xl border-b border-[var(--erp-border)] no-print erp-fixed-chrome">
      <div className="h-14 px-3 sm:px-6 flex items-center justify-between gap-2.5">
      {/* Left: Mobile Monogram + Current Page Context */}
      <div className="flex items-center gap-2.5 min-w-0">
        <Link
          href={homePath}
          aria-label="Hariram Motors Home"
          className="lg:hidden h-9 px-2.5 rounded-xl bg-gradient-to-br from-[#1d1736] via-[#121629] to-[#0b0f17] border border-[#a794eb]/30 flex items-center justify-center shrink-0 shadow-xs active:scale-95 transition-transform"
        >
          <Image
            src="/without_background_logo.png"
            alt="Hariram Motors"
            width={600}
            height={179}
            priority
            className="h-[21px] w-auto object-contain"
          />
        </Link>

        <div className="flex items-center gap-2 min-w-0">
          <span className="hidden sm:inline text-xs font-medium text-[var(--erp-text-muted)] truncate">
            {meta.section}
          </span>
          <span className="hidden sm:inline text-[var(--erp-border-strong)] select-none">/</span>
          <span className="text-[12.5px] sm:text-sm font-semibold text-[var(--erp-text-primary)] tracking-[-0.01em] truncate">
            {meta.title}
          </span>
        </div>
      </div>

      {/* Right: Command Search + Month Pill + Theme Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        {!isStaff && (
          <>
            {/* Desktop Command Palette Button */}
            <button
              type="button"
              onClick={openSearch}
              aria-label="Open quick search (Ctrl+K)"
              className="hidden md:flex items-center justify-between gap-3 h-9 px-3 w-52 lg:w-64 rounded-xl bg-[var(--erp-surface-subtle)] hover:bg-[var(--erp-surface)] border border-[var(--erp-border)] hover:border-[var(--erp-accent-border)] text-[var(--erp-text-muted)] transition-all cursor-pointer group"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Search size={14} className="text-[var(--erp-accent)] shrink-0" />
                <span className="text-xs font-medium truncate group-hover:text-[var(--erp-text-primary)] transition-colors">
                  Search cars, buyers...
                </span>
              </span>
              <kbd className="num text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[var(--erp-text-muted)] shrink-0">
                Ctrl K
              </kbd>
            </button>

            {/* Mobile Search Trigger */}
            <button
              type="button"
              onClick={openSearch}
              aria-label="Search vehicles"
              className="md:hidden w-11 h-11 rounded-xl flex items-center justify-center bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-secondary)] hover:text-[var(--erp-accent)] active:scale-95 transition-transform cursor-pointer"
            >
              <Search size={17} />
            </button>
          </>
        )}

        <div className="hidden lg:block">
          <GlobalMonthSelector
            variant="topbar"
            isExpanded={true}
            currentDate={globalMonth}
            onChangeMonth={handleMonthChange}
          />
        </div>

        <button
          type="button"
          onClick={toggleTextScale}
          aria-pressed={isLargeText}
          aria-label={isLargeText ? 'Switch to normal text size' : 'Switch to larger text size'}
          title={isLargeText ? 'Text size: Large (tap for Normal)' : 'Text size: Normal (tap for Large)'}
          className={`w-11 h-11 md:w-8 md:h-8 rounded-xl md:rounded-lg flex items-center justify-center border text-[11px] font-black tracking-tight transition-all active:scale-95 cursor-pointer shrink-0 ${
            isLargeText
              ? 'bg-[var(--erp-accent-soft)] border-[var(--erp-accent-border)] text-[var(--erp-accent)]'
              : 'bg-[var(--erp-surface-subtle)] border-[var(--erp-border)] text-[var(--erp-text-secondary)] hover:text-[var(--erp-text-primary)]'
          }`}
        >
          {isLargeText ? 'A+' : 'A'}
        </button>

        <ThemeToggle compact={true} className="!w-11 !h-11 md:!w-8 md:!h-8 !rounded-xl md:!rounded-lg" />
      </div>
      </div>

      {/* Single global command-palette listener mounted on ALL viewports (mobile, tablet & desktop) */}
      {!isStaff && <GlobalQuickSearch headless={true} />}
    </header>
  );
}
