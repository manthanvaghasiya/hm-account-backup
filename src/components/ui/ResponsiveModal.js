'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
 * Accessible modal on desktop that becomes a true Flutter Material 3
 * draggable bottom sheet on mobile (<640px):
 * - Rounded top-3xl, visible drag handle, swipe-down-to-close on header only
 * - Never hijacks inner scroll container
 * - 100dvh safe max-height + sticky thumb-reachable bottom footer
 * - Prevents iOS/Android background scroll bleed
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
  const dialogRef = useRef(null);
  const dragStartRef = useRef(null);
  const [dragY, setDragY] = useState(0);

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
      setDragY(0);
      if (prevFocused && typeof prevFocused.focus === 'function') {
        try { prevFocused.focus(); } catch {}
      }
    };
  }, [isOpen, onClose]);

  const handleDragStart = (e) => {
    if (window.innerWidth >= 640) return;
    dragStartRef.current = { y: e.touches[0].clientY, t: Date.now() };
  };

  const handleDragMove = (e) => {
    if (!dragStartRef.current) return;
    const delta = e.touches[0].clientY - dragStartRef.current.y;
    if (delta > 0) {
      setDragY(delta);
    }
  };

  const handleDragEnd = () => {
    if (!dragStartRef.current) return;
    const elapsed = Math.max(1, Date.now() - dragStartRef.current.t);
    const velocity = dragY / elapsed;
    if (dragY > 92 || velocity > 0.55) {
      setDragY(0);
      dragStartRef.current = null;
      onClose?.();
      return;
    }
    setDragY(0);
    dragStartRef.current = null;
  };

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-xs erp-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Dialog'}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={
          dragY > 0
            ? {
                transform: `translate3d(0, ${dragY}px, 0)`,
                transition: 'none',
              }
            : {
                transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
        }
        className={`w-full ${MAX_WIDTHS[size] || MAX_WIDTHS.md} max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-[28px] sm:rounded-2xl surface-elevated overflow-hidden erp-sheet-up outline-none ${className}`}
      >
        {/* Draggable Mobile Handle + Sticky Header */}
        <div
          onTouchStart={handleDragStart}
          onTouchMove={handleDragMove}
          onTouchEnd={handleDragEnd}
          className="shrink-0 touch-none sm:touch-auto"
        >
          <div className="sm:hidden flex justify-center pt-2.5 pb-1">
            <span className="w-10 h-1 rounded-full bg-[var(--erp-border-strong)]" />
          </div>

          {(title || onClose) && (
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-[var(--erp-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {Icon && (
                  <div className="w-9 h-9 rounded-xl bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] text-[var(--erp-accent)] flex items-center justify-center shrink-0">
                    <Icon size={18} />
                  </div>
                )}
                <div className="min-w-0">
                  {title && (
                    <h2 className="text-[15px] sm:text-base font-semibold text-[var(--erp-text-primary)] m-0 truncate">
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
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] hover:bg-[var(--erp-surface-subtle)] active:scale-95 transition-transform cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Inner Scrollable Body (never hijacked by sheet drag) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4">
          {children}
        </div>

        {/* Sticky Thumb-Reachable Footer */}
        {footer && (
          <div
            className="shrink-0 z-10 px-4 sm:px-6 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface)]/95 backdrop-blur-md flex items-center justify-end gap-2 shadow-[0_-6px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_-6px_20px_rgba(0,0,0,0.4)]"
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
