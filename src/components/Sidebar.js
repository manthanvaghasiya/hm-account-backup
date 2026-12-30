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
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Download,
  Activity,
  FileCheck2,
  FileText,
  Wrench,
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
      { name: 'Bill Desk', shortName: 'Bills', path: '/bill-desk', Icon: FileText },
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
    <div className="relative w-10 h-10 rounded-[13px] bg-gradient-to-br from-[#231a42] via-[#121629] to-[#0b0f17] border border-[#a794eb]/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_6px_20px_rgba(0,0,0,0.45)] flex items-center justify-center overflow-hidden p-1">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(139,117,215,0.28),transparent_70%)] pointer-events-none" />
      <Image
        src="/hariram-mark.png"
        alt="Hariram Motors"
        width={495}
        height={95}
        priority
        className="relative z-10 w-8 h-auto object-contain drop-shadow-[0_1px_6px_rgba(167,148,235,0.35)]"
      />
    </div>
  );
}

export default function Sidebar({ session, initialMonth, initialCollapsed = false }) {
  const pathname = usePathname();
  const [isDesktopExpanded, setIsDesktopExpanded] = useState(!initialCollapsed);
  const [hoveredTip, setHoveredTip] = useState(null);
  const sidebarRef = useRef(null);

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

  const role = session?.role;

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.role || item.role === role),
    })).filter((group) => group.items.length > 0);
  }, [role]);

  if (pathname === '/login' || pathname === '/setup' || pathname?.startsWith('/store')) {
    return null;
  }

  const userName = session?.name || 'Hariram User';
  const userInitial = userName.charAt(0).toUpperCase();
  const homePath = role === 'STAFF' ? '/expenses' : '/profit';
  const isAdmin = role === 'ADMIN';

  return (
    <>
      {/* Mobile & tablet navigation (<1024px) is rendered by MobileBottomNav.js */}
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
                    prefetch={true}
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
