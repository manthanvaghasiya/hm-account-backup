/**
 * Crisp elevated surface card with optional header/footer slots and hairline border.
 */
export default function Card({
  children,
  title = null,
  subtitle = null,
  headerAction = null,
  footer = null,
  hover = false,
  padding = 'md', // 'none' | 'sm' | 'md' | 'lg'
  className = '',
  ...props
}) {
  const padClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
      ? 'p-4'
      : padding === 'lg'
      ? 'p-5 sm:p-7'
      : 'p-4 sm:p-6';

  const hasHeader = Boolean(title || subtitle || headerAction);

  return (
    <section
      className={`w-full min-w-0 max-w-full rounded-2xl surface-card transition-all duration-200 overflow-hidden ${
        hover
          ? 'hover:border-[var(--erp-border-strong)] hover:-translate-y-[1px] hover:shadow-md'
          : ''
      } ${className}`}
      {...props}
    >
      {hasHeader && (
        <div className="px-4 sm:px-6 py-4 border-b border-[var(--erp-border)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--erp-text-primary)] m-0 truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-[var(--erp-text-muted)] m-0 mt-0.5 leading-snug">
                {subtitle}
              </p>
            )}
          </div>
          {headerAction && <div className="shrink-0 flex items-center gap-2">{headerAction}</div>}
        </div>
      )}

      <div className={padClass}>{children}</div>

      {footer && (
        <div className="px-4 sm:px-6 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/60">
          {footer}
        </div>
      )}
    </section>
  );
}
