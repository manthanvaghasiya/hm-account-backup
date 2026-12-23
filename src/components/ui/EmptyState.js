'use client';

/**
 * Friendly empty-state panel with clear explanation and optional primary CTA.
 */
export default function EmptyState({
  icon: Icon = null,
  title = 'Nothing here yet',
  description = null,
  action = null,
  compact = false,
  className = '',
}) {
  return (
    <div
      className={`w-full flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-[var(--erp-border-strong)] bg-[var(--erp-surface-subtle)]/40 ${
        compact ? 'px-4 py-8 gap-2' : 'px-6 py-14 gap-3'
      } ${className}`}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[var(--erp-text-muted)] flex items-center justify-center shadow-2xs mb-1">
          <Icon size={22} strokeWidth={1.75} />
        </div>
      )}
      <h3 className="text-[15px] font-semibold text-[var(--erp-text-primary)] m-0">
        {title}
      </h3>
      {description && (
        <p className="text-[13px] text-[var(--erp-text-muted)] m-0 max-w-sm leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
