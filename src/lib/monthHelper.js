/**
 * Centralized IST (Asia/Kolkata) month resolution helper for Hariram Motor Accounting Software.
 * Ensures servers running in UTC (Render) always bucket months identically to Gujarat showroom time.
 */

const IST_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
});

/**
 * Returns { year, month } (0-indexed month) for any instant evaluated in IST (Asia/Kolkata).
 */
export function getIstYearMonth(date = new Date()) {
  const safe = date instanceof Date ? date : new Date(date);
  const parts = IST_FORMATTER.formatToParts(Number.isNaN(safe.getTime()) ? new Date() : safe);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value) - 1;
  return { year, month };
}

/**
 * Returns exact UTC Date bounds covering [YYYY-MM-01 00:00:00.000+05:30, lastDay 23:59:59.999+05:30].
 */
export function getIstMonthBounds(year, monthIndex) {
  const y = Number(year);
  const m = Number(monthIndex);
  const fallback = getIstYearMonth();
  const safeYear = Number.isInteger(y) && y >= 1970 && y <= 2100 ? y : fallback.year;
  const safeMonth = Number.isInteger(m) && m >= 0 && m <= 11 ? m : fallback.month;

  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(safeYear, safeMonth + 1, 0)).getUTCDate();
  const startDate = new Date(`${safeYear}-${pad(safeMonth + 1)}-01T00:00:00.000+05:30`);
  const endDate = new Date(`${safeYear}-${pad(safeMonth + 1)}-${pad(lastDay)}T23:59:59.999+05:30`);
  return { startDate, endDate, year: safeYear, month: safeMonth };
}

/**
 * Returns exact UTC Date bounds covering a single IST day [00:00:00.000+05:30, 23:59:59.999+05:30].
 * Accepts YYYY-MM-DD or any Date/timestamp (resolved in Asia/Kolkata).
 */
export function getIstDayBounds(dateInput) {
  let ymd = '';
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    ymd = dateInput.trim();
  } else {
    const safe = dateInput ? new Date(dateInput) : new Date();
    const valid = Number.isNaN(safe.getTime()) ? new Date() : safe;
    ymd = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(valid);
  }
  const startDate = new Date(`${ymd}T00:00:00.000+05:30`);
  const endDate = new Date(`${ymd}T23:59:59.999+05:30`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return getIstDayBounds(new Date());
  }
  const nextDayStart = new Date(endDate.getTime() + 1);
  return { startDate, endDate, nextDayStart, dateString: ymd };
}

export function getEffectiveGlobalMonth(cookieStore, now = new Date()) {
  const { year: currentYear, month: currentMonth } = getIstYearMonth(now);

  if (!cookieStore) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
    };
  }

  const rawMonth =
    typeof cookieStore.get === 'function'
      ? cookieStore.get('global_month')?.value
      : cookieStore['global_month'];

  const hasSessionOverride =
    typeof cookieStore.get === 'function'
      ? Boolean(cookieStore.get('global_month_session')?.value)
      : Boolean(cookieStore['global_month_session']);

  if (!rawMonth) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
    };
  }

  const match = /^(\d{4})-(\d{1,2})$/.exec(String(rawMonth).trim());
  const year = match ? Number(match[1]) : NaN;
  const month = match ? Number(match[2]) : NaN;

  if (
    !match ||
    !Number.isInteger(year) ||
    year < 1970 ||
    year > 2100 ||
    !Number.isInteger(month) ||
    month < 0 ||
    month > 11
  ) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
    };
  }

  if (year === currentYear && month === currentMonth) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
    };
  }

  if (!hasSessionOverride) {
    return {
      year: currentYear,
      month: currentMonth,
      isPresentMonth: true,
      dateString: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
    };
  }

  return {
    year,
    month,
    isPresentMonth: false,
    dateString: `${year}-${String(month).padStart(2, '0')}`,
  };
}
