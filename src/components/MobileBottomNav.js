'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { logout } from '@/actions/auth';
import GlobalMonthSelector from './GlobalMonthSelector';
import ThemeToggle from './ThemeToggle';
import {
  LayoutDashboard,
  Car,
  Receipt,
  Landmark,
  ShieldCheck,
  LogOut,
  Menu,
  ChevronRight,
  BookOpen,
  Download,
  Activity,
  FileCheck2,
  FileText,
  Wrench,
  X,
  Home,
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
  if (itemPath === '/') return pathname === '/';
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

const SHEET_GROUPS = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { name: 'Profit Dashboard', shortName: 'Profit', path: '/profit', Icon: LayoutDashboard, role: 'ADMIN' },
    ],
  },
  {
    id: 'deals',
    label: 'Showroom Deals',
    items: [
      { name: 'Agreements Hub', shortName: 'Agreements', path: '/agreements', Icon: FileCheck2, role: 'ADMIN' },
    ],
  },
  {
    id: 'finance',
    label: 'Money & Ledgers',
    items: [
      { name: 'Master Capital', shortName: 'Capital', path: '/accounts', Icon: Landmark, role: 'ADMIN' },
      { name: 'Ledger History', shortName: 'History', path: '/history', Icon: BookOpen, role: 'ADMIN' },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [
      { name: 'Admin Tools & Closing Lock', shortName: 'Tools', path: '/tools', Icon: Wrench, role: 'ADMIN' },
      { name: 'System & Cloud Health', shortName: 'Health', path: '/health', Icon: Activity, role: 'ADMIN' },
      { name: 'Export & Inspect Data', shortName: 'Export', path: '/export', Icon: Download, role: 'ADMIN' },
      { name: 'Users & Staff', shortName: 'Users', path: '/users', Icon: ShieldCheck, role: 'ADMIN' },
    ],
  },
];

/**
 * Flutter Material 3 style bottom NavigationBar + draggable "More" sheet
 * for mobile & portrait tablet (<1024px). Desktop uses Sidebar command rail.
 */
