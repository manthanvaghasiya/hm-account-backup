import prisma from '@/lib/prisma';
import Link from 'next/link';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import ThemeToggle from '@/components/ThemeToggle';
import { getIstYearMonth, getIstMonthBounds } from '@/lib/monthHelper';

export default async function Home() {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }
  if (session.role !== 'ADMIN') {
    redirect('/expenses');
  }
  const now = new Date();
  const { year: istYear, month: istMonth } = getIstYearMonth(now);
  const { startDate: monthStart, endDate: monthEnd } = getIstMonthBounds(istYear, istMonth);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  // Database-level aggregations and bounded recent sales query via Promise.all
  const [
    carProfitAgg,
    officeExpensesAgg,
    carExpensesAgg,
    soldVehiclesWithPartners,
    recentSoldVehicles,
    pendingEsignCount,
    pendingEsignList,
    inStockForDocCheck,
    activeTokensCount,
    staleTokensCount,
    signedThisMonthCount,
  ] = await Promise.all([
    prisma.vehicle.aggregate({
      where: { status: 'SOLD' },
      _sum: { profit: true },
    }),
    prisma.expense.aggregate({
      where: { expenseType: 'OFFICE_EXPENSE' },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: { expenseType: 'CAR_EXPENSE' },
      _sum: { amount: true },
    }),
    prisma.vehicle.findMany({
      where: {
        status: 'SOLD',
        partnerships: { some: {} },
      },
      select: {
        profit: true,
        partnerships: {
          select: { profitSharePercentage: true },
        },
      },
    }),
    prisma.vehicle.findMany({
      where: { status: 'SOLD' },
      orderBy: { saleDate: 'desc' },
      take: 15,
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        registration: true,
        saleDate: true,
        purchasePrice: true,
        salePrice: true,
        profit: true,
        expenses: {
          select: { amount: true },
        },
        partnerships: {
          select: {
            id: true,
            profitSharePercentage: true,
            partnerAccount: {
              select: { name: true },
            },
          },
        },
      },
    }),
    prisma.vehicleAgreement.count({
      where: { status: 'PENDING_SIGN' },
    }),
    prisma.vehicleAgreement.findMany({
      where: { status: 'PENDING_SIGN' },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        agreementType: true,
        signerName: true,
        signerMobile: true,
        vehicle: {
          select: { make: true, model: true, registration: true },
        },
      },
    }),
    prisma.vehicle.findMany({
      where: { status: 'IN_STOCK' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        make: true,
        model: true,
        registration: true,
        receivedDocs: true,
      },
    }),
    prisma.vehicleToken.count({
      where: { status: 'ACTIVE' },
    }),
    prisma.vehicleToken.count({
      where: {
        status: 'ACTIVE',
        date: { lt: sevenDaysAgo },
      },
    }),
    prisma.vehicleAgreement.count({
      where: {
        status: { in: ['COMPLETED', 'OFFLINE_SIGNED'] },
        OR: [
          { signedAt: { gte: monthStart, lte: monthEnd } },
          { signedAt: null, updatedAt: { gte: monthStart, lte: monthEnd } },
        ],
      },
    }),
  ]);

  const missingKeyDocsVehicles = inStockForDocCheck.filter((v) => {
    const docs = Array.isArray(v.receivedDocs)
      ? v.receivedDocs.map((d) => String(d).toLowerCase())
      : [];
    const hasRc = docs.includes('rc book');
    const hasId = docs.includes('aadhar card') || docs.includes('pan card');
    const hasIns = docs.includes('insurance');
    return !hasRc || !hasId || !hasIns;
  });
  const missingKeyDocsCount = missingKeyDocsVehicles.length;
  const missingKeyDocsPreview = missingKeyDocsVehicles.slice(0, 4);

  // Aggregate calculations computed at database level
  const totalCarProfit = Number(carProfitAgg._sum.profit || 0);
  const totalOfficeExpenses = Number(officeExpensesAgg._sum.amount || 0);
  const totalCarExpenses = Number(carExpensesAgg._sum.amount || 0);

  // Compute partner share deduction strictly from vehicles with partnerships
  let totalPartnerPayouts = 0;
  soldVehiclesWithPartners.forEach(v => {
    if (v.partnerships && v.partnerships.length > 0) {
      const pft = Number(v.profit || 0);
      v.partnerships.forEach(p => {
        const payout = pft * (Number(p.profitSharePercentage) / 100);
        if (payout > 0) totalPartnerPayouts += payout;
      });
    }
  });

  // Our Net Car Profit (After paying partners)
  const ourCarProfit = totalCarProfit - totalPartnerPayouts;

  // TRUE NET PROFIT
  const trueNetProfit = ourCarProfit - totalOfficeExpenses;

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 flex flex-col gap-4 md:gap-8 text-slate-900 dark:text-slate-100">
      <div className="flex flex-col md:flex-row md:justify-between items-start md:items-end gap-3 md:gap-4 border-b border-slate-200 dark:border-slate-800 pb-3 md:pb-5">
        <div className="flex items-center justify-between w-full md:w-auto">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-2">
              Executive Dashboard
            </h1>
            <p className="text-slate-500 dark:text-slate-400 font-medium">
              Real-time financial overview and True Net Profit calculation.
            </p>
          </div>
          <div className="md:hidden shrink-0">
            <ThemeToggle compact={true} />
          </div>
        </div>
      </div>

      {/* Showroom Action Center */}
      <div className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 flex flex-col gap-3.5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
            <h2 className="m-0 text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">
              Showroom Action Center
            </h2>
          </div>
          <Link
            href="/inventory"
            className="shrink-0 text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-colors self-start sm:self-center"
          >
            Open Vehicle Khata →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Link
            href="/inventory?filter=PENDING_ESIGN"
            className={`p-3 rounded-xl border transition-all hover:shadow-sm flex flex-col justify-between ${
              pendingEsignCount > 0
                ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                : 'bg-slate-50/80 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Pending Customer e-Signs
            </span>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1">
              {pendingEsignCount}
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
              Tap to review →
            </span>
          </Link>

          <Link
            href="/inventory?filter=MISSING_DOCS"
            className={`p-3 rounded-xl border transition-all hover:shadow-sm flex flex-col justify-between ${
              missingKeyDocsCount > 0
                ? 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70'
                : 'bg-slate-50/80 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-800 dark:text-rose-300">
              Missing Key Docs (RC/ID/Ins)
            </span>
            <div className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-1">
              {missingKeyDocsCount}
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
              In-stock vehicles →
            </span>
          </Link>

          <Link
            href="/inventory?filter=BOOKED"
            className="p-3 rounded-xl border bg-blue-50/80 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/70 transition-all hover:shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300">
                Active Booking Tokens
              </span>
              {staleTokensCount > 0 && (
                <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-amber-500 text-white">
                  {staleTokensCount} &gt;7d
                </span>
              )}
            </div>
            <div className="text-2xl font-black text-blue-700 dark:text-blue-400 mt-1">
              {activeTokensCount}
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
              {staleTokensCount > 0 ? `${staleTokensCount} token(s) older than 7 days` : 'All bookings recent'}
            </span>
          </Link>

          <Link
            href="/inventory"
            className="p-3 rounded-xl border bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 transition-all hover:shadow-sm flex flex-col justify-between"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              Agreements Signed (Month)
            </span>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
              {signedThisMonthCount}
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
              Aadhaar + Offline signed
            </span>
          </Link>
        </div>

        {(pendingEsignCount > 0 || missingKeyDocsCount > 0) && (
          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-col gap-2">
            {pendingEsignCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                  Awaiting OTP:
                </span>
                {pendingEsignList.map((agr) => (
                  <Link
                    key={agr.id}
                    href="/inventory?filter=PENDING_ESIGN"
                    className="text-[11px] font-semibold bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-lg hover:bg-amber-100/70 transition-colors"
                  >
                    {agr.vehicle?.make} {agr.vehicle?.model} ({agr.vehicle?.registration || 'UNREG'}) · {agr.signerName}
                  </Link>
                ))}
              </div>
            )}
            {missingKeyDocsCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider">
                  Missing Key Docs:
                </span>
                {missingKeyDocsPreview.map((veh) => (
                  <Link
                    key={veh.id}
                    href={`/inventory?vehicleId=${encodeURIComponent(veh.id)}`}
                    className="text-[11px] font-semibold bg-white dark:bg-slate-900 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded-lg hover:bg-rose-50 transition-colors"
                  >
                    {veh.make} {veh.model} ({veh.registration || 'UNREG'})
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
        <div className="glass-card interactive-card p-6 rounded-2xl border-l-4 border-l-blue-500 flex flex-col justify-center">
          <div className="text-xs md:text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Total Gross Profit</div>
          <div className="text-2xl md:text-3xl font-black text-blue-500">₹{totalCarProfit.toLocaleString('en-IN')}</div>
        </div>

        <div className="glass-card interactive-card p-6 rounded-2xl border-l-4 border-l-purple-500 flex flex-col justify-center">
          <div className="text-xs md:text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Car Expenses</div>
          <div className="text-2xl md:text-3xl font-black text-purple-500">₹{totalCarExpenses.toLocaleString('en-IN')}</div>
        </div>

        <div className="glass-card interactive-card p-6 rounded-2xl border-l-4 border-l-red-500 flex flex-col justify-center">
          <div className="text-xs md:text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Office Expenses</div>
          <div className="text-2xl md:text-3xl font-black text-red-500">₹{totalOfficeExpenses.toLocaleString('en-IN')}</div>
        </div>

        <div className="glass-card interactive-card p-6 rounded-2xl border-l-4 border-l-emerald-500 flex flex-col justify-center">
          <div className="text-xs md:text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">True Net Profit</div>
          <div className="text-3xl md:text-4xl font-black text-emerald-500">₹{trueNetProfit.toLocaleString('en-IN')}</div>
        </div>
      </div>

      {/* Sold Vehicles Breakdown */}
      <div className="glass-card rounded-2xl shadow-sm overflow-hidden flex flex-col mt-4">
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 m-0">Recent Sales Breakdown</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Showing latest 15 sales • View complete history in Profit Engine</p>
          </div>
          <Link href="/profit" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 flex items-center gap-1 self-start sm:self-auto">
            Full Profit Ledger →
          </Link>
        </div>

        <div className="w-full">
          {/* Mobile Card Layout */}
          <div className="flex flex-col gap-4 p-4 md:hidden bg-slate-50/30 dark:bg-slate-900/40">
            {recentSoldVehicles.map(car => {
              const totalExp = car.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
              const cost = Number(car.purchasePrice) + totalExp;
              const hasPartner = car.partnerships && car.partnerships.length > 0;

              return (
                <div key={car.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm flex flex-col gap-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-bold text-primary flex items-center gap-2">
                        {car.make} {car.model}{car.year ? ` (${car.year})` : ''} ({car.registration})
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Sold: {car.saleDate ? new Date(car.saleDate).toLocaleDateString('en-GB') : '-'}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-sm">
                      {car.registration || 'UNREG'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-y-3 pt-3 border-t border-slate-100 dark:border-slate-800 mt-1">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 block mb-1">Total Cost</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">₹{cost.toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 block mb-1">Sale Price</span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">₹{Number(car.salePrice).toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 block mb-1">Gross Profit</span>
                      <span className="font-bold text-blue-500">₹{Number(car.profit).toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 block mb-1">Partner Split</span>
                      {hasPartner ? (
                        <div className="flex flex-col gap-1">
                          {car.partnerships.map(p => (
                            <div key={p.id} className="text-xs">
                              <span className="font-bold text-purple-500">{p.partnerAccount.name}</span>
                              <span className="font-bold text-red-500 ml-1">
                                -₹{(Number(car.profit) * (Number(p.profitSharePercentage) / 100)).toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500 font-medium text-[10px] uppercase tracking-wider block mt-1">No Partner</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {recentSoldVehicles.length === 0 && (
              <div className="py-8 text-center text-slate-500 dark:text-slate-400 font-medium text-sm">
                No vehicles sold yet.
              </div>
            )}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden md:block w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">Date Sold</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Vehicle</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Total Cost</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Sale Price</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Gross Profit</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Partner Split</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentSoldVehicles.map(car => {
                  const totalExp = car.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
                  const cost = Number(car.purchasePrice) + totalExp;
                  const hasPartner = car.partnerships && car.partnerships.length > 0;

                  return (
                    <tr key={car.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors group">
                      <td className="py-4 px-6 text-sm text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {car.saleDate ? new Date(car.saleDate).toLocaleDateString('en-GB') : '-'}
                      </td>
                      <td className="py-4 px-6">
                        <div className="font-bold text-primary flex items-center gap-2">
                          {car.make} {car.model}{car.year ? ` (${car.year})` : ''} ({car.registration})
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-sm">
                            {car.registration || 'UNREG'}
                          </span>
                        </div>
                      </td>
                      <td className="py-4 px-6 text-sm text-slate-700 dark:text-slate-300 font-medium text-right whitespace-nowrap">
                        ₹{cost.toLocaleString('en-IN')}
                      </td>
                      <td className="py-4 px-6 text-sm font-bold text-slate-900 dark:text-slate-100 text-right whitespace-nowrap">
                        ₹{Number(car.salePrice).toLocaleString('en-IN')}
                      </td>
                      <td className="py-4 px-6 text-sm font-bold text-blue-500 text-right whitespace-nowrap">
                        ₹{Number(car.profit).toLocaleString('en-IN')}
                      </td>
                      <td className="py-4 px-6 text-sm">
                        {hasPartner ? (
                          <div className="flex flex-col gap-1">
                            {car.partnerships.map(p => (
                              <div key={p.id} className="text-xs">
                                <span className="font-bold text-purple-500">{p.partnerAccount.name}</span>
                                <span className="text-slate-500 dark:text-slate-400 ml-1">({Number(p.profitSharePercentage)}%):</span>
                                <span className="font-bold text-red-500 ml-1">
                                  -₹{(Number(car.profit) * (Number(p.profitSharePercentage) / 100)).toLocaleString('en-IN')}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500 font-medium text-[10px] uppercase tracking-wider">No Partner</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {recentSoldVehicles.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-slate-400 font-medium text-sm">
                      No vehicles sold yet. Start selling to see profits!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
