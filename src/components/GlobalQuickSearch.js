'use client';

import { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  Search,
  X,
  CarFront,
  ArrowUpRight,
  Loader2,
  Receipt,
  FileCheck2,
  Landmark,
  LayoutDashboard,
  BookOpen,
  Download,
  Activity,
  CornerDownLeft,
  Clock,
} from 'lucide-react';
import { quickSearchVehicles } from '@/actions/search';
import { usePreferences, recordRecentVehicle, hapticTap } from '@/lib/usePreferences';

const QUICK_LINKS = [
  { label: 'Profit Dashboard', hint: 'Overview', href: '/profit', Icon: LayoutDashboard },
  { label: 'Vehicle Khata', hint: 'Stock & Sold', href: '/inventory', Icon: CarFront },
  { label: 'Agreements Hub', hint: 'e-Sign & PDFs', href: '/agreements', Icon: FileCheck2 },
  { label: 'Daily Expenses', hint: 'Rojmel', href: '/expenses', Icon: Receipt },
  { label: 'Master Capital', hint: 'Accounts', href: '/accounts', Icon: Landmark },
  { label: 'Ledger History', hint: 'Transactions', href: '/history', Icon: BookOpen },
  { label: 'Export & Reports', hint: 'CA / CSV', href: '/export', Icon: Download },
  { label: 'System Health', hint: 'Cloud & DB', href: '/health', Icon: Activity },
];

