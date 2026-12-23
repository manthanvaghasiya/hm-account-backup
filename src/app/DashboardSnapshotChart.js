'use client';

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
  const num = Number(item.amount || 0);
  return (
    <div className="rounded-xl surface-elevated px-3.5 py-2.5 text-xs border border-[var(--erp-border)] shadow-lg">
      <div className="font-semibold text-[var(--erp-text-primary)] mb-1">{item.name}</div>
      <div className="num text-sm font-bold" style={{ color: item.color }}>
        {num < 0 ? '-' : ''}₹{Math.abs(num).toLocaleString('en-IN')}
      </div>
      {item.helper && (
        <div className="text-[11px] text-[var(--erp-text-muted)] mt-0.5">{item.helper}</div>
      )}
    </div>
  );
}

/**
 * Renders the real all-time Financial Snapshot bar chart strictly from
 * server-aggregated dashboard figures (no fabricated prior-period data).
 */
export default function DashboardSnapshotChart({
  grossProfit = 0,
  partnerPayouts = 0,
  carExpenses = 0,
  officeExpenses = 0,
  trueNetProfit = 0,
}) {
  const data = [
    {
      name: 'Gross Profit',
      amount: Number(grossProfit || 0),
      color: '#0284c7',
      helper: 'Vehicle trading margin before overhead',
    },
    {
      name: 'Car Exp.',
      amount: Number(carExpenses || 0),
      color: '#8b75d7',
      helper: 'Reconditioning & repair spend',
    },
    {
      name: 'Partners',
      amount: Number(partnerPayouts || 0),
      color: '#d97706',
      helper: 'Partner share deducted from profit',
    },
    {
      name: 'Office Exp.',
      amount: Number(officeExpenses || 0),
      color: '#e11d48',
      helper: 'Showroom & operating expenses',
    },
    {
      name: 'Net Profit',
      amount: Number(trueNetProfit || 0),
      color: Number(trueNetProfit || 0) >= 0 ? '#059669' : '#e11d48',
      helper: 'Final showroom profit after all deductions',
    },
  ];

  return (
    <div className="w-full h-[240px] sm:h-[268px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 8, left: -8, bottom: 4 }} barCategoryGap="24%">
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
          <Bar dataKey="amount" radius={[8, 8, 2, 2]} maxBarSize={52}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
