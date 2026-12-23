/**
 * Shimmering skeleton blocks honoring prefers-reduced-motion.
 */
export function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`erp-shimmer rounded-lg ${className}`} />;
}

export function SkeletonKpiRow({ count = 4, className = '' }) {
  return (
    <div className={`grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 ${className}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl surface-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </div>
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-36 max-w-full" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonCardList({ count = 4, className = '' }) {
  return (
    <div className={`rounded-2xl surface-card divide-y divide-[var(--erp-border)] overflow-hidden ${className}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
            <div className="space-y-2 flex-1 min-w-0">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-8 w-20 rounded-lg shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 6, cols = 5, className = '' }) {
  return (
    <div className={`rounded-2xl surface-card overflow-hidden ${className}`}>
      <div className="px-4 py-3 border-b border-[var(--erp-border)] flex gap-4">
        {Array.from({ length: cols }).map((_, c) => (
          <Skeleton key={c} className="h-3 flex-1 max-w-[140px]" />
        ))}
      </div>
      <div className="divide-y divide-[var(--erp-border)]">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="px-4 py-3.5 flex items-center gap-4">
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton
                key={c}
                className={`h-3.5 flex-1 ${c === 0 ? 'max-w-[180px]' : 'max-w-[120px]'}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default Skeleton;