export default function GlobalQuickSearch({
  isExpanded = false,
  mobileCompact = false,
  headless = false,
  onTooltipEnter,
  onTooltipLeave,
}) {
  const router = useRouter();
  const inputRef = useRef(null);
  const mounted = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);
  const [prefs] = usePreferences();
  const recentVehicles = useMemo(() => prefs.recentVehicles || [], [prefs.recentVehicles]);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const openPalette = useCallback(() => {
    setActiveIndex(0);
    setIsOpen(true);
  }, []);

  const closePalette = useCallback(() => {
    setIsOpen(false);
    setQuery('');
    setResults([]);
    setIsSearching(false);
    setActiveIndex(0);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => {
          if (prev) {
            setQuery('');
            setResults([]);
            setIsSearching(false);
            setActiveIndex(0);
            return false;
          }
          setActiveIndex(0);
          return true;
        });
      } else if (e.key === 'Escape' && isOpen) {
        closePalette();
      }
    };
    const onExternalOpen = () => openPalette();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('open-quick-search', onExternalOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('open-quick-search', onExternalOpen);
    };
  }, [isOpen, openPalette, closePalette]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(focusTimer);
  }, [isOpen]);

  const handleQueryChange = useCallback((nextValue) => {
    setQuery(nextValue);
    setActiveIndex(0);
    if (nextValue.trim().length < 2) {
      setResults([]);
      setIsSearching(false);
    } else {
      setIsSearching(true);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const clean = query.trim();
    if (clean.length < 2) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await quickSearchVehicles(clean);
        if (!cancelled && res?.success) {
          setResults(res.results || []);
          setActiveIndex(0);
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  const inStockResults = useMemo(
    () => results.filter((r) => r.status === 'IN_STOCK'),
    [results]
  );
  const soldResults = useMemo(
    () => results.filter((r) => r.status === 'SOLD'),
    [results]
  );

  const isEmptyQuery = query.trim().length < 2;

  const flatItems = useMemo(() => {
    if (isEmptyQuery) {
      return [
        ...recentVehicles.map((v) => ({ kind: 'vehicle', ...v })),
        ...QUICK_LINKS.map((item) => ({ kind: 'link', ...item })),
      ];
    }
    return [
      ...inStockResults.map((v) => ({ kind: 'vehicle', ...v })),
      ...soldResults.map((v) => ({ kind: 'vehicle', ...v })),
    ];
  }, [isEmptyQuery, recentVehicles, inStockResults, soldResults]);

  const handleActivate = useCallback(
    (item) => {
      if (!item) return;
      hapticTap(8);
      closePalette();
      if (item.kind === 'link') {
        router.push(item.href);
      } else {
        recordRecentVehicle(item);
        router.push(`/inventory?vehicleId=${encodeURIComponent(item.id)}`);
      }
    },
    [router, closePalette]
  );

  const handleInputKeyDown = (e) => {
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleActivate(flatItems[activeIndex] || flatItems[0]);
    }
  };

  return (
    <>
      {headless ? null : mobileCompact ? (
        <button
          type="button"
          onClick={openPalette}
          className="flex flex-col items-center justify-center flex-1 pt-2 pb-1 relative group cursor-pointer gap-0.5"
          title="Quick Vehicle Search"
        >
          <div className="transition-all duration-200 flex items-center justify-center rounded-xl px-3 py-1 text-[var(--erp-text-muted)] group-active:scale-95 group-hover:text-[var(--erp-accent)]">
            <Search size={19} strokeWidth={2} />
          </div>
          <span className="text-[10px] font-semibold tracking-[0.04em] text-[var(--erp-text-muted)]">
            Search
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={openPalette}
          onMouseEnter={(e) => !isExpanded && onTooltipEnter?.(e, 'Quick Search', 'Ctrl+K')}
          onMouseLeave={onTooltipLeave}
          onFocus={(e) => !isExpanded && onTooltipEnter?.(e, 'Quick Search', 'Ctrl+K')}
          onBlur={onTooltipLeave}
          aria-label="Quick Search Vehicles (Ctrl+K)"
          className={`group w-full flex items-center rounded-xl transition-all duration-200 border border-white/[0.08] bg-white/[0.035] hover:bg-white/[0.07] hover:border-[#9d8bf0]/45 text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] cursor-pointer ${
            isExpanded ? 'h-9 px-2.5 justify-between gap-2' : 'h-9 px-0 justify-center'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search
              size={14}
              className="text-[#a794eb] group-hover:text-[#c4b5fd] shrink-0 transition-transform duration-200"
            />
            {isExpanded && (
              <span className="text-[12px] font-medium text-slate-400 group-hover:text-slate-200 whitespace-nowrap truncate transition-colors">
                Quick search...
              </span>
            )}
          </div>
          {isExpanded && (
            <kbd className="text-[9.5px] font-mono font-semibold px-1.5 py-[2px] rounded-md bg-white/[0.06] text-slate-400 border border-white/[0.1] shrink-0 tracking-tight">
              Ctrl K
            </kbd>
          )}
        </button>
      )}

      {mounted &&
        isOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100010] bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-3 pt-12 sm:pt-20"
            onClick={closePalette}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Command search"
              className="w-full max-w-xl surface-elevated rounded-2xl overflow-hidden fade-in-up"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Search Bar */}
              <div className="px-4 py-3 border-b border-[var(--erp-border)] flex items-center gap-3">
                <Search size={17} className="text-[var(--erp-accent)] shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  aria-label="Search pages and vehicles"
                  value={query}
                  onChange={(e) => handleQueryChange(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Jump to page, or search reg no, car, buyer, mobile..."
                  className="flex-1 bg-transparent text-sm font-medium text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] outline-none !border-0 !bg-transparent !min-h-0 !p-0"
                />
                {isSearching && (
                  <Loader2 size={15} className="animate-spin text-[var(--erp-accent)] shrink-0" />
                )}
                <button
                  type="button"
                  onClick={closePalette}
                  aria-label="Close search"
                  className="p-1.5 rounded-lg text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] hover:bg-[var(--erp-surface-subtle)] transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Body */}
              <div className="max-h-[60vh] overflow-y-auto p-2.5 space-y-3">
                {isEmptyQuery ? (
                  <div className="space-y-3">
                    {recentVehicles.length > 0 && (
                      <div>
                        <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--erp-text-muted)] flex items-center gap-1.5">
                          <Clock size={11} />
                          Recent Cars
                        </div>
                        <div className="flex flex-col gap-1">
                          {recentVehicles.map((v, idx) => (
                            <button
                              key={`recent-${v.id}`}
                              type="button"
                              onClick={() => handleActivate({ kind: 'vehicle', ...v })}
                              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                                activeIndex === idx
                                  ? 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)]'
                                  : 'hover:bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CarFront size={15} className="text-[var(--erp-accent)] shrink-0" />
                                <span className="text-xs font-semibold truncate">
                                  {v.make} {v.model}{v.year ? ` (${v.year})` : ''}
                                </span>
                              </div>
                              <span className="num text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[var(--erp-text-secondary)] shrink-0">
                                {v.registration || 'UNREG'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                    <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--erp-text-muted)]">
                      Quick Navigation
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {QUICK_LINKS.map((item, idx) => {
                        const Icon = item.Icon;
                        const flatIdx = recentVehicles.length + idx;
                        const isActive = activeIndex === flatIdx;
                        return (
                          <button
                            key={item.href}
                            type="button"
                            onMouseEnter={() => setActiveIndex(flatIdx)}
                            onClick={() => handleActivate({ kind: 'link', ...item })}
                            className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2.5 transition-colors cursor-pointer border ${
                              isActive
                                ? 'bg-[var(--erp-accent-soft)] border-[var(--erp-accent-border)] text-[var(--erp-text-primary)]'
                                : 'border-transparent hover:bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                size={15}
                                className={
                                  isActive ? 'text-[var(--erp-accent)] shrink-0' : 'text-[var(--erp-text-muted)] shrink-0'
                                }
                              />
                              <span className="text-[13px] font-semibold truncate">{item.label}</span>
                            </span>
                            <span className="text-[10px] font-medium text-[var(--erp-text-muted)] shrink-0">
                              {item.hint}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    </div>
                  </div>
                ) : !isSearching && results.length === 0 ? (
                  <div className="py-10 text-center text-xs font-medium text-[var(--erp-text-muted)]">
                    No matching vehicles found for &ldquo;{query.trim()}&rdquo;.
                  </div>
                ) : (
                  <>
                    {inStockResults.length > 0 && (
                      <div>
                        <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--erp-success)]">
                          In Stock ({inStockResults.length})
                        </div>
                        <div className="space-y-1">
                          {inStockResults.map((v, idx) => {
                            const isActive = activeIndex === idx;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onMouseEnter={() => setActiveIndex(idx)}
                                onClick={() => handleActivate({ kind: 'vehicle', ...v })}
                                className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                                  isActive
                                    ? 'bg-[var(--erp-accent-soft)] border-[var(--erp-accent-border)]'
                                    : 'border-transparent hover:bg-[var(--erp-surface-subtle)]'
                                }`}
                              >
                                <div className="min-w-0 flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-[var(--erp-success-soft)] border border-[var(--erp-success-border)] text-[var(--erp-success)] flex items-center justify-center shrink-0">
                                    <CarFront size={15} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[13px] font-semibold text-[var(--erp-text-primary)] truncate">
                                        {v.make} {v.model}
                                        {v.year ? ` (${v.year})` : ''}
                                      </span>
                                      <span className="num text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border border-[var(--erp-border)]">
                                        {v.registration || 'UNREG'}
                                      </span>
                                    </div>
                                    <div className="num text-[11px] text-[var(--erp-text-muted)] truncate mt-0.5">
                                      Buy ₹{Number(v.purchasePrice || 0).toLocaleString('en-IN')}
                                      {v.sellerName ? ` · From ${v.sellerName}` : ''}
                                    </div>
                                  </div>
                                </div>
                                <ArrowUpRight size={14} className="text-[var(--erp-text-muted)] shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {soldResults.length > 0 && (
                      <div>
                        <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--erp-text-muted)]">
                          Sold Vehicles ({soldResults.length})
                        </div>
                        <div className="space-y-1">
                          {soldResults.map((v, idx) => {
                            const flatIdx = inStockResults.length + idx;
                            const isActive = activeIndex === flatIdx;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onMouseEnter={() => setActiveIndex(flatIdx)}
                                onClick={() => handleActivate({ kind: 'vehicle', ...v })}
                                className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                                  isActive
                                    ? 'bg-[var(--erp-accent-soft)] border-[var(--erp-accent-border)]'
                                    : 'border-transparent hover:bg-[var(--erp-surface-subtle)]'
                                }`}
                              >
                                <div className="min-w-0 flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-muted)] flex items-center justify-center shrink-0">
                                    <CarFront size={15} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[13px] font-semibold text-[var(--erp-text-primary)] truncate">
                                        {v.make} {v.model}
                                        {v.year ? ` (${v.year})` : ''}
                                      </span>
                                      <span className="num text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border border-[var(--erp-border)]">
                                        {v.registration || 'UNREG'}
                                      </span>
                                    </div>
                                    <div className="num text-[11px] text-[var(--erp-text-muted)] truncate mt-0.5">
                                      Sale ₹{Number(v.salePrice || 0).toLocaleString('en-IN')}
                                      {v.customerName ? ` · To ${v.customerName}` : ''}
                                    </div>
                                  </div>
                                </div>
                                <ArrowUpRight size={14} className="text-[var(--erp-text-muted)] shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Keyboard Hint Footer */}
              <div className="px-4 py-2 border-t border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/60 flex items-center justify-between text-[11px] text-[var(--erp-text-muted)]">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <kbd className="px-1 py-0.2 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[10px] font-mono">↑↓</kbd>
                    Navigate
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <kbd className="px-1 py-0.2 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[10px] font-mono inline-flex items-center">
                      <CornerDownLeft size={10} />
                    </kbd>
                    Open
                  </span>
                </div>
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.2 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[10px] font-mono">Esc</kbd>
                  Close
                </span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
