import { getAllExpenses, getAllIncome } from '@/actions/history';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { BookOpen, Receipt, TrendingUp } from 'lucide-react';
import { cookies } from 'next/headers';
import LedgerTabs from './LedgerTabs';
import prisma from '@/lib/prisma';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';

import { PageHeader, InfoHint } from '@/components/ui';

export default async function HistoryPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/expenses');
  }

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);

  const { expenses } = await getAllExpenses(year, month);
  const { income } = await getAllIncome(year, month);

  const accountsRaw = await prisma.account.findMany({
    orderBy: { type: 'asc' }
  });
  const accounts = accountsRaw.map(acc => ({
    ...acc,
    openingBalance: Number(acc.openingBalance),
    profitShare: Number(acc.profitShare || 0)
  }));

  const vehiclesRaw = await prisma.vehicle.findMany({
    where: { status: 'IN_STOCK' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      make: true,
      model: true,
      year: true,
      registration: true,
      status: true,
      purchasePrice: true,
      legacyExpenses: true,
      expenses: { select: { amount: true } }
    }
  });

  const vehicles = vehiclesRaw.map(v => {
    const totalExpenses = v.expenses.reduce((sum, exp) => sum + Number(exp.amount), 0);
    const legacyExp = Number(v.legacyExpenses || 0);
    const totalCost = Number(v.purchasePrice || 0) + totalExpenses + legacyExp;
    return {
      id: v.id,
      make: v.make,
      model: v.model,
      year: v.year,
      registration: v.registration,
      status: v.status,
      totalCost
    };
  });

  const soldVehiclesRaw = await prisma.vehicle.findMany({
    where: {
      status: 'SOLD',
      saleDate: {
        gte: new Date(year, month, 1),
        lte: new Date(year, month + 1, 0, 23, 59, 59, 999)
      }
    },
    include: {
      partnerships: true
    }
  });

  const firmCarProfitThisMonth = soldVehiclesRaw.reduce((acc, car) => {
    const partnerProfitShare = (car.partnerships || []).reduce((sum, p) => sum + (Math.round((Number(car.profit || 0) * (Number(p.profitSharePercentage) / 100)) * 100) / 100), 0);
    const grossProfit = Number(car.salePrice || 0) - Number(car.purchasePrice || 0);
    return acc + Math.max(0, (grossProfit - partnerProfitShare));
  }, 0);

  const { calculateCashBasisExpense, calculateCashBasisIncome } = require('@/lib/cashBasis');

  // Calculate totals using the unified Cash-Basis module
  const totalExpenses = expenses?.reduce((sum, exp) => {
    return sum + calculateCashBasisExpense(exp, accountsRaw);
  }, 0) || 0;

  const rawOperatingIncome = income?.reduce((sum, inc) => {
    return sum + calculateCashBasisIncome(inc, accountsRaw);
  }, 0) || 0;

  const totalIncome = rawOperatingIncome + firmCarProfitThisMonth;

  const soldVehicles = soldVehiclesRaw.map(v => ({
    id: v.id,
    make: v.make,
    model: v.model,
    year: v.year,
    registration: v.registration,
    salePrice: Number(v.salePrice || 0),
    purchasePrice: Number(v.purchasePrice || 0),
    profit: Number(v.profit || 0),
    saleDate: v.saleDate,
    customerName: v.customerName,
    grossProfit: Number(v.salePrice || 0) - Number(v.purchasePrice || 0)
  }));

  const netPeriodFlow = Number(totalIncome || 0) - Number(totalExpenses || 0);
  const periodLabel = new Date(year, month, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });

  return (
    <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-6 text-[var(--erp-text-primary)] pb-24 lg:pb-10">
      <PageHeader
        title="Ledger History & Rojmel"
        subtitle={`Monthly cash-basis income, expenses & reconciliation for ${periodLabel}.`}
        icon={BookOpen}
      />

      {/* Rojmel Reconciliation Equation Strip */}
      <div className="rounded-2xl surface-card p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div className="rounded-xl bg-[var(--erp-success-soft)] border border-[var(--erp-success-border)] px-4 py-3">
          <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--erp-success)]">
            ↗ Total Inflow (Income)
            <InfoHint text="Operating income plus firm car profit realized on cash basis this month." />
          </div>
          <div className="num text-xl sm:text-2xl font-bold text-[var(--erp-success)] mt-1">
            ₹{Number(totalIncome || 0).toLocaleString('en-IN')}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--erp-danger-soft)] border border-[var(--erp-danger-border)] px-4 py-3">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--erp-danger)]">
            ↙ − Total Outflow (Expenses)
          </div>
          <div className="num text-xl sm:text-2xl font-bold text-[var(--erp-danger)] mt-1">
            ₹{Number(totalExpenses || 0).toLocaleString('en-IN')}
          </div>
        </div>

        <div
          className={`rounded-xl border px-4 py-3 ${
            netPeriodFlow >= 0
              ? 'bg-[var(--erp-accent-soft)] border-[var(--erp-accent-border)]'
              : 'bg-[var(--erp-danger-soft)] border-[var(--erp-danger-border)]'
          }`}
        >
          <div
            className={`text-[10.5px] font-semibold uppercase tracking-wider ${
              netPeriodFlow >= 0 ? 'text-[var(--erp-accent)]' : 'text-[var(--erp-danger)]'
            }`}
          >
            = Net Monthly Flow
          </div>
          <div
            className={`num text-xl sm:text-2xl font-bold mt-1 ${
              netPeriodFlow >= 0 ? 'text-[var(--erp-accent)]' : 'text-[var(--erp-danger)]'
            }`}
          >
            {netPeriodFlow >= 0 ? '+' : '-'}₹{Math.abs(netPeriodFlow).toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Summary Cards and Transaction List are handled by the Client Component */}
      <LedgerTabs
        income={income}
        expenses={expenses}
        totalIncome={totalIncome}
        totalExpenses={totalExpenses}
        accounts={accounts}
        vehicles={vehicles}
        soldVehicles={soldVehicles}
      />
    </div>
  );
}
