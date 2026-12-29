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

function formatMobileCompactRupee(rawValue) {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed.includes('₹') || trimmed.length < 10) return null;
  const isNeg = trimmed.startsWith('-') || trimmed.startsWith('−');
  const numeric = Number(trimmed.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(numeric) || numeric < 100000) return null;
  const sign = isNeg ? '-' : '';
  if (numeric >= 10000000) {
    return `${sign}₹${(numeric / 10000000).toFixed(numeric >= 100000000 ? 1 : 2).replace(/\.00$/, '')} Cr`;
  }
  return `${sign}₹${(numeric / 100000).toFixed(numeric >= 1000000 ? 1 : 2).replace(/\.00$/, '')} L`;
}

/**
 * Executive KPI card (Flutter-grade mobile clarity + tabular-nums desktop precision).
 * Long Indian rupee figures NEVER truncate with "..." on narrow phones:
 * mobile shows compact Cr/L headline with the exact full ₹ figure right below it.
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
  const compactMobile = formatMobileCompactRupee(value);

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2 mb-2 sm:mb-3">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--erp-text-muted)] leading-tight">
            {label}
          </span>
          {info && <InfoHint text={info} />}
        </div>
        {Icon && (
          <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl border flex items-center justify-center shrink-0 ${styles.icon}`}>
            <Icon size={14} className="sm:w-4 sm:h-4" strokeWidth={2.1} />
          </div>
        )}
      </div>

      {/* Mobile: Zero truncation — show crisp Cr/L + exact full ₹ underneath for long amounts */}
      {compactMobile ? (
        <div title={value}>
          <div className={`num sm:hidden text-[21px] font-extrabold tracking-[-0.03em] leading-[1.1] ${styles.value}`}>
            {compactMobile}
          </div>
          <div className="num sm:hidden text-[10.5px] font-semibold text-[var(--erp-text-muted)] mt-1 leading-tight break-all">
            {value}
          </div>
          <div className={`num hidden sm:block text-[22px] lg:text-[24px] xl:text-[26px] font-bold tracking-[-0.03em] leading-[1.1] whitespace-nowrap ${styles.value}`}>
            {value}
          </div>
        </div>
      ) : (
        <div
          title={typeof value === 'string' ? value : undefined}
          className={`num text-[21px] sm:text-[24px] xl:text-[27px] font-extrabold sm:font-bold tracking-[-0.03em] leading-[1.1] break-words ${styles.value}`}
        >
          {value}
        </div>
      )}

      {(sublabel || trend || interactive) && (
        <div className="mt-2 sm:mt-3 flex items-center justify-between gap-2 min-h-[18px]">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            {trend && (
              <span className={`num inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] sm:text-[11px] font-semibold border whitespace-nowrap ${styles.pill}`}>
                {trend}
              </span>
            )}
            {sublabel && (
              <span className="text-[11px] sm:text-xs text-[var(--erp-text-muted)] leading-snug line-clamp-1">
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

  const baseClass = `group block w-full text-left rounded-[20px] sm:rounded-2xl surface-card p-3.5 sm:p-5 transition-all duration-150 ${
    interactive
      ? 'cursor-pointer active:scale-[0.98] hover:border-[var(--erp-accent-border)] hover:-translate-y-[1px] hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--erp-accent-ring)]'
      : ''
  } ${className}`;

  if (href) {
    return (
      <Link href={href} prefetch={true} className={baseClass}>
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
