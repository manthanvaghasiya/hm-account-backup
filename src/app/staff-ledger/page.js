import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { cookies } from 'next/headers';
import { BookOpen, Wallet, Clock, Car, Building2 } from 'lucide-react';
import { getAccountBalances } from '@/actions/accounts';
import { parseRequestedMode } from '@/lib/paymentParser';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';
import ThemeToggle from '@/components/ThemeToggle';

export const metadata = {
  title: 'My Monthly Ledger | Hariram Accounting',
};

export default async function StaffLedgerPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  // Only STAFF can access this (or ADMIN checking it out)
  if (!session) {
    redirect('/login');
  }

  // Find the user's linked account
  const dbUser = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { accountId: true }
  });

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);

  const startDate = new Date(year, month, 1);
  const endDate = new Date(year, month + 1, 0, 23, 59, 59, 999);

  const { accounts } = await getAccountBalances(year, month);
  let previousCarryOver = 0;
  if (dbUser?.accountId) {
    const acc = accounts.find(a => a.id === dbUser.accountId);
    if (acc) {
      // In this system, negative balance means they owe us money (Upad)
      previousCarryOver = (Number(acc.openingBalance) || 0) * -1;
    }
  }

  const expensesRaw = await prisma.expense.findMany({
    where: {
      submittedById: session.userId,
      date: {
        gte: startDate,
        lte: endDate
      }
    },
    orderBy: { date: 'desc' },
    include: {
      vehicle: true
    }
  });

  // Fetch Advances given to this staff member (Internal Transfers to their account)
  let advancesRaw = [];
  if (dbUser?.accountId) {
      advancesRaw = await prisma.transaction.findMany({
        where: {
          accountId: dbUser.accountId,
          OR: [
            { category: 'INTERNAL_TRANSFER', type: 'CREDIT' },
            { category: 'UPAD_WITHDRAWAL', type: 'DEBIT' },
            { category: 'UPAD_REPAYMENT', type: 'CREDIT' },
            { category: 'SALARY' }
          ],
          date: {
            gte: startDate,
            lte: endDate
          }
        },
        orderBy: { date: 'desc' }
      });
    }

    const baseTransactions = [
      ...expensesRaw.map(exp => {
        let splits = [];
        const parsed = parseRequestedMode(exp.requestedMode || exp.paymentSource);
        if (parsed.isSplit) {
          splits = parsed.payments.map(p => ({ mode: p.mode, amount: Number(p.amount), accountId: p.accountId }));
        }
        
        let expMode = splits.length > 0 ? splits[0].mode : 'CASH';
        if (splits.length === 0) splits = [{ mode: expMode, amount: Number(exp.amount) }];

        return {
          ...exp,
          amount: Number(exp.amount),
          vehicle: exp.vehicle
            ? {
                id: exp.vehicle.id,
                make: exp.vehicle.make,
                model: exp.vehicle.model,
                year: exp.vehicle.year,
                registration: exp.vehicle.registration,
              }
            : null,
          _type: 'EXPENSE',
          mode: expMode,
          splits: splits
        };
      }),
      ...advancesRaw.map(adv => ({
        id: adv.id,
        date: adv.date,
        expenseType: adv.category === 'SALARY' ? 'SALARY' : adv.category === 'UPAD_REPAYMENT' ? 'REPAYMENT' : 'ADVANCE',
        amount: Number(adv.amount),
        description: adv.description,
        status: 'APPROVED', // Advances/Repayments are instantly approved transfers
        _type: adv.category === 'SALARY' ? 'SALARY' : adv.category === 'UPAD_REPAYMENT' ? 'REPAYMENT' : 'ADVANCE',
        mode: adv.transactionMode || 'CASH',
        splits: [{ mode: adv.transactionMode || 'CASH', amount: Number(adv.amount) }]
      }))
    ];

    if (previousCarryOver > 0) {
      baseTransactions.push({
        id: 'carryover',
        date: new Date(year, month, 1, 0, 0, 1),
        expenseType: 'ADVANCE',
        amount: previousCarryOver,
        description: 'Previous Month Carryover',
        status: 'APPROVED',
        _type: 'ADVANCE',
        mode: 'CASH',
        isCarryOver: true,
        splits: [{ mode: 'CASH', amount: previousCarryOver }]
      });
    }

    const allTransactions = baseTransactions.sort((a, b) => new Date(b.date) - new Date(a.date));

    // Calculate totals using splits
    const totalApproved = allTransactions
      .filter(e => e._type === 'EXPENSE' && e.status === 'APPROVED' && !e.isCarryOver)
      .reduce((sum, e) => {
        const staffSplitsSum = e.splits?.filter(s => s.mode === 'CASH' || s.mode === 'BANK').reduce((acc, s) => acc + s.amount, 0) || 0;
        return sum + staffSplitsSum;
      }, 0);
      
    const cashApproved = allTransactions
      .filter(e => e._type === 'EXPENSE' && e.status === 'APPROVED' && !e.isCarryOver)
      .reduce((sum, e) => sum + (e.splits?.filter(s => s.mode === 'CASH').reduce((acc, s) => acc + s.amount, 0) || 0), 0);
      
    const bankApproved = allTransactions
      .filter(e => e._type === 'EXPENSE' && e.status === 'APPROVED' && !e.isCarryOver)
      .reduce((sum, e) => sum + (e.splits?.filter(s => s.mode === 'BANK').reduce((acc, s) => acc + s.amount, 0) || 0), 0);

    const totalPending = allTransactions
      .filter(e => e._type === 'EXPENSE' && e.status === 'PENDING' && !e.isCarryOver)
      .reduce((sum, e) => {
        const staffSplitsSum = e.splits?.filter(s => s.mode === 'CASH' || s.mode === 'BANK').reduce((acc, s) => acc + s.amount, 0) || 0;
        return sum + staffSplitsSum;
      }, 0);

    const totalAdvances = allTransactions
      .filter(e => e._type === 'ADVANCE' && !e.isCarryOver)
      .reduce((sum, e) => sum + e.amount, 0);
      
    const cashAdvances = allTransactions
      .filter(e => e._type === 'ADVANCE' && e.mode === 'CASH' && !e.isCarryOver)
      .reduce((sum, e) => sum + e.amount, 0);
      
    const bankAdvances = allTransactions
      .filter(e => e._type === 'ADVANCE' && e.mode === 'BANK' && !e.isCarryOver)
      .reduce((sum, e) => sum + e.amount, 0);

    const totalRepayments = allTransactions
      .filter(e => e._type === 'REPAYMENT' && !e.isCarryOver)
      .reduce((sum, e) => sum + e.amount, 0);
      
    const cashRepayments = allTransactions
      .filter(e => e._type === 'REPAYMENT' && e.mode === 'CASH' && !e.isCarryOver)
      .reduce((sum, e) => sum + e.amount, 0);
      
    const bankRepayments = allTransactions
      .filter(e => e._type === 'REPAYMENT' && e.mode === 'BANK' && !e.isCarryOver)
      .reduce((sum, e) => sum + e.amount, 0);

    const totalSalary = allTransactions
      .filter(e => e._type === 'SALARY' && !e.isCarryOver)
      .reduce((sum, e) => sum + e.amount, 0);

    const netUpadAvailable = previousCarryOver + totalAdvances - totalApproved - totalRepayments;
    
    // We assume previousCarryOver is fully Cash because historical data didn't track it.
    const netCashUpad = previousCarryOver + cashAdvances - cashApproved - cashRepayments;
    const netBankUpad = bankAdvances - bankApproved - bankRepayments;

    // Sort all transactions by date descending
    const sortedTransactions = [...allTransactions].sort((a, b) => new Date(b.date) - new Date(a.date));

    const monthName = new Date(year, month).toLocaleString('en-US', { month: 'long', year: 'numeric' });

    return (
    <div className="w-full px-4 pt-1 pb-4 md:p-8 flex flex-col gap-6 text-slate-900 dark:text-slate-100">
      <div className="flex justify-between items-center md:items-end gap-4 border-b border-slate-200 dark:border-slate-800 pb-3 md:pb-5 sticky top-0 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-xl z-30 pt-1 md:pt-0 -mx-4 px-4 md:mx-0 md:px-0">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-lg flex items-center justify-center border border-indigo-100 dark:border-indigo-900/50 shadow-sm">
              <BookOpen size={20} />
            </div>
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 m-0">My Monthly Ledger</h1>
          </div>
          <p className="text-slate-500 dark:text-slate-400 m-0 font-medium ml-13">All your transactions for {monthName}</p>
        </div>
        <div className="flex items-center gap-1.5 md:hidden">
          <ThemeToggle compact={true} />
        </div>
      </div>

      {/* Stat Cards - Native Mobile Layout */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 md:gap-4">
        {/* Total Salary */}
        <div className="col-span-2 md:col-span-1 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900/50 rounded-xl p-3 md:p-5 shadow-sm flex items-center gap-3">
          <div className="p-2 md:p-3 bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 rounded-lg">
            <BookOpen size={20} className="md:w-6 md:h-6" />
          </div>
          <div>
            <div className="text-[10px] md:text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-0.5">Salary Received</div>
            <div className="text-xl md:text-2xl font-black text-indigo-700 dark:text-indigo-300 leading-none">₹{totalSalary.toLocaleString('en-IN')}</div>
          </div>
        </div>

        {/* Total Advance */}
        <div className="col-span-2 md:col-span-1 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900/50 rounded-xl p-3 md:p-5 shadow-sm flex flex-col justify-center gap-1">
          <div className="text-[9px] md:text-xs font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400">Upad/Advance Received</div>
          <div className="text-lg md:text-2xl font-black text-blue-700 dark:text-blue-300 leading-none">₹{totalAdvances.toLocaleString('en-IN')}</div>
          <div className="flex justify-between items-center mt-1.5 text-[9px] md:text-[10px] font-bold text-blue-800 dark:text-blue-200 bg-blue-100/50 dark:bg-blue-900/40 p-1.5 rounded">
            <span>Cash: ₹{cashAdvances.toLocaleString('en-IN')}</span>
            <span>Bank: ₹{bankAdvances.toLocaleString('en-IN')}</span>
          </div>
        </div>

        {/* Total Spent */}
        <div className="col-span-1 bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-900/50 rounded-xl p-3 md:p-5 shadow-sm flex flex-col justify-center gap-1">
          <div className="text-[9px] md:text-xs font-bold uppercase tracking-widest text-red-600 dark:text-rose-400">Approved Spent</div>
          <div className="text-lg md:text-2xl font-black text-red-700 dark:text-rose-300 leading-none">₹{totalApproved.toLocaleString('en-IN')}</div>
        </div>

        {/* Pending Approvals */}
        <div className="col-span-1 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/50 rounded-xl p-3 md:p-5 shadow-sm flex flex-col justify-center gap-1">
          <div className="text-[9px] md:text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">Pending Spent</div>
          <div className="text-lg md:text-2xl font-black text-amber-700 dark:text-amber-300 leading-none">₹{totalPending.toLocaleString('en-IN')}</div>
        </div>

        {/* Remaining Balance (Cash in Hand / Due) */}
        <div className={`col-span-2 md:col-span-1 border rounded-xl p-3 md:p-5 shadow-sm flex flex-col justify-center gap-1 ${netUpadAvailable < 0 ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/50' : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900/50'}`}>
          <div className={`text-[9px] md:text-xs font-bold uppercase tracking-widest ${netUpadAvailable < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {netUpadAvailable < 0 ? 'Reimbursement Due' : 'Available Upad'}
          </div>
          <div className={`text-lg md:text-2xl font-black leading-none ${netUpadAvailable < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
            ₹{Math.abs(netUpadAvailable).toLocaleString('en-IN')}
          </div>
          <div className={`flex justify-between items-center mt-1.5 text-[9px] md:text-[10px] font-bold p-1.5 rounded ${netUpadAvailable < 0 ? 'text-rose-800 dark:text-rose-200 bg-rose-100/50 dark:bg-rose-900/40' : 'text-emerald-800 dark:text-emerald-200 bg-emerald-100/50 dark:bg-emerald-900/40'}`}>
            <span>Cash: ₹{netCashUpad.toLocaleString('en-IN')}</span>
            <span>Bank: ₹{netBankUpad.toLocaleString('en-IN')}</span>
          </div>
        </div>
      </div>

      <div className="mt-4">
        {sortedTransactions.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
            <BookOpen size={48} className="mx-auto text-slate-300 dark:text-slate-600 mb-4" />
            <h3 className="text-lg font-semibold text-slate-700 dark:text-slate-200">No Transactions Found</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-2">You haven&apos;t submitted any expenses in {monthName}.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Mobile Card Layout */}
            <div className="flex flex-col gap-3 md:hidden">
              {(() => {
                const grouped = sortedTransactions.reduce((acc, exp) => {
                  const dateStr = new Date(exp.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
                  if (!acc[dateStr]) acc[dateStr] = [];
                  acc[dateStr].push(exp);
                  return acc;
                }, {});
                
                return Object.entries(grouped).map(([dateStr, items]) => (
                  <div key={dateStr} className="mb-4">
                    <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-2 ml-2">{dateStr}</h3>
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                      {items.map((exp, index) => (
                        <div key={exp.id || index} className="p-3 border-b border-slate-100 dark:border-slate-800 last:border-0 active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors flex justify-between items-start gap-3">
                          <div className="flex flex-col gap-1 flex-1 min-w-0">
                            <span className="text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-tight line-clamp-2">{exp.description}</span>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                exp.expenseType === 'SALARY' ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800' :
                                exp.expenseType === 'REPAYMENT' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' :
                                exp.expenseType === 'ADVANCE' ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800' :
                                exp.expenseType === 'OFFICE_EXPENSE' ? 'bg-red-50 dark:bg-rose-950/60 text-red-700 dark:text-rose-300 border-red-200 dark:border-rose-800' : 'bg-orange-50 dark:bg-amber-950/60 text-orange-700 dark:text-amber-300 border-orange-200 dark:border-amber-800'
                              }`}>
                                {exp.expenseType.replace('_', ' ')}
                              </span>
                              
                              <div className="flex flex-wrap gap-1">
                                {exp.splits?.map((split, i) => {
                                  let displayName = split.mode;
                                  if (split.mode === 'UGHRANI') displayName = 'MARKET PLACE';
                                  
                                  if (split.accountId) {
                                    const accName = accounts?.find(a => a.id === split.accountId)?.name;
                                    if (accName) displayName = accName;
                                  }
                                  
                                  return (
                                    <span key={i} className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 inline-flex items-center gap-1">
                                      {displayName}
                                      {exp.splits.length > 1 && <span className="text-slate-400 dark:text-slate-500 font-medium">({split.amount.toLocaleString('en-IN')})</span>}
                                    </span>
                                  );
                                })}
                              </div>

                              {exp.vehicle && (
                                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 w-full mt-0.5">
                                  Vehicle: <span className="text-slate-700 dark:text-slate-300">{exp.vehicle.make} {exp.vehicle.model} ({exp.vehicle.registration})</span>
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col items-end shrink-0 mt-0.5 gap-1.5">
                            <span className={`text-[14px] font-black tracking-tight whitespace-nowrap ${
                              exp.expenseType === 'SALARY' || exp.expenseType === 'ADVANCE' ? 'text-blue-600 dark:text-blue-400' : 
                              exp.expenseType === 'REPAYMENT' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
                            }`}>
                              {exp.expenseType === 'SALARY' || exp.expenseType === 'ADVANCE' ? '+' : '-'}₹{exp.amount.toLocaleString('en-IN')}
                            </span>
                            {exp.expenseType !== 'SALARY' && exp.expenseType !== 'ADVANCE' && exp.expenseType !== 'REPAYMENT' && (
                              <span className={`text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded ${
                                exp.status === 'APPROVED' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 
                                exp.status === 'PENDING' ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300' : 
                                'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                              }`}>
                                {exp.status}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ));
              })()}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block w-full overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Date</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Description</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Details</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Source</th>
                    <th className="py-4 px-5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sortedTransactions.map((exp, index) => (
                    <tr key={exp.id || index} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors group">
                      <td className="py-4 px-5 text-[12px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap align-top">
                        {new Date(exp.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="py-4 px-5 align-top">
                        <div className="flex items-start gap-3">
                          <div className={`mt-0.5 p-2 rounded-lg border flex-shrink-0 ${
                            exp.expenseType === 'SALARY' ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/60 shadow-sm' :
                            exp.expenseType === 'REPAYMENT' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/60 shadow-sm' :
                            exp.expenseType === 'ADVANCE' ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/60 shadow-sm' :
                            exp.expenseType === 'OFFICE_EXPENSE' ? 'bg-red-50 dark:bg-rose-950/60 text-red-600 dark:text-rose-400 border-red-100 dark:border-rose-900/60 shadow-sm' : 'bg-orange-50 dark:bg-amber-950/60 text-orange-600 dark:text-amber-400 border-orange-100 dark:border-amber-900/60 shadow-sm'
                          }`}>
                            {exp.expenseType === 'SALARY' ? <BookOpen size={16} /> :
                             exp.expenseType === 'REPAYMENT' ? <Wallet size={16} /> :
                             exp.expenseType === 'ADVANCE' ? <Wallet size={16} /> :
                             exp.expenseType === 'OFFICE_EXPENSE' ? <Building2 size={16} /> : <Car size={16} />}
                          </div>
                          <div className="flex flex-col pt-0.5">
                            <span className="text-[14px] font-bold text-slate-900 dark:text-slate-100">{exp.description}</span>
                            {exp.vehicle && (
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                                Linked to: <span className="font-bold text-slate-700 dark:text-slate-300">{exp.vehicle.make} {exp.vehicle.model} ({exp.vehicle.registration})</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-5 align-top pt-5">
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md border ${
                          exp.expenseType === 'SALARY' ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800' :
                          exp.expenseType === 'REPAYMENT' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' :
                          exp.expenseType === 'ADVANCE' ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800' :
                          exp.expenseType === 'OFFICE_EXPENSE' ? 'bg-red-50 dark:bg-rose-950/60 text-red-700 dark:text-rose-300 border-red-200 dark:border-rose-800' : 'bg-orange-50 dark:bg-amber-950/60 text-orange-700 dark:text-amber-300 border-orange-200 dark:border-amber-800'
                        }`}>
                          {exp.expenseType.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-4 px-5 align-top pt-5">
                        <div className="flex flex-col gap-1.5 items-start">
                          {exp.splits?.map((split, i) => {
                            let displayName = split.mode;
                            if (split.mode === 'UGHRANI') displayName = 'MARKET PLACE';
                            
                            if (split.accountId) {
                              const accName = accounts?.find(a => a.id === split.accountId)?.name;
                              if (accName) displayName = accName;
                            }
                            
                            return (
                              <span key={i} className="text-[9px] font-bold uppercase tracking-wider px-2 py-1 rounded border bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 inline-flex whitespace-nowrap items-center gap-1">
                                {displayName}
                                {exp.splits.length > 1 && <span className="text-slate-400 dark:text-slate-500">({split.amount.toLocaleString('en-IN')})</span>}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-4 px-5 align-top text-right pt-4">
                        <div className="flex flex-col items-end gap-1.5">
                          <span className={`text-[15px] font-black tracking-tight whitespace-nowrap ${
                            exp.expenseType === 'SALARY' || exp.expenseType === 'ADVANCE' ? 'text-blue-600 dark:text-blue-400' : 
                            exp.expenseType === 'REPAYMENT' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
                          }`}>
                            {exp.expenseType === 'SALARY' || exp.expenseType === 'ADVANCE' ? '+' : '-'}₹{exp.amount.toLocaleString('en-IN')}
                          </span>
                          {exp.expenseType !== 'SALARY' && exp.expenseType !== 'ADVANCE' && exp.expenseType !== 'REPAYMENT' && (
                            <span className={`text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded ${
                              exp.status === 'APPROVED' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 
                              exp.status === 'PENDING' ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300' : 
                              'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                            }`}>
                              {exp.status}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
