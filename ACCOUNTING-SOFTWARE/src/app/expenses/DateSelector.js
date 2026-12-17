'use client';

import { useRouter } from 'next/navigation';

export default function DateSelector({ defaultDate }) {
  const router = useRouter();
  
  const handleChange = (e) => {
    const val = e.target.value;
    if (val) {
      router.push(`/expenses?date=${val}`);
    } else {
      router.push('/expenses');
    }
  };

  return (
    <input 
      key={defaultDate}
      type="date" 
      defaultValue={defaultDate}
      onChange={handleChange}
      className="w-full sm:w-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-bold shadow-sm"
    />
  );
}
