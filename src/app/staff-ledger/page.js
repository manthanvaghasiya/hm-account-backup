import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { cookies } from 'next/headers';
import { BookOpen, Wallet, Clock, Car, Building2 } from 'lucide-react';
import { parseRequestedMode } from '@/lib/paymentParser';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';
import { PageHeader, KpiCard, EmptyState } from '@/components/ui';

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

  // Parallelize ownAcc, expensesRaw, and advancesRaw (cuts 3 sequential round-trips -> 1!)
  const [ownAcc, expensesRaw, advancesRaw] = await Promise.all([
    dbUser?.accountId
      ? prisma.account.findUnique({
          where: { id: dbUser.accountId },
          select: { openingBalance: true },
        })
      : Promise.resolve(null),
    prisma.expense.findMany({
      where: {
        submittedById: session.userId,
        date: { gte: startDate, lte: endDate }
      },
      orderBy: { date: 'desc' },
      include: { vehicle: { select: { id: true, make: true, model: true, year: true, registration: true } } }
    }),
    dbUser?.accountId
      ? prisma.transaction.findMany({
          where: {
            accountId: dbUser.accountId,
            OR: [
              { category: 'INTERNAL_TRANSFER', type: 'CREDIT' },
              { category: 'UPAD_WITHDRAWAL', type: 'DEBIT' },
              { category: 'UPAD_REPAYMENT', type: 'CREDIT' },
              { category: 'SALARY' }
            ],
            date: { gte: startDate, lte: endDate }
          },
          orderBy: { date: 'desc' }
        })
      : Promise.resolve([]),
  ]);

  // In this system, negative balance means they owe us money (Upad)
  const previousCarryOver = ownAcc ? (Number(ownAcc.openingBalance) || 0) * -1 : 0;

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

    // Fetch only names for accounts explicitly referenced in this staff member's splits (no balances or unrelated accounts leaked)
    const referencedAccountIds = Array.from(new Set(
      baseTransactions.flatMap((t) =>
        (t.splits || []).map((s) => s.accountId).filter(Boolean)
      )
    ));
    const accounts = referencedAccountIds.length > 0
      ? await prisma.account.findMany({
          where: { id: { in: referencedAccountIds } },
          select: { id: true, name: true },
        })
      : [];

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
    <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-6 text-[var(--erp-text-primary)] pb-24 lg:pb-10">
      <PageHeader
        title="My Monthly Ledger"
        subtitle={`Your salary, advances (Upad), and expense submissions for ${monthName}.`}
        icon={BookOpen}
      />

      {/* Executive Staff KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard
          label="Salary Received"
          value={`₹${totalSalary.toLocaleString('en-IN')}`}
          sublabel="Credited this month"
          tone="accent"
        />
        <KpiCard
          label="Upad / Advance"
          value={`₹${totalAdvances.toLocaleString('en-IN')}`}
          sublabel={`Cash ₹${cashAdvances.toLocaleString('en-IN')} · Bank ₹${bankAdvances.toLocaleString('en-IN')}`}
          info="Money received from the showroom to spend on daily vehicle or office expenses."
          tone="info"
        />
        <KpiCard
          label="Approved Spent"
          value={`₹${totalApproved.toLocaleString('en-IN')}`}
          sublabel="Verified by Admin"
          tone="danger"
        />
        <KpiCard
          label="Pending Review"
          value={`₹${totalPending.toLocaleString('en-IN')}`}
          sublabel="Awaiting approval"
          tone="warning"
        />
        <div className="col-span-2 lg:col-span-1">
          <KpiCard
            label={netUpadAvailable < 0 ? 'Reimbursement Due' : 'Available Upad'}
            value={`₹${Math.abs(netUpadAvailable).toLocaleString('en-IN')}`}
            sublabel={`Cash ₹${netCashUpad.toLocaleString('en-IN')} · Bank ₹${netBankUpad.toLocaleString('en-IN')}`}
            tone={netUpadAvailable < 0 ? 'danger' : 'success'}
          />
        </div>
      </div>

      <div className="mt-4">
        {sortedTransactions.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No transactions found"
            description={`You haven't submitted any expenses or received advances in ${monthName}.`}
          />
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
