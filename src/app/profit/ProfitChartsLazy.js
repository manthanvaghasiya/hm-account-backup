'use client';

import dynamic from 'next/dynamic';

const ProfitCharts = dynamic(() => import('./ProfitCharts'), {
  ssr: false,
  loading: () => (
    <div
      className="w-full h-[290px] rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] animate-pulse"
      aria-label="Loading profit charts"
    />
  ),
});

export default function ProfitChartsLazy(props) {
  return <ProfitCharts {...props} />;
}
