/**
 * Sleek horizontal progress bar for Paid vs. Pending, Docs Completeness, and Stock Allocation.
 */
const BAR_TONES = {
  accent: 'bg-[var(--erp-accent)]',
  success: 'bg-[#059669] dark:bg-[#34d399]',
  warning: 'bg-[#d97706] dark:bg-[#fbbf24]',
  danger: 'bg-[#e11d48] dark:bg-[#fb7185]',
  info: 'bg-[#0284c7] dark:bg-[#38bdf8]',
};

export default function ProgressMeter({
  value = 0,
  max = 100,
  label = null,
  valueLabel = null,
  tone = 'accent',
  size = 'md', // 'sm' | 'md'
  className = '',
}) {
  const safeMax = Number(max) > 0 ? Number(max) : 100;
  const pct = Math.min(100, Math.max(0, (Number(value || 0) / safeMax) * 100));
  const barClass = BAR_TONES[tone] || BAR_TONES.accent;
  const heightClass = size === 'sm' ? 'h-1.5' : 'h-2';

  return (
    <div className={`w-full ${className}`}>
      {(label || valueLabel) && (
        <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
          <span className="font-medium text-[var(--erp-text-secondary)] truncate">
            {label}
          </span>
          {valueLabel && (
            <span className="num font-semibold text-[var(--erp-text-primary)] shrink-0">
              {valueLabel}
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`w-full rounded-full overflow-hidden bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] ${heightClass}`}
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
