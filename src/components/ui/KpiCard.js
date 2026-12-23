'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import InfoHint from './InfoHint';

const TONE_MAP = {
  neutral: {
    icon: 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border-[var(--erp-border)]',
    value: 'text-[var(--erp-text-primary)]',
    pill: 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border-[var(--erp-border)]',
  },
  accent: {
    icon: 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border-[var(--erp-accent-border)]',
    value: 'text-[var(--erp-text-primary)]',
    pill: 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border-[var(--erp-accent-border)]',
  },
  success: {
    icon: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
    value: 'text-[var(--erp-success)]',
    pill: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
  },
  danger: {
    icon: 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border-[var(--erp-danger-border)]',
    value: 'text-[var(--erp-danger)]',
    pill: 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border-[var(--erp-danger-border)]',
  },
  warning: {
    icon: 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]',
    value: 'text-[var(--erp-warning)]',
    pill: 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]',
  },
  info: {
    icon: 'bg-[var(--erp-info-soft)] text-[var(--erp-info)] border-[var(--erp-info-border)]',
    value: 'text-[var(--erp-info)]',
    pill: 'bg-[var(--erp-info-soft)] text-[var(--erp-info)] border-[var(--erp-info-border)]',
  },
};

/**
 * Executive KPI card with tabular-nums figure, plain-English info hint,
 * semantic tone, optional trend/status pill, and clickable drill-down.
 */
export default function KpiCard({
  label,
  value,
  sublabel = null,
  info = null,
  trend = null,
  icon: Icon = null,
  tone = 'neutral',
  href = null,
  onClick = null,
  className = '',
}) {
  const styles = TONE_MAP[tone] || TONE_MAP.neutral;
  const interactive = Boolean(href || onClick);

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2.5 mb-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--erp-text-muted)] truncate">
            {label}
          </span>
          {info && <InfoHint text={info} />}
        </div>
        {Icon && (
          <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${styles.icon}`}>
            <Icon size={16} strokeWidth={2} />
          </div>
        )}
      </div>

      <div className={`num text-[24px] sm:text-[28px] font-bold tracking-[-0.03em] leading-none truncate ${styles.value}`}>
        {value}
      </div>

      {(sublabel || trend || interactive) && (
        <div className="mt-3 flex items-center justify-between gap-2 min-h-[20px]">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            {trend && (
              <span className={`num inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${styles.pill}`}>
                {trend}
              </span>
            )}
            {sublabel && (
              <span className="text-xs text-[var(--erp-text-muted)] truncate">
                {sublabel}
              </span>
            )}
          </div>
          {interactive && (
            <ArrowUpRight
              size={14}
              className="text-[var(--erp-text-muted)] group-hover:text-[var(--erp-accent)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0"
            />
          )}
        </div>
      )}
    </>
  );

  const baseClass = `group block w-full text-left rounded-2xl surface-card p-4 sm:p-5 transition-all duration-200 ${
    interactive
      ? 'cursor-pointer hover:border-[var(--erp-accent-border)] hover:-translate-y-[1px] hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--erp-accent-ring)]'
      : ''
  } ${className}`;

  if (href) {
    return (
      <Link href={href} className={baseClass}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        {inner}
      </button>
    );
  }
  return <div className={baseClass}>{inner}</div>;
}
