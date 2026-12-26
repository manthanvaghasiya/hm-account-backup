import Decimal from 'decimal.js';

export const handleAmountFormat = (val) => {
  if (val === null || val === undefined || val === '') return '';
  let lowerVal = val.toString().replace(/₹/g, '').replace(/\bRs\.?/gi, '').trim().toLowerCase();
  if (!lowerVal || lowerVal === 'infinity' || lowerVal === '-infinity' || lowerVal === 'nan') return '';

  let multiplier = 1;
  if (lowerVal.endsWith('cr')) {
    multiplier = 10000000;
    lowerVal = lowerVal.slice(0, -2);
  } else if (lowerVal.endsWith('k')) {
    multiplier = 1000;
    lowerVal = lowerVal.slice(0, -1);
  } else if (lowerVal.endsWith('l')) {
    multiplier = 100000;
    lowerVal = lowerVal.slice(0, -1);
  }

  const cleanVal = lowerVal.replace(/[^0-9.]/g, '');
  if (!cleanVal) return '';

  const parts = cleanVal.split('.');
  let numberPart = parts[0].replace(/^0+(?=\d)/, '') || (parts.length > 1 ? '0' : '');
  let decimalPart = parts.length > 1 ? '.' + parts[1].substring(0, 2) : '';

  if (multiplier > 1) {
    try {
      const normalized = parts.length > 1 ? `${parts[0] || '0'}.${parts[1]}` : parts[0];
      const dec = new Decimal(normalized).times(multiplier);
      if (!dec.isFinite()) return '';
      const fixed = dec.toFixed(2).replace(/\.?0+$/, '');
      const fParts = fixed.split('.');
      numberPart = fParts[0];
      decimalPart = fParts.length > 1 ? '.' + fParts[1] : '';
    } catch {
      return '';
    }
  }

  if (!numberPart) return '';

  // Format integer part strictly with Indian numbering system commas
  const lastThree = numberPart.length > 3 ? numberPart.substring(numberPart.length - 3) : numberPart;
  const otherNumbers = numberPart.length > 3 ? numberPart.substring(0, numberPart.length - 3) : '';
  const formattedNumber = otherNumbers !== ''
    ? otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree
    : lastThree;

  return formattedNumber + decimalPart;
};