export default function MobileBottomNav({ session, initialMonth }) {
  const pathname = usePathname();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [dragY, setDragY] = useState(0);
  const dragStartRef = useRef(null);
  const sheetRef = useRef(null);

  const [globalMonth, setGlobalMonth] = useState(() => {
    const now = new Date();
    const rawMonth =
      initialMonth ||
      (typeof document !== 'undefined'
        ? document.cookie.match(/(^| )global_month=([^;]+)/)?.[2]
        : null);
    if (rawMonth) {
      const [yearStr, monthStr] = rawMonth.split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      if (!isNaN(year) && !isNaN(month)) {
        return new Date(year, month, 1);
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
    if (!isSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') setIsSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isSheetOpen]);

  const role = session?.role;
  const isAdmin = role === 'ADMIN';

  // 5 crisp Flutter Material 3 destinations matching showroom workflow
  const primaryItems = useMemo(() => {
    if (role === 'STAFF') {
      return [
        { shortName: 'Bills', path: '/bill-desk', Icon: FileText },
        { shortName: 'Expenses', path: '/expenses', Icon: Receipt },
        { shortName: 'Ledger', path: '/staff-ledger', Icon: BookOpen },
      ];
    }
    return [
      { shortName: 'Home', path: '/', Icon: Home },
      { shortName: 'Stock', path: '/inventory', Icon: Car },
      { shortName: 'Bills', path: '/bill-desk', Icon: FileText },
      { shortName: 'Ledger', path: '/expenses', Icon: Receipt },
    ];
  }, [role]);

  const visibleSheetGroups = useMemo(() => {
    return SHEET_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.role || i.role === role),
    })).filter((g) => g.items.length > 0);
  }, [role]);

  const hasSecondaryActive = visibleSheetGroups.some((g) =>
    g.items.some((i) => isRouteActive(pathname, i.path))
  );

  // Touch swipe-down-to-close on header/handle ONLY (never hijacks inner list scroll)
  const onHandleTouchStart = (e) => {
    dragStartRef.current = { y: e.touches[0].clientY, t: Date.now() };
  };
  const onHandleTouchMove = (e) => {
    if (!dragStartRef.current) return;
    const delta = e.touches[0].clientY - dragStartRef.current.y;
    if (delta > 0) setDragY(delta);
  };
  const onHandleTouchEnd = () => {
    if (!dragStartRef.current) return;
    const elapsed = Math.max(1, Date.now() - dragStartRef.current.t);
    const velocity = dragY / elapsed;
    if (dragY > 88 || velocity > 0.55) {
      setIsSheetOpen(false);
    }
    setDragY(0);
    dragStartRef.current = null;
  };

  if (
    !session ||
    pathname === '/login' ||
    pathname === '/setup' ||
    pathname === '/agree' ||
    pathname?.startsWith('/store') ||
    pathname?.startsWith('/esign/mock')
  ) {
    return null;
  }

  const userName = session?.name || 'Hariram User';
  const userInitial = userName.charAt(0).toUpperCase();
  const homePath = isAdmin ? '/' : '/expenses';

  return (
    <>
      {/* Fixed Bottom NavigationBar (Flutter Material 3 pill indicator) */}
      <div
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-[var(--erp-surface)]/92 backdrop-blur-2xl border-t border-[var(--erp-border)] shadow-[0_-4px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_-8px_28px_rgba(0,0,0,0.48)] transition-colors no-print erp-fixed-chrome"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <nav
          aria-label="Mobile Navigation"
          className="w-full h-[64px] flex items-center justify-around px-1"
        >
          {primaryItems.map((item) => {
            const Icon = item.Icon;
            const active = isRouteActive(pathname, item.path);
            return (
              <Link
                key={item.path}
                href={item.path}
                prefetch={true}
                aria-current={active ? 'page' : undefined}
                onClick={() => setIsSheetOpen(false)}
                className="flex-1 min-w-0 h-full min-h-[48px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform duration-100 select-none"
              >
                <span
                  className={`flex items-center justify-center w-14 h-8 rounded-full transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] ring-1 ring-[var(--erp-accent-border)]/70'
                      : 'text-[var(--erp-text-muted)]'
                  }`}
                >
                  <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
                </span>
                <span
                  className={`text-[10.5px] leading-tight tracking-[0.01em] truncate max-w-full px-0.5 ${
                    active
                      ? 'text-[var(--erp-accent)] font-bold'
                      : 'text-[var(--erp-text-muted)] font-medium'
                  }`}
                >
                  {item.shortName}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            aria-label="More navigation options"
            aria-expanded={isSheetOpen}
            onClick={() => setIsSheetOpen((prev) => !prev)}
            className="flex-1 min-w-0 h-full min-h-[48px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform duration-100 cursor-pointer select-none"
          >
            <span
              className={`flex items-center justify-center w-14 h-8 rounded-full transition-colors duration-150 ${
                isSheetOpen || hasSecondaryActive
                  ? 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] ring-1 ring-[var(--erp-accent-border)]/70'
                  : 'text-[var(--erp-text-muted)]'
              }`}
            >
              {role === 'STAFF' ? (
                <span className="w-5 h-5 rounded-full bg-[var(--erp-accent)] text-white dark:text-[#0b0f17] text-[10px] font-bold flex items-center justify-center">
                  {userInitial}
                </span>
              ) : (
                <Menu size={20} strokeWidth={isSheetOpen || hasSecondaryActive ? 2.4 : 1.9} />
              )}
            </span>
            <span
              className={`text-[10.5px] leading-tight tracking-[0.01em] ${
                isSheetOpen || hasSecondaryActive
                  ? 'text-[var(--erp-accent)] font-bold'
                  : 'text-[var(--erp-text-muted)] font-medium'
              }`}
            >
              More
            </span>
          </button>
        </nav>
      </div>

      {/* Draggable Flutter "More" Bottom Sheet */}
      {isSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[60] flex flex-col justify-end no-print"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 24px)' }}
        >
          <div
            className="absolute inset-0 bg-slate-950/60 dark:bg-black/75 backdrop-blur-xs erp-fade-in"
            onClick={() => setIsSheetOpen(false)}
          />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="More navigation menu"
            style={{
              maxHeight: 'calc(100dvh - env(safe-area-inset-top, 24px) - 16px)',
              transform: dragY > 0 ? `translate3d(0, ${dragY}px, 0)` : undefined,
              transition: dragY > 0 ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="relative z-10 flex flex-col rounded-t-[28px] bg-[var(--erp-canvas)] border-t border-[var(--erp-border-strong)] shadow-2xl overflow-hidden erp-sheet-up"
          >
            {/* Swipeable Obsidian Header & Handle */}
            <div
              onTouchStart={onHandleTouchStart}
              onTouchMove={onHandleTouchMove}
              onTouchEnd={onHandleTouchEnd}
              className="relative bg-gradient-to-br from-[#121728] via-[#0c101c] to-[#080b13] px-5 pt-2.5 pb-4 shrink-0 border-b border-white/[0.08] touch-none"
            >
              <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-3" />

              <div className="flex items-center justify-between gap-3 mb-3">
                <Link
                  href={homePath}
                  onClick={() => setIsSheetOpen(false)}
                  className="flex flex-col items-start gap-1"
                >
                  <Image
                    src="/without_background_logo.png"
                    alt="Hariram Motors"
                    width={600}
                    height={179}
                    priority
                    className="h-7 w-auto max-w-[152px] object-contain"
                  />
                  <span className="text-[8.5px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                    Deal Desk &amp; Accounts
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setIsSheetOpen(false)}
                  aria-label="Close menu"
                  className="w-9 h-9 rounded-full bg-white/[0.08] border border-white/[0.12] text-slate-300 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                >
                  <X size={17} />
                </button>
              </div>

              <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.05] border border-white/[0.08]">
                <div className="relative w-9 h-9 rounded-full bg-gradient-to-br from-[#8B75D7]/55 to-indigo-600/50 border border-white/[0.2] text-white flex items-center justify-center font-bold text-sm shrink-0">
                  {userInitial}
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0b0f17]" />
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

            {/* Inner Scrollable Sheet Content */}
            <div
              className="overflow-y-auto min-h-0 flex-1 overscroll-contain px-4 pt-4 flex flex-col gap-4"
              style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 24px)' }}
            >
              {visibleSheetGroups.map((group) => (
                <div key={group.id}>
                  <div className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--erp-text-muted)]">
                    {group.label}
                  </div>
                  <div className="rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden divide-y divide-[var(--erp-border)]">
                    {group.items.map((item) => {
                      const Icon = item.Icon;
                      const active = isRouteActive(pathname, item.path);
                      return (
                        <Link
                          key={item.path}
                          href={item.path}
                          prefetch={true}
                          onClick={() => setIsSheetOpen(false)}
                          className={`flex items-center gap-3 px-4 py-3.5 min-h-[52px] transition-colors active:scale-[0.99] ${
                            active
                              ? 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] font-bold'
                              : 'text-[var(--erp-text-primary)] hover:bg-[var(--erp-surface-subtle)] font-semibold'
                          }`}
                        >
                          <span
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-[var(--erp-accent)] text-white dark:text-[#0b0f17]'
                                : 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)]'
                            }`}
                          >
                            <Icon size={18} />
                          </span>
                          <span className="text-sm flex-1 truncate">{item.name}</span>
                          <ChevronRight size={16} className="opacity-45 shrink-0" />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 flex flex-col gap-3.5">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--erp-text-muted)] mb-2">
                    Display Mode
                  </div>
                  <ThemeToggle isExpanded={true} />
                </div>
                <div className="h-px bg-[var(--erp-border)]" />
                <GlobalMonthSelector
                  isExpanded={true}
                  currentDate={globalMonth}
                  onChangeMonth={handleMonthChange}
                />
              </div>

              <form action={logout}>
                <button
                  type="submit"
                  className="w-full h-12 flex items-center justify-center gap-2 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 font-bold text-sm border border-rose-200 dark:border-rose-500/30 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <LogOut size={17} />
                  <span>Sign Out</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
