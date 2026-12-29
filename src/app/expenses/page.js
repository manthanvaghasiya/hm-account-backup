import { getRecentExpenses, addExpense, getPendingExpenses, addTransfer, deleteExpense, updateExpense } from '@/actions/expenses';
import { getAccountBalances } from '@/actions/accounts';
import { getHistoricalCashBalances } from '@/actions/rojmel';
import { sellVehicle } from '@/actions/inventory';
import prisma from '@/lib/prisma';
import { parseRequestedMode } from '@/lib/paymentParser';
import ExpenseForm from './ExpenseForm';
import PendingApprovalsModal from './PendingApprovalsModal';
import MobileExpenseModal from './MobileExpenseModal';
import DateSelector from './DateSelector';
import TransactionActions from './TransactionActions';
import DailyExpenseList from './DailyExpenseList';
import { Receipt, Building2, Car, Wallet, Clock } from 'lucide-react';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import DiaryPad from '../components/DiaryPad';
import { PageHeader, InfoHint } from '@/components/ui';

export default async function ExpensesPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect('/login');
  const isAdmin = session.role === 'ADMIN';

  const awaitedParams = await searchParams;
  let defaultDateStr = '';
  if (!awaitedParams?.date) {
    const d = new Date();
    d.setUTCHours(d.getUTCHours() + 5);
    d.setUTCMinutes(d.getUTCMinutes() + 30);
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    defaultDateStr = `${year}-${month}-${day}`;
  }
  const targetDate = awaitedParams?.date || defaultDateStr;

  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

  // Kick off independent queries in parallel to cut remote DB latency ~3x
  const vehiclesPromise = prisma.vehicle.findMany({
    where: {
      OR: [
        { status: 'IN_STOCK' },
        {
          status: 'SOLD',
          saleDate: { gte: sixtyDaysAgo }
        }
      ]
    },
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
      tokens: {
        where: { status: 'ACTIVE' },
        select: { id: true, amount: true, customerName: true }
      }
    }
  });

  const popularDescPromise = prisma.expense.groupBy({
    by: ['expenseType', 'description'],
    _count: { description: true },
    where: {
      status: { not: 'REJECTED' },
      description: { not: '' }
    },
    orderBy: {
      _count: { description: 'desc' }
    },
    take: 100
  }).catch((e) => {
    console.error('Failed to fetch popular descriptions:', e);
    return [];
  });

  const [{ expenses }, rawDesc] = await Promise.all([
    getRecentExpenses(targetDate),
    popularDescPromise,
  ]);

  let accounts = [];
  let openingCash = 0;
  let closingCash = 0;
  let pendingExpenses = [];
  let staffWallet = null;
  const popularDescriptions = (rawDesc || [])
    .filter(d => d.description && !d.description.startsWith('Auto-Entry:') && !d.description.startsWith('Token Received:'))
    .map(d => ({
      expenseType: d.expenseType,
      description: d.description.trim(),
      count: d._count.description
    }));

  if (isAdmin) {
    const [accRes, cashRes, pendRes] = await Promise.all([
      getAccountBalances(),
      getHistoricalCashBalances(targetDate),
      getPendingExpenses()
    ]);
    if (accRes.success) accounts = accRes.accounts;
    if (cashRes.success) {
      openingCash = cashRes.openingCash;
      closingCash = cashRes.closingCash;
    }
    if (pendRes.success) pendingExpenses = pendRes.expenses;
  } else {
    // For STAFF: fetch only sanitized accounts without balances for select dropdowns
    accounts = await prisma.account.findMany({
      select: { id: true, name: true, type: true },
      orderBy: { name: 'asc' }
    });

    // STAFF logic: get their specific account balance and diary note
    const dbUser = await prisma.user.findUnique({ 
      where: { id: session?.userId }, 
      select: { accountId: true, diaryNote: true } 
    });
    staffWallet = { balance: 0, spent: 0, diaryNote: dbUser?.diaryNote || '' };
    if (dbUser?.accountId) {
      const staffAccount = await prisma.account.findUnique({
        where: { id: dbUser.accountId }
      });
      if (staffAccount) {
        // Calculate total spent by staff (approved + pending expenses submitted by them)
        const totalSpent = expenses.reduce((sum, exp) => {
          const parsed = parseRequestedMode(exp.requestedMode);
          if (parsed.isSplit) {
            const staffSplitsSum = parsed.payments
              .filter(p => p.mode === 'CASH' || p.mode === 'BANK')
              .reduce((acc, p) => acc + Number(p.amount || 0), 0);
            return sum + staffSplitsSum;
          } else if (parsed.singleMode === 'CASH' || parsed.singleMode === 'BANK') {
            return sum + Number(exp.amount || 0);
          }
          return sum + Number(exp.amount || 0);
        }, 0);
        
        // Calculate breakdown of Cash vs Bank Upad
        const staffTxs = await prisma.transaction.findMany({
          where: { accountId: dbUser.accountId }
        });
        
        let cashBalance = Number(staffAccount.openingBalance || 0) * -1;
        let bankBalance = 0;
        let totalCurrentBalance = Number(staffAccount.openingBalance || 0);
        
        staffTxs.forEach(t => {
          const amt = Number(t.amount);
          if (t.type === 'CREDIT') totalCurrentBalance += amt;
          else totalCurrentBalance -= amt;

          if (t.category !== 'SALARY') {
            const isDebtIncrease = t.type === 'DEBIT'; // advance received
            const isDebtDecrease = t.type === 'CREDIT'; // expense spent
            
            if (t.transactionMode === 'CASH') {
              if (isDebtIncrease) cashBalance += amt;
              else if (isDebtDecrease) cashBalance -= amt;
            } else if (t.transactionMode === 'BANK') {
              if (isDebtIncrease) bankBalance += amt;
              else if (isDebtDecrease) bankBalance -= amt;
            }
          }
        });
        
        staffWallet = {
          balance: totalCurrentBalance * -1,
          cashBalance: Math.max(0, cashBalance),
          bankBalance: Math.max(0, bankBalance),
          spent: totalSpent,
          diaryNote: dbUser?.diaryNote || ''
        };
      }
    }
  }

  const vehiclesRaw = await vehiclesPromise;

  const vehicles = vehiclesRaw.map(v => {
    const totalExpenses = v.expenses.reduce((sum, exp) => sum + Number(exp.amount), 0);
    const legacyExp = Number(v.legacyExpenses || 0);
    const totalCost = Number(v.purchasePrice || 0) + totalExpenses + legacyExp;
    return {
      id: v.id,
      make: v.make,
      model: v.model,
      year: v.year,
      registration: v.registration ? v.registration.toUpperCase() : null,
      status: v.status,
      totalCost,
      tokens: v.tokens.map(t => ({
        id: t.id,
        amount: Number(t.amount),
        customerName: t.customerName
      }))
    };
  });

  const netCashChange = Number(closingCash || 0) - Number(openingCash || 0);

  return (
    <div className="w-full max-w-7xl mx-auto px-2.5 py-3 sm:p-6 lg:p-8 flex flex-col gap-4 sm:gap-6 text-[var(--erp-text-primary)] pb-24 lg:pb-10">
      <PageHeader
        title="Daily Transactions"
        subtitle={`Rapid entry for expenses, income, transfers & vendor bills · ${targetDate}.`}
        icon={Receipt}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateSelector defaultDate={targetDate} />
            <MobileExpenseModal
              vehicles={vehicles}
              accounts={accounts || []}
              addExpenseAction={addExpense}
              addTransferAction={addTransfer}
              sellVehicleAction={sellVehicle}
              isAdmin={isAdmin}
              staffWallet={staffWallet}
              popularDescriptions={popularDescriptions}
            />
            {isAdmin && (
              <PendingApprovalsModal pendingExpenses={pendingExpenses} accounts={accounts} />
            )}
          </div>
        }
      />

      {/* Daily Cash Snapshot Strip (Admin) */}
      {isAdmin && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl surface-card p-4">
            <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)]">
              Opening Cash
              <InfoHint text="Total showroom cash balance at the start of the selected date." />
            </div>
            <div className="num text-xl sm:text-2xl font-bold text-[var(--erp-text-primary)] mt-1">
              ₹{Number(openingCash || 0).toLocaleString('en-IN')}
            </div>
          </div>

          <div className="rounded-2xl surface-card p-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)]">
              Net Cash Movement
            </div>
            <div
              className={`num text-xl sm:text-2xl font-bold mt-1 ${
                netCashChange >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'
              }`}
            >
              {netCashChange >= 0 ? '+' : '-'}₹{Math.abs(netCashChange).toLocaleString('en-IN')}
            </div>
          </div>

          <div className="rounded-2xl surface-card p-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--erp-success)]">
              Closing Cash
            </div>
            <div className="num text-xl sm:text-2xl font-bold text-[var(--erp-success)] mt-1">
              ₹{Number(closingCash || 0).toLocaleString('en-IN')}
            </div>
          </div>

          <div className="rounded-2xl surface-card p-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)]">
              Pending Approvals
            </div>
            <div
              className={`num text-xl sm:text-2xl font-bold mt-1 ${
                pendingExpenses.length > 0
                  ? 'text-[var(--erp-warning)]'
                  : 'text-[var(--erp-text-primary)]'
              }`}
            >
              {pendingExpenses.length}
            </div>
          </div>
        </div>
      )}

      {/* Staff Wallet Strip */}
      {!isAdmin && staffWallet && (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-2xl surface-card p-3.5 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] truncate">
              Cash Available
            </div>
            <div className="num text-lg sm:text-2xl font-bold text-[var(--erp-success)] mt-1">
              ₹{Number(staffWallet.cashBalance || 0).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="rounded-2xl surface-card p-3.5 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] truncate">
              Bank Available
            </div>
            <div className="num text-lg sm:text-2xl font-bold text-[var(--erp-info)] mt-1">
              ₹{Number(staffWallet.bankBalance || 0).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="rounded-2xl surface-card p-3.5 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] truncate">
              Spent Today
            </div>
            <div className="num text-lg sm:text-2xl font-bold text-[var(--erp-text-primary)] mt-1">
              ₹{Number(staffWallet.spent || 0).toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8">
        {/* ADD EXPENSE FORM (CLIENT COMPONENT - HIDDEN ON MOBILE) */}
        <div className="hidden lg:block lg:col-span-1">
          <ExpenseForm vehicles={vehicles} accounts={accounts || []} addExpenseAction={addExpense} addTransferAction={addTransfer} sellVehicleAction={sellVehicle} isAdmin={isAdmin} staffWallet={staffWallet} popularDescriptions={popularDescriptions} />
        </div>

        {/* EXPENSES LEDGER */}
        <div className="lg:col-span-2 order-2 lg:order-2 flex flex-col gap-3">
          {!isAdmin && <DiaryPad initialNote={staffWallet?.diaryNote || ''} />}
          <h2 className="border-b border-slate-200 dark:border-slate-800 pb-3 mb-3 text-lg font-bold text-slate-900 dark:text-slate-100">Recent Transactions Ledger</h2>
          <DailyExpenseList
            expenses={expenses}
            accounts={accounts}
            vehicles={vehicles}
            isAdmin={isAdmin}
            deleteExpenseAction={deleteExpense}
            updateExpenseAction={updateExpense}
          />
        </div>
      </div>
    </div>
  );
}
