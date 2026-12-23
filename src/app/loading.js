import { Skeleton, SkeletonKpiRow, SkeletonCardList } from '@/components/ui/Skeleton';

export default function AppLoading() {
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-10 w-32 rounded-xl" />
      </div>

      <SkeletonKpiRow count={4} />
      <SkeletonCardList count={5} />
    </div>
  );
}
