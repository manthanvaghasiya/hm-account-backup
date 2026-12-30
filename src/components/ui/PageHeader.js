import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

/**
 * Consistent executive page header with optional breadcrumb, plain-English subtitle,
 * icon tile, and right-aligned action cluster.
 */
export default function PageHeader({
  title,
  subtitle,
  breadcrumbs = [],
  icon: Icon = null,
  actions = null,
  badge = null,
  className = '',
}) {
  return (
    <header className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${className}`}>
      <div className="min-w-0">
        {breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-[var(--erp-text-muted)] mb-1.5 flex-wrap">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                  {crumb.href && !isLast ? (
                    <Link
                      href={crumb.href}
                      className="hover:text-[var(--erp-accent)] transition-colors"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className={isLast ? 'text-[var(--erp-text-secondary)] font-semibold' : ''}>
                      {crumb.label}
                    </span>
                  )}
                  {!isLast && <ChevronRight size={12} className="opacity-50" />}
                </span>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-3 min-w-0">
          {Icon && (
            <div className="w-10 h-10 rounded-xl bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] text-[var(--erp-accent)] flex items-center justify-center shrink-0">
              <Icon size={20} strokeWidth={2} />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[20px] sm:text-[26px] font-bold sm:font-semibold tracking-[-0.025em] leading-tight text-[var(--erp-text-primary)] m-0 break-words">
                {title}
              </h1>
              {badge}
            </div>
            {subtitle && (
              <p className="text-[13px] sm:text-sm text-[var(--erp-text-muted)] leading-snug m-0 mt-0.5 max-w-2xl">
                {subtitle}
              </p>
            )}
          </div>
        </div>
      </div>

      {actions && (
        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 shrink-0 sm:justify-end">
          {actions}
        </div>
      )}
    </header>
  );
}
