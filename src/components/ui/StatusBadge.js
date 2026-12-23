/**
 * Semantic status pill with crisp dot indicator covering all dealership,
 * agreement, messaging, and role states.
 */
const STATUS_STYLES = {
  // Inventory
  IN_STOCK: {
    label: 'In Stock',
    pill: 'bg-[var(--erp-info-soft)] text-[var(--erp-info)] border-[var(--erp-info-border)]',
    dot: 'bg-sky-500 dark:bg-sky-400',
  },
  SOLD: {
    label: 'Sold',
    pill: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  // Party types
  CUSTOMER: {
    label: 'Customer',
    pill: 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border-[var(--erp-accent-border)]',
    dot: 'bg-[#6d4fc4] dark:bg-[#9d8bf0]',
  },
  DEALER: {
    label: 'Dealer',
    pill: 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border-[var(--erp-border)]',
    dot: 'bg-slate-400 dark:bg-slate-500',
  },
  // Agreements & e-Sign
  DRAFT: {
    label: 'Draft',
    pill: 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border-[var(--erp-border)]',
    dot: 'bg-slate-400',
  },
  PENDING_SIGN: {
    label: 'Waiting OTP',
    pill: 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]',
    dot: 'bg-amber-500 dark:bg-amber-400 animate-pulse',
  },
  CUSTOMER_SIGNED: {
    label: 'Customer Signed',
    pill: 'bg-[var(--erp-info-soft)] text-[var(--erp-info)] border-[var(--erp-info-border)]',
    dot: 'bg-sky-500 dark:bg-sky-400',
  },
  COMPLETED: {
    label: 'Signed',
    pill: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  OFFLINE_SIGNED: {
    label: 'Offline Signed',
    pill: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  FAILED: {
    label: 'Failed',
    pill: 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border-[var(--erp-danger-border)]',
    dot: 'bg-rose-500 dark:bg-rose-400',
  },
  REJECTED: {
    label: 'Rejected',
    pill: 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border-[var(--erp-danger-border)]',
    dot: 'bg-rose-500 dark:bg-rose-400',
  },
  EXPIRED: {
    label: 'Expired',
    pill: 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]',
    dot: 'bg-amber-500',
  },
  // Messaging
  SENT: {
    label: 'Sent',
    pill: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  DRY_RUN: {
    label: 'Dry Run',
    pill: 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]',
    dot: 'bg-amber-500',
  },
  QUEUED: {
    label: 'Queued',
    pill: 'bg-[var(--erp-info-soft)] text-[var(--erp-info)] border-[var(--erp-info-border)]',
    dot: 'bg-sky-500',
  },
  // Expense / Approvals
  APPROVED: {
    label: 'Approved',
    pill: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
    dot: 'bg-emerald-500',
  },
  PENDING: {
    label: 'Pending',
    pill: 'bg-[var(--erp-warning-soft)] text-[var(--erp-warning)] border-[var(--erp-warning-border)]',
    dot: 'bg-amber-500',
  },
  // Roles
  ADMIN: {
    label: 'Admin',
    pill: 'bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border-[var(--erp-accent-border)]',
    dot: 'bg-[#6d4fc4] dark:bg-[#9d8bf0]',
  },
  STAFF: {
    label: 'Staff',
    pill: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
};

export default function StatusBadge({
  status,
  label = null,
  showDot = true,
  size = 'sm', // 'xs' | 'sm'
  className = '',
}) {
  const key = String(status || '').trim().toUpperCase();
  const cfg = STATUS_STYLES[key] || {
    label: key ? key.replace(/_/g, ' ') : 'Unknown',
    pill: 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border-[var(--erp-border)]',
    dot: 'bg-slate-400',
  };

  const sizeClass =
    size === 'xs'
      ? 'px-2 py-0.5 text-[10px] tracking-[0.04em]'
      : 'px-2.5 py-0.5 text-[11px] tracking-[0.03em]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold uppercase whitespace-nowrap leading-tight ${sizeClass} ${cfg.pill} ${className}`}
    >
      {showDot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} />}
      <span>{label || cfg.label}</span>
    </span>
  );
}
