'use client';

import { Search, X } from 'lucide-react';

/**
 * Clean segmented filter bar combining search input, filter pills, and optional right slot.
 */
export default function FilterBar({
  searchValue = '',
  onSearchChange = null,
  searchPlaceholder = 'Search...',
  filters = [],
  activeFilter = null,
  onFilterChange = null,
  rightSlot = null,
  className = '',
}) {
  return (
    <div
      className={`rounded-2xl surface-card p-3 sm:p-4 flex flex-col gap-3 ${className}`}
    >
      <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
        {onSearchChange && (
          <div className="relative flex-1 max-w-md">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--erp-text-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-10 pl-9 pr-9 rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-sm font-medium text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] outline-none focus:border-[var(--erp-accent)] focus:ring-2 focus:ring-[var(--erp-accent-ring)] focus:bg-[var(--erp-surface)] transition-all"
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}

        {rightSlot && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {rightSlot}
          </div>
        )}
      </div>

      {filters.length > 0 && onFilterChange && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {filters.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onFilterChange(f.id)}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-[var(--erp-accent)] text-white dark:text-[#0b0f17] border-transparent shadow-2xs'
                    : 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border-[var(--erp-border)] hover:text-[var(--erp-text-primary)] hover:border-[var(--erp-border-strong)]'
                }`}
              >
                <span>{f.label}</span>
                {f.count !== undefined && (
                  <span
                    className={`num text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      active
                        ? 'bg-white/20 dark:bg-black/15'
                        : 'bg-[var(--erp-surface)] text-[var(--erp-text-muted)]'
                    }`}
                  >
                    {f.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
