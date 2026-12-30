import { Skeleton, SkeletonCardList } from '@/components/ui/Skeleton';

export default function BillDeskLoading() {
  return (
    <div className="w-full max-w-5xl mx-auto p-3 sm:p-6 lg:p-8 flex flex-col gap-4 sm:gap-5">
      <div className="flex items-center gap-3">
        <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
        <div className="space-y-2 flex-1 min-w-0">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
      </div>

      {/* Purchase / Sale segmented switcher */}
      <Skeleton className="h-12 w-full rounded-2xl" />

      {/* Form cards */}
      <div className="rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 sm:p-6 space-y-4">
        <Skeleton className="h-5 w-44" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
        </div>
      </div>

      <Skeleton className="h-12 w-full rounded-2xl" />
      <SkeletonCardList count={3} />
    </div>
  );
}
