/**
 * Centralized month resolution helper for Hariram Motor Accounting Software.
 * Ensures the system always defaults to the current real-time calendar month,
 * preventing users from ever being trapped in a past month due to stale cookies.
 */

export function getEffectiveGlobalMonth(cookieStore) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed (0 = Jan, 9 = Oct)

  if (!cookieStore) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`
    };
  }

  const rawMonth = typeof cookieStore.get === 'function' 
    ? cookieStore.get('global_month')?.value 
    : cookieStore['global_month'];

  const hasSessionOverride = typeof cookieStore.get === 'function'
    ? Boolean(cookieStore.get('global_month_session')?.value)
    : Boolean(cookieStore['global_month_session']);

  if (!rawMonth) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`
    };
  }

  const parts = rawMonth.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);

  if (isNaN(year) || isNaN(month)) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`
    };
  }

  // If the cookie matches the current month/year, it's valid and current
  if (year === currentYear && month === currentMonth) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`
    };
  }

  // If the cookie is from a DIFFERENT month (e.g. stale past month like September):
  // Only honor it if there is an explicit active session override flag.
  // Otherwise, automatically auto-heal and default to the current real-time month!
  if (!hasSessionOverride) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`
    };
  }

  return {
    year,
    month,
    isPresentMonth: false,
    dateString: `${year}-${String(month).padStart(2, '0')}`
  };
}
