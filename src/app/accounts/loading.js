import { Skeleton, SkeletonKpiRow, SkeletonCardList } from '@/components/ui/Skeleton';

export default function AccountsLoading() {
  return (
    <div className="w-full max-w-7xl mx-auto p-3 sm:p-6 lg:p-8 flex flex-col gap-4 sm:gap-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-3.5 w-60 max-w-full" />
          </div>
        </div>
        <Skeleton className="h-10 w-28 rounded-xl shrink-0" />
      </div>

      <SkeletonKpiRow count={4} />
      <Skeleton className="h-11 w-full rounded-2xl" />
      <SkeletonCardList count={5} />
    </div>
  );
}
