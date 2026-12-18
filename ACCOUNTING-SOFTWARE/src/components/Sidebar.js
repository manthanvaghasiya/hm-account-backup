'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { logout } from '@/actions/auth';
import GlobalMonthSelector from './GlobalMonthSelector';
import DownloadDataButton from './DownloadDataButton';
import ThemeToggle from './ThemeToggle';
import GlobalQuickSearch from './GlobalQuickSearch';
import {
  LayoutDashboard,
  Car,
  Receipt,
  Landmark,
  Users,
  ShieldCheck,
  LogOut,
  Menu,
  ChevronRight,
  BookOpen,
  Download,
  Activity,
  X
} from 'lucide-react';

export default function Sidebar({ session, initialMonth }) {
  const pathname = usePathname();
  const [isExpanded, setIsExpanded] = useState(false);
  const sidebarRef = useRef(null);
  const mobileSheetRef = useRef(null);

  const handleMonthChange = (newDate) => {
    setGlobalMonth(newDate);
    const year = newDate.getFullYear();
    const month = String(newDate.getMonth()).padStart(2, '0');
    if (typeof document !== 'undefined') {
      document.cookie = `global_month_session=1; path=/; SameSite=Lax`;
      document.cookie = `global_month=${year}-${month}; path=/; max-age=86400; SameSite=Lax`;
    }
  };

  const [globalMonth, setGlobalMonth] = useState(() => {
    const now = new Date();
    const rawMonth = initialMonth || (typeof document !== 'undefined' ? document.cookie.match(/(^| )global_month=([^;]+)/)?.[2] : null);
    const hasSessionOverride = typeof document !== 'undefined' && Boolean(document.cookie.match(/(^| )global_month_session=([^;]+)/)?.[2]);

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

  useEffect(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const year = globalMonth.getFullYear();
    const month = String(globalMonth.getMonth()).padStart(2, '0');

    if (year === currentYear && globalMonth.getMonth() === currentMonth) {
      document.cookie = `global_month=${year}-${month}; path=/; max-age=86400; SameSite=Lax`;
      document.cookie = `global_month_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    }
  }, [globalMonth]);

  const navItems = [
    { name: 'Daily Expenses', path: '/expenses', icon: <Receipt size={20} /> },
    { name: 'Vehicle Khata', path: '/inventory', icon: <Car size={20} />, role: 'ADMIN' },
    { name: 'Ledger History', path: '/history', icon: <BookOpen size={20} />, role: 'ADMIN' },
    { name: 'Ledger', path: '/staff-ledger', icon: <BookOpen size={20} />, role: 'STAFF' },
    { name: 'Master Capital', path: '/accounts', icon: <Landmark size={20} />, role: 'ADMIN' },
    { name: 'Profit Dashboard', path: '/profit', icon: <LayoutDashboard size={20} />, role: 'ADMIN' },
    { name: 'Users & Staff', path: '/users', icon: <ShieldCheck size={20} />, role: 'ADMIN' },
    { name: 'Export & Inspect Data', path: '/export', icon: <Download size={20} />, role: 'ADMIN' },
    { name: 'System & Cloud Health', path: '/health', icon: <Activity size={20} />, role: 'ADMIN' },
  ];


  useEffect(() => {
    function handleClickOutside(event) {
      const clickedOutsideSidebar = sidebarRef.current && !sidebarRef.current.contains(event.target);
      const clickedOutsideMobileSheet = !mobileSheetRef.current || !mobileSheetRef.current.contains(event.target);

      if (clickedOutsideSidebar && clickedOutsideMobileSheet) {
        setIsExpanded(false);
      }
    }
    if (isExpanded) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExpanded]);

  if (pathname === '/login' || pathname === '/setup' || pathname.startsWith('/store')) {
    return null;
  }

  const allowedNavItems = navItems.filter(item => !item.role || item.role === session?.role);

  return (
    <>
      {/* Mobile Bottom Navigation (Edge-to-Edge Docked with Safe Area) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 w-full pointer-events-auto bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border-t border-slate-200/90 dark:border-slate-800/90 shadow-[0_-4px_25px_rgba(0,0,0,0.06)] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.5)] transition-colors">
        {session?.role === 'STAFF' ? (
          <nav
            className="w-full flex justify-around items-center px-2 pt-2.5"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
          >
            {[
              { name: 'Daily', path: '/expenses', icon: <Receipt size={20} strokeWidth={2.2} /> },
              { name: 'Ledger', path: '/staff-ledger', icon: <BookOpen size={20} strokeWidth={2.2} /> }
            ].map(item => {
              const isActive = pathname === item.path;
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  onClick={() => setIsExpanded(false)}
                  className="flex flex-col items-center justify-center flex-1 py-1 relative group cursor-pointer gap-0.5"
                >
                  <div className={`transition-all duration-200 flex items-center justify-center rounded-xl px-3.5 py-1 ${isActive
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-extrabold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}>
                    {item.icon}
                  </div>
                  <span className={`text-[10px] font-bold tracking-wider uppercase transition-colors duration-200 ${isActive ? 'text-indigo-600 dark:text-indigo-400 font-extrabold' : 'text-slate-500 dark:text-slate-400'
                    }`}>
                    {item.name}
                  </span>
                </Link>
              );
            })}

            {/* Profile Button for Staff */}
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="flex flex-col items-center justify-center flex-1 py-1 relative group cursor-pointer gap-0.5"
            >
              <div className={`transition-all duration-200 flex items-center justify-center rounded-xl px-3.5 py-1 ${isExpanded
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-extrabold shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}>
                <div className="w-[20px] h-[20px] rounded-full bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-700 dark:text-slate-300">
                  {session?.name ? session.name.charAt(0).toUpperCase() : 'U'}
                </div>
              </div>
              <span className={`text-[10px] font-bold tracking-wider uppercase transition-colors duration-200 ${isExpanded ? 'text-indigo-600 dark:text-indigo-400 font-extrabold' : 'text-slate-500 dark:text-slate-400'
                }`}>
                Profile
              </span>
            </button>
          </nav>
        ) : (
          <nav
            className="w-full flex justify-around items-center px-1 pt-2.5"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
          >
            {allowedNavItems.slice(0, 4).map((item) => {
              const isActive = pathname === item.path;
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  onClick={() => setIsExpanded(false)}
                  className="flex flex-col items-center justify-center flex-1 py-1 relative group cursor-pointer gap-0.5"
                >
                  <div className={`transition-all duration-200 flex items-center justify-center rounded-xl px-3 py-1 ${isActive
                    ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 font-extrabold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}>
                    {item.icon}
                  </div>
                  <span className={`text-[10px] font-bold tracking-wider uppercase transition-colors duration-200 ${isActive ? 'text-indigo-600 dark:text-indigo-400 font-extrabold' : 'text-slate-500 dark:text-slate-400'
                    }`}>
                    {item.name.split(' ')[0]}
                  </span>
                </Link>
              );
            })}

            <GlobalQuickSearch mobileCompact={true} />

            {/* 'More' Button for Mobile */}
            {allowedNavItems.length > 4 && (() => {
              const isMoreActive = isExpanded || allowedNavItems.slice(4).some(item => pathname === item.path);
              return (
                <button
                  type="button"
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="flex flex-col items-center justify-center flex-1 py-1 relative group cursor-pointer gap-0.5"
                >
                  <div className={`transition-all duration-200 flex items-center justify-center rounded-xl px-3 py-1 ${isMoreActive
                    ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 font-extrabold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}>
                    <Menu size={20} />
                  </div>
                  <span className={`text-[10px] font-bold tracking-wider uppercase transition-colors duration-200 ${isMoreActive ? 'text-indigo-600 dark:text-indigo-400 font-extrabold' : 'text-slate-500 dark:text-slate-400'
                    }`}>
                    More
                  </span>
                </button>
              );
            })()}
          </nav>
        )}
      </div>

      {/* Mobile 'More' Sheet */}
      {isExpanded && (
        <div 
          className="md:hidden fixed inset-0 z-[60] flex flex-col justify-end mobile-sheet-wrapper"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 32px)' }}
        >
          <div className="absolute inset-0 bg-slate-950/50 dark:bg-slate-950/80 backdrop-blur-sm transition-opacity" onClick={() => setIsExpanded(false)} />
          <div 
            ref={mobileSheetRef} 
            className="bg-white dark:bg-slate-950 rounded-t-[2.25rem] relative z-50 animate-in slide-in-from-bottom-full duration-300 shadow-2xl border-t border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 flex flex-col overflow-hidden"
            style={{ 
              maxHeight: 'calc(100dvh - env(safe-area-inset-top, 44px) - 32px)'
            }}
          >
            {/* Dedicated Non-Scrolling Sticky Top Header (Pinned safely below notch & status bar) */}
            <div className="px-6 pt-3.5 pb-3 border-b border-slate-100 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md shrink-0">
              <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 shrink-0"></div>
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-slate-900 border border-indigo-100 dark:border-slate-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black text-sm shadow-xs">
                    {session?.name ? session.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 dark:text-white text-sm m-0 leading-tight">{session?.name || 'Hariram User'}</h3>
                    <p className="text-[10px] uppercase tracking-widest text-slate-500 dark:text-slate-400 font-bold m-0 mt-0.5">{session?.role}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Scrollable Sheet Content (Items scroll underneath the pinned header) */}
            <div 
              className="overflow-y-auto min-h-0 flex-1 px-5 pt-3.5 flex flex-col gap-2.5"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.75rem)' }}
            >
              {navItems.filter(item => !item.role || item.role === session?.role).slice(session?.role === 'STAFF' ? 2 : 4).map((item) => (
                <Link
                  key={item.path}
                  href={item.path}
                  onClick={() => setIsExpanded(false)}
                  className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/80 shadow-xs hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-bold transition-all active:scale-[0.98]"
                >
                  <div className="p-2 bg-indigo-50 dark:bg-indigo-500/10 rounded-xl text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-transparent">
                    {item.icon}
                  </div>
                  <span className="text-sm">{item.name}</span>
                  <ChevronRight size={16} className="ml-auto text-slate-400 dark:text-slate-600" />
                </Link>
              ))}

              <div className="h-px bg-slate-200 dark:bg-slate-800 my-1 mx-1"></div>

              {/* Display Mode (Light / Dark) */}
              <div className="px-1 py-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Display Mode</div>
                <ThemeToggle isExpanded={true} />
              </div>

              <div className="h-px bg-slate-200 dark:bg-slate-800 my-1 mx-1"></div>

              <GlobalMonthSelector isExpanded={true} currentDate={globalMonth} onChangeMonth={handleMonthChange} />

              <form action={logout} className="mt-1">
                <button type="submit" className="w-full flex items-center gap-3.5 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold transition-all active:scale-[0.98] border border-rose-200 dark:border-rose-500/20">
                  <div className="p-2 bg-rose-100 dark:bg-transparent rounded-xl text-rose-600 dark:text-rose-400">
                    <LogOut size={18} />
                  </div>
                  <span className="text-sm">Sign Out</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside
        ref={sidebarRef}
        className={`
            hidden md:flex flex-col bg-[#0A0F1C] text-slate-400 border border-slate-800/60 rounded-[1.5rem] shadow-[0_8px_30px_rgb(0,0,0,0.12)] flex-shrink-0 transition-all duration-300 ease-in-out h-full relative group/sidebar
            ${isExpanded ? 'w-[260px] px-4 py-5' : 'w-[88px] px-3 py-5'}
          `}
      >
        <div
          className="flex items-center justify-center w-full mb-6 pb-6 border-b border-slate-800/60 cursor-pointer"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          {isExpanded ? (
            <div className="w-[180px] h-[40px] relative transition-opacity duration-300 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center shadow-lg shadow-indigo-600/20 border border-indigo-400/30 flex-shrink-0">
                <Car size={20} className="text-white" />
              </div>
              <div className="flex flex-col justify-center mt-1">
                <span className="font-black text-[1.15rem] leading-none tracking-tight text-white uppercase">
                  Hariram<span className="text-indigo-400 ml-0.5">Cars</span>
                </span>
                <span className="font-bold text-[0.55rem] leading-none tracking-[0.2em] text-slate-500 uppercase mt-1">
                  Inventory System
                </span>
              </div>
            </div>
          ) : (
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center shadow-lg shadow-indigo-600/20 border border-indigo-400/30">
              <Car size={22} className="text-white" />
            </div>
          )}
        </div>

        <div className="mb-3">
          <GlobalQuickSearch isExpanded={isExpanded} />
        </div>

        <nav className="flex-1 flex flex-col gap-1 overflow-y-auto overflow-x-hidden pb-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {navItems.filter(item => !item.role || item.role === session?.role).map((item) => {
            const isActive = pathname === item.path;
            return (
              <Link
                key={item.path}
                href={item.path}
                title={item.name}
                className={`group flex items-center gap-3 py-2.5 rounded-xl font-medium transition-all duration-200 ${isExpanded ? 'px-3 justify-start' : 'px-0 justify-center'
                  } ${isActive
                    ? 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shadow-[inset_0px_1px_1px_rgba(255,255,255,0.05)]'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
                  }`}
              >
                <div className={`${isActive ? 'text-indigo-400 drop-shadow-[0_0_8px_rgba(99,102,241,0.5)]' : 'text-slate-400 group-hover:text-slate-200'} transition-all`}>
                  {item.icon}
                </div>
                <span className={`whitespace-nowrap text-sm flex-1 transition-opacity duration-200 ${!isExpanded ? 'opacity-0 w-0 hidden' : 'opacity-100'}`}>
                  {item.name}
                </span>
                {isExpanded && isActive && <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.8)]"></div>}
              </Link>
            );
          })}
        </nav>

        <div className="mt-2 mb-3">
          <GlobalMonthSelector isExpanded={isExpanded} currentDate={globalMonth} onChangeMonth={handleMonthChange} />
        </div>

        {/* User Info / Settings Footer */}
        <div className="mt-auto pt-3 border-t border-slate-800/60 bg-[#0A0F1C]/80 backdrop-blur-sm -mx-4 px-4 -mb-5 pb-5 rounded-b-[1.5rem]">
          <div className={`flex items-center gap-3 mb-3 ${isExpanded ? 'px-1 justify-start' : 'justify-center'}`}>
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-slate-800 border border-slate-700 text-indigo-400 font-bold flex-shrink-0 text-sm shadow-inner">
              {session?.name ? session.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className={`overflow-hidden flex-1 ${!isExpanded ? 'hidden' : ''}`}>
              <div className="text-sm font-bold text-slate-200 truncate">{session?.name}</div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">{session?.role}</div>
            </div>
          </div>

          {/* Display Mode (Light / Dark) */}
          <div className="mb-2.5">
            <ThemeToggle isExpanded={isExpanded} />
          </div>

          <form action={logout}>
            <button
              type="submit"
              title="Logout"
              className={`w-full flex items-center justify-center gap-2 text-slate-400 bg-slate-900/50 border border-slate-800/80 p-3 rounded-xl font-medium hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/30 transition-all text-sm shadow-sm ${isExpanded ? '' : 'aspect-square'}`}
            >
              <LogOut size={18} className="flex-shrink-0" />
              <span className={`${!isExpanded ? 'hidden' : ''} font-bold tracking-wide`}>Sign Out</span>
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
