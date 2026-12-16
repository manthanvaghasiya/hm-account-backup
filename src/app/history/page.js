import { getAllExpenses, getAllIncome } from '@/actions/history';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { BookOpen, Receipt, TrendingUp } from 'lucide-react';
import { cookies } from 'next/headers';
import LedgerTabs from './LedgerTabs';
import prisma from '@/lib/prisma';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';

import ThemeToggle from '@/components/ThemeToggle';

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

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 pt-1 md:p-8 flex flex-col gap-3 md:gap-8 text-slate-900 dark:text-slate-100 pb-24 md:pb-8">
      <div className="flex justify-between items-center md:items-end gap-2 md:gap-4 border-b border-slate-200 dark:border-slate-800 pb-2.5 md:pb-5 mb-1 md:mb-6 sticky top-0 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-xl z-30 pt-1 md:pt-0 -mx-3 px-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0">
        <div>
          <div className="flex items-center gap-2.5 mb-0.5 md:mb-1">
            <div className="w-8 h-8 md:w-10 md:h-10 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-lg flex items-center justify-center border border-indigo-100 dark:border-indigo-900/50 shadow-2xs">
              <BookOpen size={16} className="md:w-5 md:h-5" />
            </div>
            <h1 className="text-xl md:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 m-0">Ledger History</h1>
          </div>
          <p className="text-[11px] md:text-sm text-slate-500 dark:text-slate-400 m-0 font-medium ml-10 md:ml-13">Monthly cash & bank ledger movements</p>
        </div>
        <div className="flex items-center gap-1.5 md:hidden">
          <ThemeToggle compact={true} />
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
