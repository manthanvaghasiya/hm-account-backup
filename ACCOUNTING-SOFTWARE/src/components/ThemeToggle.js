'use client';

import { useState, useEffect } from 'react';
import { Sun, Moon } from 'lucide-react';

export default function ThemeToggle({ isExpanded = false, className = '' }) {
  const [theme, setTheme] = useState('light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Read initial theme from document class or localStorage
    const isDark = document.documentElement.classList.contains('dark') || 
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

    // Notify other toggle instances
    window.dispatchEvent(new CustomEvent('theme-change', { detail: { theme: nextTheme } }));
  };

  if (!mounted) {
    return (
      <div className={`h-10 rounded-xl bg-slate-200 dark:bg-slate-800/40 animate-pulse ${isExpanded ? 'w-full' : 'w-10'} ${className}`} />
    );
  }

  const isDark = theme === 'dark';

  if (!isExpanded) {
    return (
      <button
        type="button"
        onClick={() => toggleTheme()}
        title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        className={`w-full aspect-square flex items-center justify-center rounded-xl transition-all duration-300 relative group cursor-pointer border ${
          isDark 
            ? 'bg-amber-400/10 hover:bg-amber-400/20 text-amber-400 border-amber-400/20 shadow-[0_0_12px_rgba(251,191,36,0.15)]' 
            : 'bg-white hover:bg-slate-100 text-indigo-600 border-slate-200 shadow-xs'
        } ${className}`}
      >
        {isDark ? (
          <Sun size={18} className="transition-transform duration-300 group-hover:rotate-45 text-amber-400" />
        ) : (
          <Moon size={18} className="transition-transform duration-300 group-hover:-rotate-12 text-indigo-600" />
        )}
      </button>
    );
  }

  return (
    <div className={`w-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 rounded-xl flex items-center gap-1 shadow-inner ${className}`}>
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
