'use client';

import { useState, useEffect } from 'react';
import { Sun, Moon } from 'lucide-react';

export default function ThemeToggle({
  isExpanded = false,
  compact = false,
  className = '',
  variant = 'default',
  onTooltipEnter,
  onTooltipLeave,
}) {
  const [theme, setTheme] = useState('light');
  const [mounted, setMounted] = useState(false);
  const isSidebar = variant === 'sidebar';

  useEffect(() => {
    setMounted(true);
    const isDark =
      document.documentElement.classList.contains('dark') ||
      localStorage.getItem('theme') === 'dark';
    const active = isDark ? 'dark' : 'light';
    setTheme(active);

    try {
      const metaThemeColor = document.querySelector('meta[name="theme-color"]');
      if (metaThemeColor) {
        metaThemeColor.setAttribute('content', isDark ? '#080c15' : '#f8fafc');
      }
    } catch (e) {}

    const handleThemeChange = (e) => {
      if (e?.detail?.theme) {
        setTheme(e.detail.theme);
      }
    };
    window.addEventListener('theme-change', handleThemeChange);
    return () => window.removeEventListener('theme-change', handleThemeChange);
  }, []);

  const toggleTheme = (newTheme) => {
    const nextTheme = newTheme || (theme === 'dark' ? 'light' : 'dark');
    setTheme(nextTheme);

    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    }

    try {
      localStorage.setItem('theme', nextTheme);
      document.cookie = `theme=${nextTheme}; path=/; max-age=31536000; SameSite=Lax`;
    } catch (e) {}

    try {
      const metaThemeColor = document.querySelector('meta[name="theme-color"]');
      if (metaThemeColor) {
        metaThemeColor.setAttribute('content', nextTheme === 'dark' ? '#080c15' : '#f8fafc');
      }
    } catch (e) {}

    window.dispatchEvent(new CustomEvent('theme-change', { detail: { theme: nextTheme } }));
  };

  if (!mounted) {
    return (
      <div
        className={`rounded-lg animate-pulse ${
          isSidebar ? 'bg-white/[0.05]' : 'bg-slate-200 dark:bg-slate-800/40'
        } ${
          compact
            ? 'w-7 h-7 shrink-0'
            : isExpanded
              ? 'h-9 w-full rounded-xl'
              : 'h-9 w-full aspect-square max-h-10 rounded-xl'
        } ${className}`}
      />
    );
  }

  const isDark = theme === 'dark';

  if (compact) {
    const label = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
    return (
      <button
        type="button"
        onClick={() => toggleTheme()}
        onMouseEnter={(e) => onTooltipEnter?.(e, isDark ? 'Light Mode' : 'Dark Mode', 'Appearance')}
        onMouseLeave={onTooltipLeave}
        onFocus={(e) => onTooltipEnter?.(e, isDark ? 'Light Mode' : 'Dark Mode', 'Appearance')}
        onBlur={onTooltipLeave}
        title={label}
        aria-label={label}
        className={`w-7 h-7 shrink-0 flex items-center justify-center rounded-lg transition-all duration-200 cursor-pointer border ${
          isSidebar
            ? isDark
              ? 'bg-[#E5B53A]/[0.1] hover:bg-[#E5B53A]/[0.2] text-[#F4CD64] border-[#E5B53A]/25'
              : 'bg-white/[0.06] hover:bg-white/[0.12] text-[#C4B5FD] border-white/[0.1]'
            : isDark
              ? 'bg-amber-400/10 hover:bg-amber-400/20 text-amber-400 border-amber-400/25'
              : 'bg-white hover:bg-slate-100 text-indigo-600 border-slate-200 shadow-xs'
        } ${className}`}
      >
        {isDark ? <Sun size={13.5} /> : <Moon size={13.5} />}
      </button>
    );
  }

  if (!isExpanded) {
    const label = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
    return (
      <button
        type="button"
        onClick={() => toggleTheme()}
        onMouseEnter={(e) => onTooltipEnter?.(e, isDark ? 'Light Mode' : 'Dark Mode', 'Appearance')}
        onMouseLeave={onTooltipLeave}
        onFocus={(e) => onTooltipEnter?.(e, isDark ? 'Light Mode' : 'Dark Mode', 'Appearance')}
        onBlur={onTooltipLeave}
        title={isSidebar ? undefined : label}
        aria-label={label}
        className={`w-full aspect-square max-h-10 flex items-center justify-center rounded-xl transition-all duration-200 relative group cursor-pointer border ${
          isSidebar
            ? isDark
              ? 'bg-[#E5B53A]/[0.1] hover:bg-[#E5B53A]/[0.18] text-[#F4CD64] border-[#E5B53A]/25'
              : 'bg-[#8B75D7]/[0.14] hover:bg-[#8B75D7]/[0.24] text-[#C4B5FD] border-[#8B75D7]/30'
            : isDark
              ? 'bg-amber-400/10 hover:bg-amber-400/20 text-amber-400 border-amber-400/20 shadow-[0_0_12px_rgba(251,191,36,0.15)]'
              : 'bg-white hover:bg-slate-100 text-indigo-600 border-slate-200 shadow-xs'
        } ${className}`}
      >
        {isDark ? (
          <Sun size={16} className="transition-transform duration-300 group-hover:rotate-45" />
        ) : (
          <Moon size={16} className="transition-transform duration-300 group-hover:-rotate-12" />
        )}
      </button>
    );
  }

  if (isSidebar) {
    return (
      <div
        className={`w-full bg-white/[0.035] border border-white/[0.07] p-0.5 rounded-xl flex items-center gap-0.5 ${className}`}
      >
        <button
          type="button"
          onClick={() => toggleTheme('light')}
          className={`flex-1 py-1.5 px-2 rounded-[9px] text-[11px] font-semibold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
            !isDark
              ? 'bg-white/[0.14] text-amber-200 border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Sun size={12.5} className={!isDark ? 'text-[#F4CD64]' : ''} />
          <span>Light</span>
        </button>

        <button
          type="button"
          onClick={() => toggleTheme('dark')}
          className={`flex-1 py-1.5 px-2 rounded-[9px] text-[11px] font-semibold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
            isDark
              ? 'bg-gradient-to-r from-[#8B75D7] to-[#6366F1] text-white border border-white/[0.18] shadow-[0_2px_10px_rgba(139,117,215,0.4)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Moon size={12.5} className={isDark ? 'text-white' : ''} />
          <span>Dark</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`w-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 rounded-xl flex items-center gap-1 shadow-inner ${className}`}
    >
      <button
        type="button"
        onClick={() => toggleTheme('light')}
        className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
          !isDark
            ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80 font-black'
            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/5'
        }`}
      >
        <Sun size={14} className={!isDark ? 'text-amber-500 fill-amber-500/20' : ''} />
        <span>Light</span>
      </button>

      <button
        type="button"
        onClick={() => toggleTheme('dark')}
        className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
          isDark
            ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 font-black'
            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/5'
        }`}
      >
        <Moon size={14} className={isDark ? 'text-indigo-200 fill-indigo-200/20' : ''} />
        <span>Dark</span>
      </button>
    </div>
  );
}
