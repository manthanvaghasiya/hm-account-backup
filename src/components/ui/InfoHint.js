'use client';

import { useState, useRef, useEffect } from 'react';
import { HelpCircle } from 'lucide-react';

/**
 * Subtle hover/tap '?' tooltip explaining accounting terms (Rojmel, Upad, Cash Basis)
 * in plain, non-technical language.
 */
export default function InfoHint({ text, label = 'More information', className = '' }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  if (!text) return null;

  return (
    <span
      ref={wrapRef}
      className={`relative inline-flex items-center shrink-0 ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label={label}
        aria-expanded={open}
        className="text-[var(--erp-text-muted)] hover:text-[var(--erp-accent)] transition-colors cursor-pointer p-0.5 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--erp-accent-ring)]"
      >
        <HelpCircle size={13} />
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 sm:w-64 max-w-[calc(100vw-2rem)] p-2.5 rounded-xl bg-slate-900 dark:bg-[#1e293b] text-slate-100 text-[11px] font-medium leading-relaxed shadow-xl border border-white/10 z-[100] pointer-events-none normal-case tracking-normal text-left fade-in-up"
        >
          {text}
        </span>
      )}
    </span>
  );
}
