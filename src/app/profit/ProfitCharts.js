'use client';

import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';

function formatCompactInr(val) {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(0)}k`;
  return `${sign}₹${abs}`;
}

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  const raw = Number(item.rawValue || 0);
  return (
    <div className="rounded-xl surface-elevated px-3.5 py-2.5 text-xs border border-[var(--erp-border)] shadow-lg">
      <div className="flex items-center gap-2 mb-1">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
        <span className="font-semibold text-[var(--erp-text-primary)]">{item.name}</span>
      </div>
      <div className="num text-base font-bold" style={{ color: item.color }}>
        {raw < 0 ? '-' : ''}₹{Math.abs(raw).toLocaleString('en-IN')}
      </div>
      {item.helper && (
        <div className="text-[11px] text-[var(--erp-text-muted)] mt-0.5">{item.helper}</div>
      )}
    </div>
  );
}

export default function ProfitCharts({ data }) {
  const [hiddenKeys, setHiddenKeys] = useState([]);

  const allSeries = useMemo(() => {
    if (!data) return [];
    const netVal = Number(data.netProfit || 0);
    return [
      {
        key: 'gross',
        name: 'Gross Car Profit',
        value: Math.abs(Number(data.totalGrossProfit || 0)),
        rawValue: Number(data.totalGrossProfit || 0),
        color: '#059669',
        helper: 'Trading profit on cars sold this period',
      },
      {
        key: 'office',
        name: 'Office Expenses',
        value: Math.abs(Number(data.totalOfficeExpenseAmount || 0)),
        rawValue: Number(data.totalOfficeExpenseAmount || 0),
        color: '#e11d48',
        helper: 'Rent, salary & running showroom costs',
      },
      {
        key: 'repairs',
        name: 'Car Repairs',
        value: Math.abs(Number(data.totalCarExpenseAmount || 0)),
        rawValue: Number(data.totalCarExpenseAmount || 0),
        color: '#d97706',
        helper: 'Reconditioning & workshop bills',
      },
      {
        key: 'advances',
        name: 'Staff & Advances',
        value: Math.abs(Number(data.totalAdvanceAmount || 0)),
        rawValue: Number(data.totalAdvanceAmount || 0),
        color: '#0284c7',
        helper: 'Advances paid out this period',
      },
      {
        key: 'net',
        name: netVal < 0 ? 'Net Loss' : 'Net Profit',
        value: Math.abs(netVal),
        rawValue: netVal,
        color: netVal < 0 ? '#be123c' : '#6d4fc4',
        helper: 'Remaining operating profit for the period',
      },
    ];
  }, [data]);

  if (!data) return null;

  const visibleSeries = allSeries.filter((s) => !hiddenKeys.includes(s.key));

  const toggleKey = (key) => {
    setHiddenKeys((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (allSeries.length - prev.length <= 1) return prev; // Keep at least 1 bar visible
      return [...prev, key];
    });
  };

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="w-full h-[250px] sm:h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={visibleSeries}
            margin={{ top: 10, right: 8, left: -8, bottom: 4 }}
            barCategoryGap="24%"
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.22)" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: 'var(--erp-text-muted)', fontWeight: 500 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={formatCompactInr}
              tick={{ fontSize: 11, fill: 'var(--erp-text-muted)' }}
              axisLine={false}
              tickLine={false}
              width={58}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(139,117,215,0.08)', radius: 8 }} />
            <Bar dataKey="value" radius={[8, 8, 2, 2]} maxBarSize={56}>
              {visibleSeries.map((entry) => (
                <Cell key={entry.key} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Interactive Legend Toggles */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2 border-t border-[var(--erp-border)]">
        {allSeries.map((s) => {
          const isHidden = hiddenKeys.includes(s.key);
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => toggleKey(s.key)}
              aria-pressed={!isHidden}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                isHidden
                  ? 'opacity-45 bg-[var(--erp-surface-subtle)] border-[var(--erp-border)] text-[var(--erp-text-muted)] line-through'
                  : 'bg-[var(--erp-surface-subtle)]/70 border-[var(--erp-border)] text-[var(--erp-text-secondary)] hover:border-[var(--erp-border-strong)]'
              }`}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
              <span>{s.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
