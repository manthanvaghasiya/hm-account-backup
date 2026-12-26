import Decimal from 'decimal.js';

/**
 * Parses a value into a safe finite Decimal.
 * Strips currency symbols (₹, Rs.), commas, and whitespace; safely maps
 * null/undefined/empty/NaN/Infinity to Decimal(0).
 * @param {string|number|Decimal} value
 * @returns {Decimal}
 */
export function toDecimal(value) {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return new Decimal(0);
    return new Decimal(value);
  }

  if (typeof value === 'string') {
    // Strip currency prefixes/symbols, commas, and surrounding/internal spacing
    const cleanStr = value
      .replace(/₹/g, '')
      .replace(/\bRs\.?/gi, '')
      .replace(/,/g, '')
      .replace(/\s+/g, '')
      .trim();
    if (!cleanStr) return new Decimal(0);
    const num = Number(cleanStr);
    if (!Number.isFinite(num)) return new Decimal(0);
    try {
      const dec = new Decimal(cleanStr);
      return dec.isFinite() ? dec : new Decimal(0);
    } catch {
      return new Decimal(0);
    }
  }

  // Handle Prisma.Decimal or Decimal-like objects safely
  if (value && typeof value === 'object' && typeof value.toString === 'function') {
    try {
      const str = value.toString().trim();
      if (!str) return new Decimal(0);
      const dec = new Decimal(str);
      return dec.isFinite() ? dec : new Decimal(0);
    } catch {
      return new Decimal(0);
    }
  }

  try {
    const dec = new Decimal(value);
    return dec.isFinite() ? dec : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

/**
 * Helper methods for basic arithmetic returning JS numbers rounded to 2dp (ROUND_HALF_UP).
 */
export const math = {
  add: (a, b) => Number(toDecimal(a).plus(toDecimal(b)).toFixed(2)),
  sub: (a, b) => Number(toDecimal(a).minus(toDecimal(b)).toFixed(2)),
  mul: (a, b) => Number(toDecimal(a).times(toDecimal(b)).toFixed(2)),
  div: (a, b) => {
    const divisor = toDecimal(b);
    if (divisor.isZero()) return 0;
    return Number(toDecimal(a).dividedBy(divisor).toFixed(2));
  },
  round: (a) => Number(toDecimal(a).toFixed(2)),
  sum: (arr) => Number((arr || []).reduce((acc, val) => acc.plus(toDecimal(val)), new Decimal(0)).toFixed(2)),
};

/**
 * Allocates `totalAmount` proportionally by percentage across `items`
 * with exact remainder allocation to the last positive-percentage item
 * whenever percentages sum to 100% (within 0.0001).
 * Guarantees zero rupee/paisa drift (sum === totalAmount to Rs. 0.00).
 *
 * @param {number|string|Decimal} totalAmount
 * @param {Array<{ percentage: number|string|Decimal }>} items
 * @param {{ decimals?: number }} [options]
 * @returns {number[]}
 */
export function allocateShares(totalAmount, items = [], { decimals = 2 } = {}) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const dp = Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 ? decimals : 2;
  const totalDec = new Decimal(toDecimal(totalAmount).toFixed(dp));

  const pcts = items.map((item) => {
    const raw = typeof item === 'object' && item !== null ? item.percentage : item;
    return toDecimal(raw);
  });
  const totalPct = pcts.reduce((acc, p) => acc.plus(p), new Decimal(0));
  const isFullAllocation = totalPct.minus(100).abs().lte(new Decimal('0.0001'));

  let lastPositiveIdx = -1;
  pcts.forEach((p, idx) => {
    if (!p.isZero()) lastPositiveIdx = idx;
  });

  const shares = [];
  let allocated = new Decimal(0);

  for (let i = 0; i < pcts.length; i++) {
    if (isFullAllocation && i === lastPositiveIdx) {
      shares.push(Number(totalDec.minus(allocated).toFixed(dp)));
    } else {
      const share = new Decimal(totalDec.times(pcts[i]).dividedBy(100).toFixed(dp));
      allocated = allocated.plus(share);
      shares.push(Number(share.toFixed(dp)));
    }
  }
  return shares;
}
