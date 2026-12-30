import { Skeleton, SkeletonKpiRow, SkeletonCardList } from '@/components/ui/Skeleton';

export default function ToolsLoading() {
  return (
    <div className="w-full max-w-6xl mx-auto p-3 sm:p-6 lg:p-8 flex flex-col gap-4 sm:gap-5">
      <div className="flex items-center gap-3">
        <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
        <div className="space-y-2 flex-1 min-w-0">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
      </div>

      <SkeletonKpiRow count={3} />
      <Skeleton className="h-32 w-full rounded-2xl" />
      <Skeleton className="h-36 w-full rounded-2xl" />
      <SkeletonCardList count={3} />
    </div>
  );
}
