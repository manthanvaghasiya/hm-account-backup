'use client';

import { useState, useActionState } from 'react';
import { login } from '@/actions/auth';
import Link from 'next/link';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  Loader2,
  LogOut,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

export default function LoginForm({ activeSession }) {
  const [state, formAction, isPending] = useActionState(login, null);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);

  const handleKeyEvent = (e) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockActive(e.getModifierState('CapsLock'));
    }
  };

  const dashboardPath = activeSession?.role === 'ADMIN' ? '/profit' : '/expenses';

  return (
    <div className="w-full">
      {/* Active Session Card */}
      {activeSession && !isSwitching && (
        <div className="mb-5 p-4 rounded-xl bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] fade-in-up">
          <div className="flex items-center gap-3 mb-3.5">
            <div className="w-10 h-10 rounded-xl bg-[var(--erp-accent)] flex items-center justify-center text-white dark:text-[#0b0f17] font-bold text-sm shrink-0">
              {activeSession.name ? activeSession.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[var(--erp-text-primary)] font-semibold text-sm truncate">
                  {activeSession.name}
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[var(--erp-surface)] text-[var(--erp-accent)] border border-[var(--erp-accent-border)]">
                  {activeSession.role}
                </span>
              </div>
              <p className="text-xs text-[var(--erp-text-muted)] truncate m-0 mt-0.5">
                Already signed in on this device
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <Link
              href={dashboardPath}
              className="w-full sm:w-auto sm:flex-1 h-11 px-4 rounded-xl bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white dark:text-[#0b0f17] font-semibold text-sm transition-all flex items-center justify-center gap-2 shrink-0 active:scale-[0.99] shadow-sm"
            >
              <span>Continue to Dashboard</span>
              <ArrowRight size={15} />
            </Link>
            <button
              type="button"
              onClick={() => setIsSwitching(true)}
              className="w-full sm:w-auto h-11 px-4 rounded-xl bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] font-semibold text-sm border border-[var(--erp-border)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 active:scale-[0.99]"
            >
              <LogOut size={14} />
              <span>Switch</span>
            </button>
          </div>
        </div>
      )}

      {/* Login Form */}
      {(!activeSession || isSwitching) && (
        <form action={formAction} className="flex flex-col gap-4">
          {activeSession && isSwitching && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--erp-warning-soft)] border border-[var(--erp-warning-border)] text-[var(--erp-warning)] text-xs font-medium">
              <span>Switching user</span>
              <button
                type="button"
                onClick={() => setIsSwitching(false)}
                className="underline font-semibold cursor-pointer"
              >
                Back to {activeSession.name}
              </button>
            </div>
          )}

          {state?.error && (
            <div
              role="alert"
              className="bg-[var(--erp-danger-soft)] border border-[var(--erp-danger-border)] text-[var(--erp-danger)] text-xs font-semibold p-3 rounded-xl flex items-start gap-2.5 fade-in-up"
            >
              <ShieldAlert size={16} className="shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{state.error}</div>
            </div>
          )}

          <div>
            <label
              htmlFor="login-username"
              className="block text-[var(--erp-text-secondary)] text-xs font-semibold mb-1.5"
            >
              Username
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[var(--erp-text-muted)]">
                <User size={16} />
              </div>
              <input
                id="login-username"
                type="text"
                name="username"
                required
                disabled={isPending}
                autoComplete="username"
                placeholder="Enter your username"
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] text-sm font-medium outline-none focus:border-[var(--erp-accent)] focus:ring-3 focus:ring-[var(--erp-accent-ring)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label
                htmlFor="login-password"
                className="text-[var(--erp-text-secondary)] text-xs font-semibold"
              >
                Password
              </label>
              {capsLockActive && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--erp-warning)]">
                  <AlertTriangle size={12} />
                  Caps Lock is on
                </span>
              )}
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[var(--erp-text-muted)]">
                <Lock size={16} />
              </div>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                required
                disabled={isPending}
                onKeyDown={handleKeyEvent}
                onKeyUp={handleKeyEvent}
                autoComplete="current-password"
                placeholder="Enter password"
                className="w-full h-11 pl-10 pr-11 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] text-sm font-medium outline-none focus:border-[var(--erp-accent)] focus:ring-3 focus:ring-[var(--erp-accent-ring)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <label
            htmlFor="rememberMe"
            className="flex items-start gap-2.5 pt-0.5 select-none cursor-pointer"
          >
            <input
              type="checkbox"
              id="rememberMe"
              name="rememberMe"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-[var(--erp-border-strong)] accent-[#6d4fc4] cursor-pointer shrink-0"
            />
            <span className="text-xs leading-snug">
              <span className="text-[var(--erp-text-primary)] font-semibold block">
                Keep me signed in for 7 days
              </span>
              <span className="text-[11px] text-[var(--erp-text-muted)]">
                Leave unchecked on shared showroom phones (12h session).
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={isPending}
            className="w-full h-11 mt-1 rounded-xl bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white dark:text-[#0b0f17] font-semibold text-sm transition-all duration-150 focus:outline-none focus-visible:ring-3 focus-visible:ring-[var(--erp-accent-ring)] shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.99]"
          >
            {isPending ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>
      )}

      {/* Compact Mobile Trust Footer */}
      <div className="mt-6 pt-4 border-t border-[var(--erp-border)] flex items-center justify-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--erp-text-muted)] font-medium">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck size={12} className="text-[var(--erp-success)]" />
          Encrypted
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 size={12} className="text-[var(--erp-accent)]" />
          Rate-Limited
        </span>
        <span aria-hidden="true">·</span>
        <span>Role Guarded</span>
      </div>
    </div>
  );
}
