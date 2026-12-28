'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { logout } from '@/actions/auth';
import GlobalMonthSelector from './GlobalMonthSelector';
import ThemeToggle from './ThemeToggle';
import {
  Search,
  LayoutDashboard,
  Car,
  Receipt,
  Landmark,
  ShieldCheck,
  LogOut,
  Menu,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Download,
  Activity,
  FileCheck2,
  Wrench,
  X,
} from 'lucide-react';

function setBrowserCookie(name, value, maxAgeSeconds) {
  if (typeof document === 'undefined') return;
  const maxAgePart = typeof maxAgeSeconds === 'number' ? `; max-age=${maxAgeSeconds}` : '';
  document.cookie = `${name}=${value}; path=/${maxAgePart}; SameSite=Lax`;
}

function clearBrowserCookie(name) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

function isRouteActive(pathname, itemPath) {
  if (!pathname) return false;
  return pathname === itemPath || (itemPath !== '/' && pathname.startsWith(`${itemPath}/`));
}

const NAV_GROUPS = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { name: 'Profit Dashboard', shortName: 'Home', path: '/profit', Icon: LayoutDashboard, role: 'ADMIN' },
    ],
  },
  {
    id: 'deals',
    label: 'Showroom Deals',
    items: [
      { name: 'Vehicle Khata', shortName: 'Inventory', path: '/inventory', Icon: Car, role: 'ADMIN' },
      { name: 'Daily Expenses', shortName: 'Expenses', path: '/expenses', Icon: Receipt },
      { name: 'Agreements Hub', shortName: 'Agreements', path: '/agreements', Icon: FileCheck2, role: 'ADMIN' },
    ],
  },
  {
    id: 'finance',
    label: 'Money & Ledgers',
    items: [
      { name: 'Ledger History', shortName: 'Ledger', path: '/history', Icon: BookOpen, role: 'ADMIN' },
      { name: 'Ledger', shortName: 'Ledger', path: '/staff-ledger', Icon: BookOpen, role: 'STAFF' },
      { name: 'Master Capital', shortName: 'Capital', path: '/accounts', Icon: Landmark, role: 'ADMIN' },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [
      { name: 'Users & Staff', shortName: 'Users', path: '/users', Icon: ShieldCheck, role: 'ADMIN' },
      { name: 'Export & Reports', title: 'Export & Inspect Data', shortName: 'Export', path: '/export', Icon: Download, role: 'ADMIN' },
      { name: 'System Health', title: 'System & Cloud Health', shortName: 'Health', path: '/health', Icon: Activity, role: 'ADMIN' },
      { name: 'Admin Tools', title: 'Admin Tools & Closing Lock', shortName: 'Tools', path: '/tools', Icon: Wrench, role: 'ADMIN' },
    ],
  },
];

function HariramMonogram() {
  return (
    <div className="relative w-10 h-10 rounded-[13px] bg-gradient-to-br from-[#1B2136] via-[#111626] to-[#0A0D18] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_6px_20px_rgba(0,0,0,0.45)] flex flex-col items-center justify-center overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(139,117,215,0.28),transparent_65%)] pointer-events-none" />
      {/* Minimal roofline echoing Hariram Motors logo */}
      <svg
        width="26"
        height="8"
        viewBox="0 0 26 8"
        fill="none"
        className="relative z-10 mb-[1px] opacity-90"
        aria-hidden="true"
      >
        <path
          d="M1 6.2C5.2 5.4 7.8 1.5 12.6 1.5C16.2 1.5 18.8 4.4 25 6.4"
          stroke="url(#hmChrome)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="hmChrome" x1="1" y1="6" x2="25" y2="6" gradientUnits="userSpaceOnUse">
            <stop stopColor="#CBD5E1" />
            <stop offset="0.55" stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#8B75D7" />
          </linearGradient>
        </defs>
      </svg>
      <span className="relative z-10 text-[12px] font-black tracking-[-0.04em] leading-none">
        <span className="text-slate-100">H</span>
        <span className="text-[#A794EB]">M</span>
      </span>
    </div>
  );
}

