'use client';

import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary:
    'bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white border border-transparent shadow-xs dark:text-[#0b0f17] dark:font-bold',
  secondary:
    'bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] border border-[var(--erp-border)] shadow-2xs',
  ghost:
    'bg-transparent hover:bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] hover:text-[var(--erp-text-primary)] border border-transparent',
  danger:
    'bg-[#e11d48] hover:bg-[#be123c] text-white border border-transparent shadow-xs',
  success:
    'bg-[#059669] hover:bg-[#047857] text-white border border-transparent shadow-xs',
};

const SIZES = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-xl gap-2',
  lg: 'h-11 px-5 text-sm rounded-xl gap-2',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  icon: Icon = null,
  iconRight: IconRight = null,
  fullWidth = false,
  className = '',
  ...props
}) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 cursor-pointer select-none whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--erp-accent-ring)] active:scale-[0.985] disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100 ${
        VARIANTS[variant] || VARIANTS.primary
      } ${SIZES[size] || SIZES.md} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {loading ? (
        <Loader2 size={size === 'sm' ? 13 : 15} className="animate-spin shrink-0" />
      ) : (
        Icon && <Icon size={size === 'sm' ? 13 : 15} className="shrink-0" />
      )}
      <span>{children}</span>
      {!loading && IconRight && (
        <IconRight size={size === 'sm' ? 13 : 15} className="shrink-0" />
      )}
    </button>
  );
}
