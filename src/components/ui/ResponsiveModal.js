'use client';

import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

const MAX_WIDTHS = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

/**
 * Accessible modal on desktop that smoothly becomes a thumb-friendly
 * bottom sheet on mobile (<640px). Closes on Escape or backdrop click.
 */
export default function ResponsiveModal({
  isOpen,
  onClose,
  title = null,
  subtitle = null,
  icon: Icon = null,
  footer = null,
  size = 'md',
  children,
  className = '',
}) {
  const mounted = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);
  const titleId = useId();
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevFocused = document.activeElement;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = setTimeout(() => dialogRef.current?.focus(), 0);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (prevFocused && typeof prevFocused.focus === 'function') {
        try { prevFocused.focus(); } catch {}
      }
    };
  }, [isOpen, onClose]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? 'Dialog' : undefined}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${MAX_WIDTHS[size] || MAX_WIDTHS.md} max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-[24px] sm:rounded-2xl surface-elevated overflow-hidden fade-in-up outline-none ${className}`}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="w-9 h-1 rounded-full bg-[var(--erp-border-strong)]" />
        </div>

        {/* Header */}
        {(title || onClose) && (
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--erp-border)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {Icon && (
                <div className="w-9 h-9 rounded-xl bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] text-[var(--erp-accent)] flex items-center justify-center shrink-0">
                  <Icon size={18} />
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h2 id={titleId} className="text-[15px] sm:text-base font-semibold text-[var(--erp-text-primary)] m-0 truncate">
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="text-xs text-[var(--erp-text-muted)] m-0 mt-0.5 truncate">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] hover:bg-[var(--erp-surface-subtle)] transition-colors cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            )}
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer && (
          <div
            className="px-4 sm:px-6 py-3.5 border-t border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/70 shrink-0 flex items-center justify-end gap-2"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 14px)' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
