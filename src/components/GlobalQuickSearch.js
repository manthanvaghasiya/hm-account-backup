'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Search, X, CarFront, ArrowUpRight, Loader2 } from 'lucide-react';
import { quickSearchVehicles } from '@/actions/search';

export default function GlobalQuickSearch({
  isExpanded = false,
  mobileCompact = false,
  onTooltipEnter,
  onTooltipLeave,
}) {
  const router = useRouter();
  const inputRef = useRef(null);
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await quickSearchVehicles(clean);
        if (res?.success) {
          setResults(res.results || []);
        }
      } finally {
        setIsSearching(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const inStockResults = results.filter((r) => r.status === 'IN_STOCK');
  const soldResults = results.filter((r) => r.status === 'SOLD');

  const handleSelectVehicle = (v) => {
    setIsOpen(false);
    router.push(`/inventory?vehicleId=${encodeURIComponent(v.id)}`);
  };

  return (
    <>
      {mobileCompact ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="flex flex-col items-center justify-center flex-1 pt-2 pb-1 relative group cursor-pointer gap-0.5"
          title="Quick Vehicle Search"
        >
          <div className="transition-all duration-200 flex items-center justify-center rounded-xl px-3 py-1 text-slate-500 dark:text-slate-400 group-active:scale-95 group-hover:text-[#8B75D7] dark:group-hover:text-[#C4B5FD]">
            <Search size={19} strokeWidth={2.1} />
          </div>
          <span className="text-[9.5px] font-bold tracking-[0.06em] uppercase text-slate-500 dark:text-slate-400">
            Search
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          onMouseEnter={(e) => !isExpanded && onTooltipEnter?.(e, 'Quick Search', 'Ctrl+K')}
          onMouseLeave={onTooltipLeave}
          onFocus={(e) => !isExpanded && onTooltipEnter?.(e, 'Quick Search', 'Ctrl+K')}
          onBlur={onTooltipLeave}
          aria-label="Quick Search Vehicles (Ctrl+K)"
          className={`group w-full flex items-center rounded-xl transition-all duration-200 border border-white/[0.08] bg-white/[0.035] hover:bg-white/[0.065] hover:border-[#8B75D7]/50 text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] cursor-pointer ${
            isExpanded ? 'h-9 px-2.5 justify-between gap-2' : 'h-10 px-0 justify-center'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search
              size={15}
              className="text-[#A794EB] group-hover:text-[#C4B5FD] shrink-0 transition-transform duration-200 group-hover:scale-105"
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
            className="fixed inset-0 z-[100010] bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-3 sm:pt-16"
            onClick={() => setIsOpen(false)}
          >
            <div
              className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Search Bar */}
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-slate-50/70 dark:bg-slate-950/40">
                <Search size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search reg no, car, buyer/seller name, mobile..."
                  className="flex-1 bg-transparent text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                />
                {isSearching && <Loader2 size={16} className="animate-spin text-indigo-500 shrink-0" />}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Results */}
              <div className="max-h-[65vh] overflow-y-auto p-3 space-y-4">
                {query.trim().length < 2 ? (
                  <div className="py-8 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                    Type at least 2 characters (e.g. <span className="font-bold">GJ05</span>,{' '}
                    <span className="font-bold">Swift</span>, customer name, or mobile).
                  </div>
                ) : !isSearching && results.length === 0 ? (
                  <div className="py-8 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                    No matching vehicles found for &ldquo;{query.trim()}&rdquo;.
                  </div>
                ) : (
                  <>
                    {inStockResults.length > 0 && (
                      <div>
                        <div className="px-2 pb-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          In Stock ({inStockResults.length})
                        </div>
                        <div className="space-y-1.5">
                          {inStockResults.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => handleSelectVehicle(v)}
                              className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-indigo-50/70 dark:hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                            >
                              <div className="min-w-0 flex items-center gap-2.5">
                                <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
                                  <CarFront size={16} />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                      {v.make} {v.model}{v.year ? ` (${v.year})` : ''}
                                    </span>
                                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                      {v.registration || 'UNREG'}
                                    </span>
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                      IN STOCK
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    Buy ₹{v.purchasePrice.toLocaleString('en-IN')}
                                    {v.sellerName ? ` · From ${v.sellerName}` : ''}
                                  </div>
                                </div>
                              </div>
                              <ArrowUpRight size={15} className="text-slate-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {soldResults.length > 0 && (
                      <div>
                        <div className="px-2 pb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Sold History ({soldResults.length})
                        </div>
                        <div className="space-y-1.5">
                          {soldResults.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => handleSelectVehicle(v)}
                              className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-indigo-50/70 dark:hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                            >
                              <div className="min-w-0 flex items-center gap-2.5">
                                <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 shrink-0">
                                  <CarFront size={16} />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                      {v.make} {v.model}{v.year ? ` (${v.year})` : ''}
                                    </span>
                                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                      {v.registration || 'UNREG'}
                                    </span>
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300">
                                      SOLD
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    Sale ₹{Number(v.salePrice || 0).toLocaleString('en-IN')}
                                    {v.customerName ? ` · To ${v.customerName}` : ''}
                                  </div>
                                </div>
                              </div>
                              <ArrowUpRight size={15} className="text-slate-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
