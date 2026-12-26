'use client';

import { useState } from 'react';

function formatIndianInput(val) {
  if (val === undefined || val === null || val === '') {
    return { raw: '', display: '' };
  }

  // Strip non-numeric characters except decimal point (handles ₹, Rs., commas, spaces)
  let numericString = String(val).replace(/[^0-9.]/g, '');
  if (!numericString) {
    return { raw: '', display: '' };
  }

  // Prevent multiple decimal points & cap fractional precision at 2dp (paise)
  const parts = numericString.split('.');
  const hasDecimal = parts.length > 1;
  let intPart = parts[0].replace(/^0+(?=\d)/, '');
  const decPart = hasDecimal ? parts.slice(1).join('').slice(0, 2) : '';

  if (hasDecimal) {
    if (!intPart) intPart = '0';
    numericString = `${intPart}.${decPart}`;
  } else {
    numericString = intPart;
  }

  // Format integer part directly via Indian regex (safe for ₹5 Cr+ and >15 digits)
  const lastThree = intPart.length > 3 ? intPart.slice(-3) : intPart;
  const otherDigits = intPart.length > 3 ? intPart.slice(0, -3) : '';
  const formattedInt = otherDigits
    ? `${otherDigits.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}`
    : lastThree;

  return {
    raw: numericString,
    display: hasDecimal ? `${formattedInt}.${decPart}` : formattedInt,
  };
}

export default function IndianNumberInput({ name, required, placeholder, defaultValue, className, step, onChange }) {
  const [prevDefault, setPrevDefault] = useState(defaultValue);
  const initial = formatIndianInput(defaultValue);
  const [displayValue, setDisplayValue] = useState(initial.display);
  const [rawValue, setRawValue] = useState(initial.raw);

  // React-recommended render-time sync when defaultValue prop changes (no cascading effect)
  if (defaultValue !== prevDefault) {
    setPrevDefault(defaultValue);
    const next = formatIndianInput(defaultValue);
    setRawValue(next.raw);
    setDisplayValue(next.display);
  }

  const handleChange = (e) => {
    const next = formatIndianInput(e.target.value);
    setRawValue(next.raw);
    setDisplayValue(next.display);
    if (onChange) onChange(next.raw);
  };

  return (
    <>
      <input
        type="text"
        inputMode="decimal"
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        required={required}
        className={className}
      />
      <input
        type="hidden"
        name={name}
        value={rawValue}
        step={step}
      />
    </>
  );
}
