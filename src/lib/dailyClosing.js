import prisma from './prisma.js';
import { getIstDayBounds } from './monthHelper.js';

/**
 * Returns the latest locked closing date string (`YYYY-MM-DD`) or null if none / table not yet migrated.
 */
export async function getLatestLockedDate(db = prisma) {
  try {
    const latest = await db.dailyClosing.findFirst({
      orderBy: { closeDate: 'desc' },
      select: { closeDate: true },
    });
    return latest?.closeDate ? latest.closeDate.toISOString().slice(0, 10) : null;
  } catch {
    return null;
  }
}

/**
 * Blocks back-dated entries on or before the latest locked DailyClosing date (IST calendar day).
 * Safe no-op when no closing lock exists or before the additive migration is applied.
 */
export async function assertDayNotLocked(dateInput, db = prisma) {
  const lockedUntil = await getLatestLockedDate(db);
  if (!lockedUntil) return true;

  let dayStr = '';
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    dayStr = dateInput.slice(0, 10);
  } else {
    dayStr = getIstDayBounds(dateInput || new Date()).dateString;
  }

  if (dayStr <= lockedUntil) {
    throw new Error(
      `Daily closing is locked up to ${lockedUntil}. Unlock it in Admin Tools before adding or editing older entries.`
    );
  }
  return true;
}
