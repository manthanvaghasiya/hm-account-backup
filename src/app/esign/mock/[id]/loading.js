import { Skeleton } from '@/components/ui/Skeleton';

export default function EsignMockLoading() {
  return (
    <div className="min-h-[100dvh] bg-[var(--erp-canvas)] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl surface-card p-6 space-y-4">
        <Skeleton className="h-10 w-40 mx-auto rounded-xl" />
        <Skeleton className="h-5 w-56 mx-auto" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>
    </div>
  );
}
