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
import ThemeToggle from '@/components/ThemeToggle';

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

  const { expenses } = await getRecentExpenses(targetDate);
  
  let accounts = [];
  let openingCash = 0;
  let closingCash = 0;
  let pendingExpenses = [];
  let staffWallet = null;
  let popularDescriptions = [];
  try {
    const rawDesc = await prisma.expense.groupBy({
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
    });
    popularDescriptions = rawDesc
      .filter(d => d.description && !d.description.startsWith('Auto-Entry:') && !d.description.startsWith('Token Received:'))
      .map(d => ({
        expenseType: d.expenseType,
        description: d.description.trim(),
        count: d._count.description
      }));
  } catch (e) {
    console.error('Failed to fetch popular descriptions:', e);
  }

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

  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

  const vehiclesRaw = await prisma.vehicle.findMany({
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

  return (
    <div className="w-full max-w-7xl mx-auto px-4 pt-1 md:p-8 flex flex-col gap-4 md:gap-8 text-slate-900 dark:text-slate-100 pb-24 md:pb-8">
      <div className="flex flex-col lg:flex-row lg:justify-between items-start lg:items-end gap-3 md:gap-4 border-b border-slate-200 dark:border-slate-800 pb-3 md:pb-5 mb-1 md:mb-6 sticky top-0 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-xl z-30 pt-1 md:pt-0 -mx-4 px-4 md:mx-0 md:px-0">
        <div className="w-full lg:w-auto">
          <div className="flex items-center justify-between w-full lg:w-auto">
            <div className="flex items-center gap-3 mb-1">
              <div className="w-8 h-8 md:w-10 md:h-10 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-lg flex items-center justify-center border border-indigo-100 dark:border-indigo-800">
                <Receipt size={18} className="md:w-5 md:h-5" />
              </div>
              <h1 className="text-xl md:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 m-0">Daily Transaction</h1>
            </div>
            <div className="lg:hidden">
              <ThemeToggle className="w-8 h-8 shrink-0" />
            </div>
          </div>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 m-0 font-medium ml-0 md:ml-13 mt-1.5 md:mt-0">Rapid data entry for month-end vendor bills and office costs.</p>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 w-full lg:w-auto">
          <div className="flex items-center gap-3 w-full sm:w-auto flex-shrink-0">
            <div className="flex-1 sm:flex-none">
              <DateSelector defaultDate={targetDate} />
            </div>

            {/* Mobile + New Button */}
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

          {isAdmin && (
            <div className="flex bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm w-full sm:w-auto overflow-hidden">
              <div className="pr-4 border-r border-slate-200 dark:border-slate-800 flex-1 sm:flex-none">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0.5 truncate">Opening Cash</div>
                <div className="text-lg font-black text-slate-700 dark:text-slate-200">₹{openingCash.toLocaleString('en-IN')}</div>
              </div>
              <div className="pl-4 flex-1 sm:flex-none">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0.5 truncate">Closing Cash</div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400">₹{closingCash.toLocaleString('en-IN')}</div>
              </div>
            </div>
          )}

          {!isAdmin && staffWallet && (
            <div className="flex bg-indigo-900 dark:bg-indigo-950/80 border border-indigo-800 dark:border-indigo-700/60 rounded-xl p-3 shadow-md w-full sm:w-auto flex-wrap gap-y-3">
              <div className="pr-4 border-r border-indigo-700/50 flex-1 sm:flex-none">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 mb-0.5 truncate">Cash Available</div>
                <div className="text-lg font-black text-emerald-300">₹{staffWallet.cashBalance.toLocaleString('en-IN')}</div>
              </div>
              <div className="px-4 border-r border-indigo-700/50 flex-1 sm:flex-none">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 mb-0.5 truncate">Bank Available</div>
                <div className="text-lg font-black text-emerald-300">₹{staffWallet.bankBalance.toLocaleString('en-IN')}</div>
              </div>
              <div className="pl-4 flex-1 sm:flex-none">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 mb-0.5 truncate">Total Spent Today</div>
                <div className="text-lg font-black text-white">₹{staffWallet.spent.toLocaleString('en-IN')}</div>
              </div>
            </div>
          )}
        </div>
      </div>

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
