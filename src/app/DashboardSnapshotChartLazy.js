'use client';

import dynamic from 'next/dynamic';

const DashboardSnapshotChart = dynamic(() => import('./DashboardSnapshotChart'), {
  ssr: false,
  loading: () => (
    <div
      className="w-full h-[260px] rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] animate-pulse"
      aria-label="Loading financial chart"
    />
  ),
});

export default function DashboardSnapshotChartLazy(props) {
  return <DashboardSnapshotChart {...props} />;
}
