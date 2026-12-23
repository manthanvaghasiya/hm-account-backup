import { Skeleton, SkeletonKpiRow, SkeletonTable } from '@/components/ui/Skeleton';

export default function ExportLoading() {
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-24 rounded-xl" />
          <Skeleton className="h-10 w-28 rounded-xl" />
        </div>
      </div>

      <Skeleton className="h-20 w-full rounded-2xl" />
      <SkeletonKpiRow count={4} />
      <SkeletonTable rows={6} cols={6} />
    </div>
  );
}
