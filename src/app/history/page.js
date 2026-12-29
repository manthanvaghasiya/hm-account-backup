import { getAllExpenses, getAllIncome } from '@/actions/history';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { BookOpen, Receipt, TrendingUp } from 'lucide-react';
import { cookies } from 'next/headers';
import LedgerTabs from './LedgerTabs';
import prisma from '@/lib/prisma';
import { getEffectiveGlobalMonth, getIstMonthBounds } from '@/lib/monthHelper';
import { math } from '@/lib/math';

import { PageHeader } from '@/components/ui';

export default async function HistoryPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/expenses');
  }

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);
  const { startDate: monthStart, endDate: monthEnd } = getIstMonthBounds(year, month);

  // Execute all 5 independent DB queries in parallel (cuts remote DB wait ~3-4x)
  const [
    { expenses },
    { income },
    accountsRaw,
    vehiclesRaw,
    soldVehiclesRaw,
  ] = await Promise.all([
    getAllExpenses(year, month),
    getAllIncome(year, month),
    prisma.account.findMany({
      orderBy: { type: 'asc' },
    }),
    prisma.vehicle.findMany({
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
        expenses: { select: { amount: true } },
      },
    }),
    prisma.vehicle.findMany({
      where: {
        status: 'SOLD',
        saleDate: {
          gte: monthStart,
          lte: monthEnd,
        },
      },
      include: {
        partnerships: true,
      },
    }),
  ]);

  const accounts = accountsRaw.map(acc => ({
    ...acc,
    openingBalance: Number(acc.openingBalance),
    profitShare: Number(acc.profitShare || 0)
  }));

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

  // Matches 4ff9840 cash-basis rule in profit.js & export.js (repairs are deducted in totalExpenses)
  const firmCarProfitThisMonth = soldVehiclesRaw.reduce((acc, car) => {
    const grossProfit = math.sub(car.salePrice || 0, car.purchasePrice || 0);
    const partnerProfitShare = (car.partnerships || []).reduce(
      (sum, p) => math.add(sum, math.div(math.mul(grossProfit, p.profitSharePercentage || 0), 100)),
      0
    );
    return math.add(acc, Math.max(0, math.sub(grossProfit, partnerProfitShare)));
  }, 0);

  const { calculateCashBasisExpense, calculateCashBasisIncome } = require('@/lib/cashBasis');

  // Calculate totals using the unified Cash-Basis module
  const totalExpenses = expenses?.reduce((sum, exp) => {
    return math.add(sum, calculateCashBasisExpense(exp, accountsRaw));
  }, 0) || 0;

  const rawOperatingIncome = income?.reduce((sum, inc) => {
    return math.add(sum, calculateCashBasisIncome(inc, accountsRaw));
  }, 0) || 0;

  const totalIncome = math.add(rawOperatingIncome, firmCarProfitThisMonth);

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

  const periodLabel = new Date(year, month, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });

  return (
    <div className="w-full max-w-7xl mx-auto px-2.5 py-3 sm:p-6 lg:p-8 flex flex-col gap-4 sm:gap-5 text-[var(--erp-text-primary)] pb-24 lg:pb-10">
      <PageHeader
        title="Ledger History & Rojmel"
        subtitle={`Monthly cash-basis income, expenses & reconciliation for ${periodLabel}.`}
        icon={BookOpen}
      />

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
