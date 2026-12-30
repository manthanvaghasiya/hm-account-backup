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
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--erp-border)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex-1">
            {title && (
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--erp-text-primary)] m-0 leading-snug break-words">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-[var(--erp-text-muted)] m-0 mt-0.5 leading-snug break-words">
                {subtitle}
              </p>
            )}
          </div>
          {headerAction && (
            <div className="w-full sm:w-auto sm:shrink-0 flex flex-wrap items-center gap-2 sm:justify-end">
              {headerAction}
            </div>
          )}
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
