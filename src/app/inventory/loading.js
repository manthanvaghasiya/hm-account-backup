export default function Loading() {
  return (
    <div className="w-full max-w-7xl mx-auto px-2.5 py-3 sm:p-6 lg:p-8 flex flex-col gap-3.5 sm:gap-6">
      {/* Header skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl erp-shimmer shrink-0" />
          <div className="flex flex-col gap-2">
            <div className="h-6 w-40 rounded-lg erp-shimmer" />
            <div className="h-3.5 w-56 max-w-[65vw] rounded-md erp-shimmer" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 w-full sm:w-auto sm:flex">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-11 sm:w-24 rounded-xl erp-shimmer" />
          ))}
        </div>
      </div>

      {/* 2x2 Mobile / 4-col Desktop KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-[20px] sm:rounded-2xl surface-card p-3.5 sm:p-5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="h-3 w-16 rounded erp-shimmer" />
              <div className="w-7 h-7 rounded-xl erp-shimmer shrink-0" />
            </div>
            <div className="h-6 w-24 rounded-md erp-shimmer" />
            <div className="h-3 w-28 rounded erp-shimmer" />
          </div>
        ))}
      </div>

      {/* Stock container skeleton matching Flutter-style mobile cards */}
      <div className="rounded-2xl surface-card overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[var(--erp-border)] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg erp-shimmer" />
          <div className="space-y-1.5">
            <div className="h-4 w-32 rounded erp-shimmer" />
            <div className="h-3 w-24 rounded erp-shimmer" />
          </div>
        </div>
        <div className="p-3 border-b border-[var(--erp-border)] flex flex-col gap-2.5">
          <div className="h-10 w-full rounded-xl erp-shimmer" />
          <div className="flex items-center gap-1.5 overflow-hidden">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-8 w-20 rounded-lg erp-shimmer shrink-0" />
            ))}
          </div>
        </div>
        <div className="p-2.5 sm:p-4 flex flex-col gap-2.5 bg-[var(--erp-canvas)]/50">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-[20px] surface-card p-3.5 pl-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-40 rounded erp-shimmer" />
                  <div className="h-4 w-24 rounded erp-shimmer" />
                </div>
                <div className="space-y-1.5 flex flex-col items-end">
                  <div className="h-5 w-20 rounded erp-shimmer" />
                  <div className="h-2.5 w-12 rounded erp-shimmer" />
                </div>
              </div>
              <div className="h-1.5 w-full rounded-full erp-shimmer" />
              <div className="flex items-center gap-2">
                <div className="h-10 flex-1 rounded-xl erp-shimmer" />
                <div className="h-10 w-20 rounded-xl erp-shimmer" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