export default function Sidebar({ session, initialMonth, initialCollapsed = false }) {
  const pathname = usePathname();
  const [isDesktopExpanded, setIsDesktopExpanded] = useState(!initialCollapsed);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [hoveredTip, setHoveredTip] = useState(null);
  const sidebarRef = useRef(null);
  const mobileSheetRef = useRef(null);

  const toggleDesktopSidebar = useCallback(() => {
    setHoveredTip(null);
    setIsDesktopExpanded((prev) => {
      const next = !prev;
      setBrowserCookie('sidebar_collapsed', next ? '0' : '1', 60 * 60 * 24 * 365);
      return next;
    });
  }, []);

  const handleTooltipEnter = useCallback(
    (event, label, sublabel) => {
      if (isDesktopExpanded || !sidebarRef.current || !event?.currentTarget) return;
      const railRect = sidebarRef.current.getBoundingClientRect();
      const targetRect = event.currentTarget.getBoundingClientRect();
      setHoveredTip({
        label,
        sublabel: sublabel || '',
        top: targetRect.top - railRect.top + targetRect.height / 2,
      });
    },
    [isDesktopExpanded]
  );

  const handleTooltipLeave = useCallback(() => {
    setHoveredTip(null);
  }, []);

  const [globalMonth, setGlobalMonth] = useState(() => {
    const now = new Date();
    const rawMonth =
      initialMonth ||
      (typeof document !== 'undefined'
        ? document.cookie.match(/(^| )global_month=([^;]+)/)?.[2]
        : null);
    const hasSessionOverride =
      typeof document !== 'undefined' &&
      Boolean(document.cookie.match(/(^| )global_month_session=([^;]+)/)?.[2]);

    if (rawMonth) {
      const [yearStr, monthStr] = rawMonth.split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      if (!isNaN(year) && !isNaN(month)) {
        if (year === now.getFullYear() && month === now.getMonth()) {
          return new Date(year, month, 1);
        }
        if (hasSessionOverride) {
          return new Date(year, month, 1);
        }
      }
    }
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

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

  useEffect(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const year = globalMonth.getFullYear();
    const month = String(globalMonth.getMonth()).padStart(2, '0');

    if (year === currentYear && globalMonth.getMonth() === currentMonth) {
      setBrowserCookie('global_month', `${year}-${month}`, 86400);
      clearBrowserCookie('global_month_session');
    }
  }, [globalMonth]);

  useEffect(() => {
    function handleOutsideMobileSheet(event) {
      if (mobileSheetRef.current && !mobileSheetRef.current.contains(event.target)) {
        setIsMobileSheetOpen(false);
      }
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') setIsMobileSheetOpen(false);
    };
    if (isMobileSheetOpen) {
      document.addEventListener('mousedown', handleOutsideMobileSheet);
      window.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideMobileSheet);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isMobileSheetOpen]);

  const role = session?.role;

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.role || item.role === role),
    })).filter((group) => group.items.length > 0);
  }, [role]);

  const flatAllowedItems = useMemo(() => {
    return visibleGroups.flatMap((group) => group.items);
  }, [visibleGroups]);

  const mobilePrimaryItems = useMemo(() => {
    if (role === 'STAFF') {
      return [
        { name: 'Expenses', shortName: 'Expenses', path: '/expenses', Icon: Receipt },
        { name: 'Ledger', shortName: 'Ledger', path: '/staff-ledger', Icon: BookOpen },
      ];
    }
    // Max 5 bottom-nav slots: Ledger, Inventory, Expenses, Capital, More
    const adminPrimaryOrder = ['/history', '/inventory', '/expenses', '/accounts'];
    return adminPrimaryOrder
      .map((path) => flatAllowedItems.find((item) => item.path === path))
      .filter(Boolean);
  }, [role, flatAllowedItems]);

  const mobileSheetGroups = useMemo(() => {
    const primaryPaths = new Set(mobilePrimaryItems.map((i) => i.path));
    return visibleGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => !primaryPaths.has(item.path)),
      }))
      .filter((group) => group.items.length > 0);
  }, [visibleGroups, mobilePrimaryItems]);

  if (pathname === '/login' || pathname === '/setup' || pathname?.startsWith('/store')) {
    return null;
  }

  const userName = session?.name || 'Hariram User';
  const userInitial = userName.charAt(0).toUpperCase();
  const homePath = role === 'STAFF' ? '/expenses' : '/profit';
  const isAdmin = role === 'ADMIN';
  const hasSecondaryMobileActive = mobileSheetGroups.some((group) =>
    group.items.some((item) => isRouteActive(pathname, item.path))
  );

  return (
    <>
      {/* =====================================================================
          MOBILE & TABLET BOTTOM NAVIGATION BAR (<1024px, max 5 thumb-friendly items)
      ====================================================================== */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 w-full pointer-events-auto bg-[var(--erp-surface)]/92 backdrop-blur-2xl border-t border-[var(--erp-border)] shadow-[0_-6px_24px_rgba(15,23,42,0.06)] dark:shadow-[0_-10px_32px_rgba(0,0,0,0.5)] transition-colors">
        <nav
          aria-label="Mobile Navigation"
          className="w-full flex justify-around items-center px-1 pt-1 pb-safe"
        >
          {mobilePrimaryItems.map((item) => {
            const Icon = item.Icon;
            const active = isRouteActive(pathname, item.path);
            return (
              <Link
                key={item.path}
                href={item.path}
                onClick={() => setIsMobileSheetOpen(false)}
                className="flex flex-col items-center justify-center flex-1 min-w-0 py-1 relative group cursor-pointer gap-0.5"
              >
                {active && (
                  <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-b-full bg-[var(--erp-accent)]" />
                )}
                <div
                  className={`transition-all duration-150 flex items-center justify-center rounded-xl px-2.5 py-1 ${
                    active
                      ? 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)]'
                      : 'text-[var(--erp-text-muted)] group-active:scale-95'
                  }`}
                >
                  <Icon size={19} strokeWidth={active ? 2.25 : 1.9} />
                </div>
                <span
                  className={`text-[10px] tracking-[0.01em] truncate max-w-full px-0.5 transition-colors duration-150 ${
                    active
                      ? 'text-[var(--erp-accent)] font-semibold'
                      : 'text-[var(--erp-text-muted)] font-medium'
                  }`}
                >
                  {item.shortName || item.name}
                </span>
              </Link>
            );
          })}

          {role === 'STAFF' ? (
            <button
              type="button"
              aria-label="More navigation options"
              aria-expanded={isMobileSheetOpen}
              onClick={() => setIsMobileSheetOpen((prev) => !prev)}
              className="flex flex-col items-center justify-center flex-1 min-w-0 py-1 relative group cursor-pointer gap-0.5"
            >
              {isMobileSheetOpen && (
                <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-b-full bg-[var(--erp-accent)]" />
              )}
              <div
                className={`transition-all duration-150 flex items-center justify-center rounded-xl px-2.5 py-1 ${
                  isMobileSheetOpen ? 'bg-[var(--erp-accent-soft)]' : 'group-active:scale-95'
                }`}
              >
                <div className="w-[20px] h-[20px] rounded-full bg-[var(--erp-accent)] flex items-center justify-center text-[10px] font-bold text-white dark:text-[#0b0f17]">
                  {userInitial}
                </div>
              </div>
              <span
                className={`text-[10px] tracking-[0.01em] ${
                  isMobileSheetOpen ? 'text-[var(--erp-accent)] font-semibold' : 'text-[var(--erp-text-muted)] font-medium'
                }`}
              >
                More
              </span>
            </button>
          ) : (
            <button
              type="button"
              aria-label="More navigation options"
              aria-expanded={isMobileSheetOpen}
              onClick={() => setIsMobileSheetOpen((prev) => !prev)}
              className="flex flex-col items-center justify-center flex-1 min-w-0 py-1 relative group cursor-pointer gap-0.5"
            >
              {(isMobileSheetOpen || hasSecondaryMobileActive) && (
                <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-b-full bg-[var(--erp-accent)]" />
              )}
              <div
                className={`transition-all duration-150 flex items-center justify-center rounded-xl px-2.5 py-1 ${
                  isMobileSheetOpen || hasSecondaryMobileActive
                    ? 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)]'
                    : 'text-[var(--erp-text-muted)] group-active:scale-95'
                }`}
              >
                <Menu size={19} strokeWidth={2} />
              </div>
              <span
                className={`text-[10px] tracking-[0.01em] ${
                  isMobileSheetOpen || hasSecondaryMobileActive
                    ? 'text-[var(--erp-accent)] font-semibold'
                    : 'text-[var(--erp-text-muted)] font-medium'
                }`}
              >
                More
              </span>
            </button>
          )}
        </nav>
      </div>

      {/* =====================================================================
          MOBILE 'MORE' SHEET (Obsidian Brand Banner + Grouped Cards)
      ====================================================================== */}
      {isMobileSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[60] flex flex-col justify-end mobile-sheet-wrapper"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 32px)' }}
        >
          <div
            className="absolute inset-0 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm transition-opacity"
            onClick={() => setIsMobileSheetOpen(false)}
          />
          <div
            ref={mobileSheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="More navigation menu"
            className="bg-slate-50 dark:bg-[#0D111D] rounded-t-[2rem] relative z-50 animate-in slide-in-from-bottom-full duration-300 shadow-2xl border-t border-slate-200/80 dark:border-white/[0.1] text-slate-800 dark:text-slate-200 flex flex-col overflow-hidden"
            style={{
              maxHeight: 'calc(100dvh - env(safe-area-inset-top, 44px) - 24px)',
            }}
          >
            {/* Always-Dark Obsidian Brand Banner so metallic silver logo always pops */}
            <div className="relative bg-gradient-to-br from-[#0F1424] via-[#0B0F1A] to-[#080A12] px-5 pt-3 pb-4 shrink-0 overflow-hidden border-b border-white/[0.08]">
              <div className="absolute -top-12 -left-10 w-48 h-48 rounded-full bg-[#8B75D7]/20 blur-3xl pointer-events-none" />
              <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-3.5" />

              <div className="relative z-10 flex items-center justify-between mb-3.5">
                <Link
                  href={homePath}
                  onClick={() => setIsMobileSheetOpen(false)}
                  className="flex flex-col items-start gap-1"
                >
                  <Image
                    src="/without_background_logo.png"
                    alt="Hariram Motors"
                    width={600}
                    height={179}
                    priority
                    className="h-7 w-auto max-w-[148px] object-contain drop-shadow-[0_2px_10px_rgba(139,117,215,0.28)]"
                  />
                  <span className="text-[8.5px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                    Deal Desk &amp; Accounts
                  </span>
                </Link>

                <button
                  type="button"
                  onClick={() => setIsMobileSheetOpen(false)}
                  aria-label="Close Menu"
                  className="w-8 h-8 rounded-full bg-white/[0.08] border border-white/[0.12] text-slate-300 flex items-center justify-center hover:bg-white/[0.15] hover:text-white transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="relative z-10 flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.05] border border-white/[0.08]">
                <div className="relative w-9 h-9 rounded-full bg-gradient-to-br from-[#8B75D7]/45 to-indigo-600/45 border border-white/[0.18] text-white flex items-center justify-center font-bold text-sm shrink-0">
                  {userInitial}
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0D111D]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-white text-sm leading-tight truncate">{userName}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`inline-flex items-center px-1.5 py-[1px] rounded text-[9px] font-bold uppercase tracking-[0.14em] border ${
                        isAdmin
                          ? 'bg-[#8B75D7]/20 text-[#C4B5FD] border-[#8B75D7]/35'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {role || 'USER'}
                    </span>
                    <span className="text-[10px] text-slate-400">Online</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div
              className="overflow-y-auto min-h-0 flex-1 px-4 pt-4 flex flex-col gap-4"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.75rem)' }}
            >
              {mobileSheetGroups.map((group) => (
                <div key={group.id}>
                  <div className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                    {group.label}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {group.items.map((item) => {
                      const Icon = item.Icon;
                      const active = isRouteActive(pathname, item.path);
                      return (
                        <Link
                          key={item.path}
                          href={item.path}
                          onClick={() => setIsMobileSheetOpen(false)}
                          className={`flex items-center gap-3 px-3.5 py-3 rounded-2xl font-semibold transition-all active:scale-[0.99] border ${
                            active
                              ? 'bg-[#8B75D7]/10 dark:bg-[#8B75D7]/18 border-[#8B75D7]/35 text-[#5D43B5] dark:text-[#DDD6FE] shadow-xs'
                              : 'bg-white dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.07] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div
                            className={`p-2 rounded-xl border ${
                              active
                                ? 'bg-[#8B75D7]/15 dark:bg-[#8B75D7]/25 border-[#8B75D7]/30 text-[#6F55C9] dark:text-[#C4B5FD]'
                                : 'bg-slate-100 dark:bg-white/[0.06] border-slate-200/70 dark:border-white/[0.08] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Icon size={17} />
                          </div>
                          <span className="text-sm flex-1">{item.title || item.name}</span>
                          <ChevronRight
                            size={15}
                            className={active ? 'text-[#8B75D7] dark:text-[#C4B5FD]' : 'text-slate-400 dark:text-slate-600'}
                          />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="p-3.5 rounded-2xl bg-white dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07] flex flex-col gap-3.5">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 mb-2 px-1">
                    Display Mode
                  </div>
                  <ThemeToggle isExpanded={true} />
                </div>

                <div className="h-px bg-slate-200/80 dark:bg-white/[0.07]" />

                <GlobalMonthSelector
                  isExpanded={true}
                  currentDate={globalMonth}
                  onChangeMonth={handleMonthChange}
                />
              </div>

              <form action={logout}>
                <button
                  type="submit"
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-sm transition-all active:scale-[0.98] border border-rose-200 dark:border-rose-500/25 cursor-pointer"
                >
                  <LogOut size={17} />
                  <span>Sign Out</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          DESKTOP FLOATING OBSIDIAN COMMAND RAIL (>=1024px)
      ====================================================================== */}
      <aside
        ref={sidebarRef}
        onMouseLeave={handleTooltipLeave}
        aria-label="Primary Navigation"
        className={`hidden lg:flex flex-col relative shrink-0 my-2.5 ml-2.5 h-[calc(100%-1.25rem)] rounded-[20px] bg-gradient-to-b from-[#0E1220] via-[#0A0E18] to-[#080B13] text-slate-300 border border-white/[0.08] shadow-[0_18px_46px_-18px_rgba(2,6,23,0.55),inset_0_1px_0_rgba(255,255,255,0.07)] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-30 ${
          isDesktopExpanded ? 'w-[248px]' : 'w-[74px]'
        }`}
      >
        {/* Ambient Brand Lighting Layer (clipped independently so edge toggle & tooltips stay unclipped) */}
        <div className="absolute inset-0 rounded-[22px] overflow-hidden pointer-events-none">
          <div className="absolute -top-16 -left-16 w-56 h-56 rounded-full bg-[#8B75D7]/[0.16] blur-[64px]" />
          <div className="absolute top-1/3 -right-20 w-44 h-44 rounded-full bg-indigo-600/[0.09] blur-[70px]" />
          <div className="absolute -bottom-16 left-1/2 -translate-x-1/2 w-56 h-40 rounded-full bg-[#E5B53A]/[0.05] blur-[60px]" />
          <div className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#A794EB]/45 to-transparent" />
        </div>

        {/* Floating Tactile Collapse / Expand Handle */}
        <button
          type="button"
          onClick={toggleDesktopSidebar}
          aria-expanded={isDesktopExpanded}
          aria-label={isDesktopExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
          title={isDesktopExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
          className="hidden lg:flex items-center justify-center w-6 h-6 rounded-full absolute top-[34px] -right-3 z-40 bg-[#121728] border border-white/[0.16] text-slate-400 hover:text-white hover:border-[#8B75D7]/70 hover:bg-[#192038] hover:shadow-[0_0_14px_rgba(139,117,215,0.45)] shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B75D7]"
        >
          {isDesktopExpanded ? <ChevronLeft size={13} strokeWidth={2.5} /> : <ChevronRight size={13} strokeWidth={2.5} />}
        </button>

        {/* Brand Header */}
        <div
          className={`relative z-10 shrink-0 pt-4 pb-3 ${
            isDesktopExpanded ? 'px-5' : 'px-0 flex justify-center'
          }`}
        >
          {isDesktopExpanded ? (
            <Link href={homePath} className="group/brand flex flex-col items-start gap-1.5 w-fit focus:outline-none">
              <Image
                src="/without_background_logo.png"
                alt="Hariram Motors"
                width={600}
                height={179}
                priority
                className="h-[34px] w-auto max-w-[168px] object-contain drop-shadow-[0_2px_12px_rgba(139,117,215,0.28)] transition-transform duration-200 group-hover/brand:scale-[1.02]"
              />
              <div className="flex items-center gap-1.5 pl-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#A794EB] shadow-[0_0_8px_rgba(167,148,235,0.9)]" />
                <span className="text-[9.5px] font-semibold uppercase tracking-[0.22em] text-slate-400/90 leading-none">
                  Deal Desk &amp; Accounts
                </span>
              </div>
            </Link>
          ) : (
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              onMouseEnter={(e) => handleTooltipEnter(e, 'Hariram Motors', 'Click to expand')}
              onMouseLeave={handleTooltipLeave}
              onFocus={(e) => handleTooltipEnter(e, 'Hariram Motors', 'Click to expand')}
              onBlur={handleTooltipLeave}
              aria-label="Expand Hariram Motors sidebar"
              className="cursor-pointer transition-transform duration-200 hover:scale-105 focus:outline-none"
            >
              <HariramMonogram />
            </button>
          )}
        </div>

        {/* Hairline Gradient Divider */}
        <div className="relative z-10 mx-4 h-px bg-gradient-to-r from-transparent via-white/[0.1] to-transparent mb-2.5 shrink-0" />

        {/* Quick Search Trigger (opens single global palette mounted in TopBar) */}
        {role !== 'STAFF' && (
          <div className={`relative z-10 shrink-0 mb-2.5 ${isDesktopExpanded ? 'px-3.5' : 'px-3'}`}>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-quick-search'))}
              onMouseEnter={(e) => !isDesktopExpanded && handleTooltipEnter(e, 'Quick Search', 'Ctrl+K')}
              onMouseLeave={handleTooltipLeave}
              onFocus={(e) => !isDesktopExpanded && handleTooltipEnter(e, 'Quick Search', 'Ctrl+K')}
              onBlur={handleTooltipLeave}
              aria-label="Quick Search Vehicles (Ctrl+K)"
              className={`group w-full flex items-center rounded-xl transition-all duration-200 border border-white/[0.08] bg-white/[0.035] hover:bg-white/[0.07] hover:border-[#9d8bf0]/45 text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] cursor-pointer ${
                isDesktopExpanded ? 'h-9 px-2.5 justify-between gap-2' : 'h-9 px-0 justify-center'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Search
                  size={14}
                  className="text-[#a794eb] group-hover:text-[#c4b5fd] shrink-0 transition-transform duration-200"
                />
                {isDesktopExpanded && (
                  <span className="text-[12px] font-medium text-slate-400 group-hover:text-slate-200 whitespace-nowrap truncate transition-colors">
                    Quick search...
                  </span>
                )}
              </div>
              {isDesktopExpanded && (
                <kbd className="text-[9.5px] font-mono font-semibold px-1.5 py-[2px] rounded-md bg-white/[0.06] text-slate-400 border border-white/[0.1] shrink-0 tracking-tight">
                  Ctrl K
                </kbd>
              )}
            </button>
          </div>
        )}

        {/* Grouped Navigation Rail */}
        <nav
          onScroll={handleTooltipLeave}
          className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] flex flex-col gap-2.5"
        >
          {visibleGroups.map((group, groupIdx) => (
            <div key={group.id} className="flex flex-col gap-0.5">
              {isDesktopExpanded ? (
                <div className="px-2.5 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-slate-500/90 select-none">
                  {group.label}
                </div>
              ) : (
                groupIdx > 0 && (
                  <div className="mx-2 my-1.5 h-px bg-gradient-to-r from-transparent via-white/[0.1] to-transparent" />
                )
              )}

              {group.items.map((item) => {
                const Icon = item.Icon;
                const active = isRouteActive(pathname, item.path);
                const fullLabel = item.title || item.name;
                return (
                  <Link
                    key={item.path}
                    href={item.path}
                    onMouseEnter={(e) => handleTooltipEnter(e, fullLabel, active ? 'Active' : group.label)}
                    onMouseLeave={handleTooltipLeave}
                    onFocus={(e) => handleTooltipEnter(e, fullLabel, active ? 'Active' : group.label)}
                    onBlur={handleTooltipLeave}
                    aria-current={active ? 'page' : undefined}
                    className={`group relative flex items-center rounded-xl transition-all duration-200 border ${
                      isDesktopExpanded ? 'h-[35px] px-2.5 gap-2.5 justify-start' : 'h-9 px-0 justify-center'
                    } ${
                      active
                        ? 'bg-gradient-to-r from-[#8B75D7]/[0.2] via-[#8B75D7]/[0.09] to-transparent border-[#8B75D7]/[0.32] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]'
                        : 'border-transparent text-slate-400 hover:bg-white/[0.045] hover:text-slate-100 hover:border-white/[0.05]'
                    }`}
                  >
                    {/* Glowing Left Active Bar */}
                    {active && (
                      <span className="absolute -left-[1px] top-1/2 -translate-y-1/2 w-[3px] h-[20px] rounded-r-full bg-gradient-to-b from-[#C4B5FD] via-[#8B75D7] to-[#6366F1] shadow-[0_0_12px_rgba(139,117,215,0.9)]" />
                    )}

                    <Icon
                      size={17}
                      strokeWidth={active ? 2.25 : 1.9}
                      className={`shrink-0 transition-all duration-200 ${
                        active
                          ? 'text-[#C4B5FD] drop-shadow-[0_0_8px_rgba(167,148,235,0.65)]'
                          : 'text-slate-400 group-hover:text-slate-100 group-hover:scale-105'
                      }`}
                    />

                    {isDesktopExpanded && (
                      <>
                        <span
                          className={`text-[13px] truncate flex-1 tracking-[-0.005em] ${
                            active ? 'font-semibold text-white' : 'font-medium'
                          }`}
                        >
                          {item.name}
                        </span>
                        {active ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#A794EB] shadow-[0_0_8px_rgba(167,148,235,0.9)] shrink-0" />
                        ) : (
                          <ChevronRight
                            size={13}
                            className="text-slate-600 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 shrink-0"
                          />
                        )}
                      </>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Compact Bottom Dock: Inline Month Bar + Unified Profile / Theme / Sign Out */}
        <div className="relative z-10 shrink-0 mt-auto pt-2 px-2.5 pb-2.5 border-t border-white/[0.07] bg-black/20 rounded-b-[22px] flex flex-col gap-1.5">
          <GlobalMonthSelector
            isExpanded={isDesktopExpanded}
            currentDate={globalMonth}
            onChangeMonth={handleMonthChange}
            variant="sidebar"
            onTooltipEnter={handleTooltipEnter}
            onTooltipLeave={handleTooltipLeave}
          />

          {!isDesktopExpanded && (
            <ThemeToggle
              isExpanded={false}
              variant="sidebar"
              onTooltipEnter={handleTooltipEnter}
              onTooltipLeave={handleTooltipLeave}
            />
          )}

          {/* Compact User Identity + Theme + Sign Out Row */}
          <div
            className={`rounded-xl bg-white/[0.035] border border-white/[0.07] transition-all duration-200 ${
              isDesktopExpanded ? 'px-2 py-1.5 flex items-center gap-2' : 'p-1.5 flex flex-col items-center gap-1.5'
            }`}
          >
            <div
              onMouseEnter={(e) =>
                handleTooltipEnter(e, userName, `${role || 'USER'} · Online`)
              }
              onMouseLeave={handleTooltipLeave}
              className="relative w-7 h-7 rounded-full bg-gradient-to-br from-[#8B75D7]/45 via-indigo-500/35 to-slate-800 border border-white/[0.18] text-white font-bold text-[11px] flex items-center justify-center shrink-0 shadow-inner select-none"
            >
              {userInitial}
              <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#0B0E18]" />
            </div>

            {isDesktopExpanded && (
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-semibold text-slate-100 truncate leading-tight">
                  {userName}
                </div>
                <div
                  className={`text-[8.5px] font-bold uppercase tracking-[0.14em] leading-tight mt-0.5 ${
                    isAdmin ? 'text-[#C4B5FD]' : 'text-emerald-300'
                  }`}
                >
                  {role || 'USER'}
                </div>
              </div>
            )}

            <div className={isDesktopExpanded ? 'flex items-center gap-1 shrink-0' : 'w-full'}>
              {isDesktopExpanded && (
                <ThemeToggle
                  compact={true}
                  variant="sidebar"
                  onTooltipEnter={handleTooltipEnter}
                  onTooltipLeave={handleTooltipLeave}
                />
              )}

              <form action={logout} className={isDesktopExpanded ? 'shrink-0' : 'w-full'}>
                <button
                  type="submit"
                  onMouseEnter={(e) => handleTooltipEnter(e, 'Sign Out', 'End session')}
                  onMouseLeave={handleTooltipLeave}
                  onFocus={(e) => handleTooltipEnter(e, 'Sign Out', 'End session')}
                  onBlur={handleTooltipLeave}
                  aria-label="Sign Out"
                  title={isDesktopExpanded ? 'Sign Out' : undefined}
                  className={`flex items-center justify-center rounded-lg border border-transparent text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 hover:border-rose-500/30 transition-all duration-200 cursor-pointer ${
                    isDesktopExpanded ? 'w-7 h-7' : 'w-full h-7'
                  }`}
                >
                  <LogOut size={14} />
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Unclipped Floating Tooltip for Collapsed Rail */}
        {!isDesktopExpanded && hoveredTip && (
          <div
            role="tooltip"
            style={{ top: `${hoveredTip.top}px` }}
            className="pointer-events-none absolute left-[calc(100%+12px)] -translate-y-1/2 z-50 px-3 py-1.5 rounded-xl bg-[#121728]/95 backdrop-blur-xl border border-white/[0.14] shadow-[0_12px_32px_rgba(0,0,0,0.55)] whitespace-nowrap animate-in fade-in duration-100"
          >
            <span className="absolute -left-[5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-[#121728] border-l border-b border-white/[0.14]" />
            <div className="text-[12px] font-semibold text-white leading-tight">
              {hoveredTip.label}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
