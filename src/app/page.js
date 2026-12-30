import prisma from '@/lib/prisma';
import Link from 'next/link';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { getIstYearMonth, getIstMonthBounds } from '@/lib/monthHelper';
import {
  TrendingUp,
  Wrench,
  Building2,
  Wallet,
  Plus,
  Car,
  Receipt,
  CheckCircle2,
  FileWarning,
  Fingerprint,
  BookmarkCheck,
  FileCheck2,
  ArrowUpRight,
} from 'lucide-react';
import { PageHeader, Card, KpiCard, StatusBadge, EmptyState } from '@/components/ui';
import DashboardSnapshotChartLazy from './DashboardSnapshotChartLazy';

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
  const activeMonthLabel = new Date(istYear, istMonth, 1).toLocaleString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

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

  // Aggregate calculations computed at database level (unchanged math)
  const totalCarProfit = Number(carProfitAgg._sum.profit || 0);
  const totalOfficeExpenses = Number(officeExpensesAgg._sum.amount || 0);
  const totalCarExpenses = Number(carExpensesAgg._sum.amount || 0);

  let totalPartnerPayouts = 0;
  soldVehiclesWithPartners.forEach((v) => {
    if (v.partnerships && v.partnerships.length > 0) {
      const pft = Number(v.profit || 0);
      v.partnerships.forEach((p) => {
        const payout = pft * (Number(p.profitSharePercentage) / 100);
        if (payout > 0) totalPartnerPayouts += payout;
      });
    }
  });

  const ourCarProfit = totalCarProfit - totalPartnerPayouts;
  const trueNetProfit = ourCarProfit - totalOfficeExpenses;
  const actionCount = pendingEsignCount + missingKeyDocsCount;
  const inStockCount = inStockForDocCheck.length;

  return (
    <div className="w-full max-w-7xl mx-auto px-2.5 py-3 sm:p-6 lg:p-8 flex flex-col gap-4 sm:gap-6">
      {/* Greeting & Quick Action Bar */}
      <PageHeader
        title="Showroom Overview"
        subtitle={`Hariram Motors · ${activeMonthLabel} · Live deal, document & profit snapshot.`}
        badge={<StatusBadge status="IN_STOCK" label={`${inStockCount} in stock`} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/inventory"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white dark:text-[#0b0f17] text-xs font-semibold transition-colors shadow-xs whitespace-nowrap"
            >
              <Plus size={14} />
              Buy Vehicle
            </Link>
            <Link
              href="/inventory"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-primary)] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Car size={14} />
              Inventory
            </Link>
            <Link
              href="/expenses"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-primary)] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Receipt size={14} />
              + Daily Entry
            </Link>
          </div>
        }
      />

      {/* Executive KPI Grid (Strictly real DB aggregates) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          label="Gross Car Profit"
          value={`₹${totalCarProfit.toLocaleString('en-IN')}`}
          sublabel="Before partner & office costs"
          info="Total profit earned across all sold cars (sale price minus purchase price and car repairs), before partner shares and office overhead."
          icon={TrendingUp}
          tone="info"
          href="/profit"
        />
        <KpiCard
          label="Car Expenses"
          value={`₹${totalCarExpenses.toLocaleString('en-IN')}`}
          sublabel="Repair & showroom prep"
          info="Sum of all recorded vehicle-specific repair, servicing, and reconditioning expenses."
          icon={Wrench}
          tone="accent"
          href="/expenses"
        />
        <KpiCard
          label="Office Expenses"
          value={`₹${totalOfficeExpenses.toLocaleString('en-IN')}`}
          sublabel="Showroom running costs"
          info="Rent, salaries, electricity, tea/hospitality, and other non-vehicle operating expenses."
          icon={Building2}
          tone="danger"
          href="/expenses"
        />
        <KpiCard
          label="True Net Profit"
          value={`${trueNetProfit < 0 ? '-' : ''}₹${Math.abs(trueNetProfit).toLocaleString('en-IN')}`}
          sublabel={
            totalPartnerPayouts > 0
              ? `After ₹${Math.round(totalPartnerPayouts).toLocaleString('en-IN')} partner share`
              : 'Net showroom earnings'
          }
          info="Final firm profit: Gross Car Profit minus Partner Profit Shares minus Office Expenses."
          icon={Wallet}
          tone={trueNetProfit >= 0 ? 'success' : 'danger'}
          href="/profit"
        />
      </div>

      {/* Visual Insights Row: Chart + Action Needed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <Card
          className="lg:col-span-7"
          title="Financial Snapshot"
          subtitle="All-time profit bridge across trading margin, repairs, partners, and office overhead"
          headerAction={
            <Link
              href="/profit"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--erp-accent)] hover:underline whitespace-nowrap"
            >
              Open Profit Engine
              <ArrowUpRight size={13} />
            </Link>
          }
        >
          <DashboardSnapshotChartLazy
            grossProfit={totalCarProfit}
            partnerPayouts={totalPartnerPayouts}
            carExpenses={totalCarExpenses}
            officeExpenses={totalOfficeExpenses}
            trueNetProfit={trueNetProfit}
          />
        </Card>

        <Card
          className="lg:col-span-5"
          title="Action Needed"
          subtitle="Real pending deals, documents, and bookings"
          headerAction={
            actionCount > 0 ? (
              <StatusBadge status="PENDING" label={`${actionCount} open`} size="xs" />
            ) : (
              <StatusBadge status="COMPLETED" label="Clear" size="xs" />
            )
          }
        >
          <div className="flex flex-col gap-2.5">
            {actionCount === 0 && (
              <div className="rounded-xl p-3.5 bg-[var(--erp-success-soft)] border border-[var(--erp-success-border)] flex items-center gap-3">
                <CheckCircle2 size={20} className="text-[var(--erp-success)] shrink-0" />
                <div>
                  <div className="text-[13px] font-semibold text-[var(--erp-text-primary)]">
                    All Caught Up
                  </div>
                  <div className="text-xs text-[var(--erp-text-muted)]">
                    Zero pending e-Signs or missing key documents.
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/inventory?filter=PENDING_ESIGN"
                className="group p-3 rounded-xl border border-[var(--erp-border)] hover:border-[var(--erp-warning-border)] bg-[var(--erp-surface-subtle)]/60 hover:bg-[var(--erp-warning-soft)]/50 transition-colors flex flex-col gap-1"
              >
                <div className="flex items-center justify-between text-[var(--erp-warning)]">
                  <Fingerprint size={15} />
                  <span className="num text-xl font-bold leading-none">{pendingEsignCount}</span>
                </div>
                <span className="text-xs font-semibold text-[var(--erp-text-primary)] mt-1">
                  Waiting e-Sign
                </span>
                <span className="text-[11px] text-[var(--erp-text-muted)]">Customer OTP</span>
              </Link>

              <Link
                href="/inventory?filter=MISSING_DOCS"
                className="group p-3 rounded-xl border border-[var(--erp-border)] hover:border-[var(--erp-danger-border)] bg-[var(--erp-surface-subtle)]/60 hover:bg-[var(--erp-danger-soft)]/50 transition-colors flex flex-col gap-1"
              >
                <div className="flex items-center justify-between text-[var(--erp-danger)]">
                  <FileWarning size={15} />
                  <span className="num text-xl font-bold leading-none">{missingKeyDocsCount}</span>
                </div>
                <span className="text-xs font-semibold text-[var(--erp-text-primary)] mt-1">
                  Missing Docs
                </span>
                <span className="text-[11px] text-[var(--erp-text-muted)]">RC / ID / Ins</span>
              </Link>

              <Link
                href="/inventory?filter=BOOKED"
                className="group p-3 rounded-xl border border-[var(--erp-border)] hover:border-[var(--erp-info-border)] bg-[var(--erp-surface-subtle)]/60 hover:bg-[var(--erp-info-soft)]/50 transition-colors flex flex-col gap-1"
              >
                <div className="flex items-center justify-between text-[var(--erp-info)]">
                  <BookmarkCheck size={15} />
                  <span className="num text-xl font-bold leading-none">{activeTokensCount}</span>
                </div>
                <span className="text-xs font-semibold text-[var(--erp-text-primary)] mt-1">
                  Active Tokens
                </span>
                <span className="text-[11px] text-[var(--erp-text-muted)]">
                  {staleTokensCount > 0 ? `${staleTokensCount} older than 7d` : 'All recent'}
                </span>
              </Link>

              <Link
                href="/agreements"
                className="group p-3 rounded-xl border border-[var(--erp-border)] hover:border-[var(--erp-success-border)] bg-[var(--erp-surface-subtle)]/60 hover:bg-[var(--erp-success-soft)]/50 transition-colors flex flex-col gap-1"
              >
                <div className="flex items-center justify-between text-[var(--erp-success)]">
                  <FileCheck2 size={15} />
                  <span className="num text-xl font-bold leading-none">{signedThisMonthCount}</span>
                </div>
                <span className="text-xs font-semibold text-[var(--erp-text-primary)] mt-1">
                  Signed (Month)
                </span>
                <span className="text-[11px] text-[var(--erp-text-muted)]">e-Sign &amp; offline</span>
              </Link>
            </div>

            {(pendingEsignList.length > 0 || missingKeyDocsPreview.length > 0) && (
              <div className="pt-2.5 border-t border-[var(--erp-border)] flex flex-col gap-1.5">
                {pendingEsignList.slice(0, 2).map((agr) => (
                  <Link
                    key={agr.id}
                    href="/inventory?filter=PENDING_ESIGN"
                    className="px-2.5 py-2 rounded-lg bg-[var(--erp-warning-soft)]/60 border border-[var(--erp-warning-border)]/70 flex items-center justify-between gap-2 text-xs hover:bg-[var(--erp-warning-soft)] transition-colors"
                  >
                    <span className="font-medium text-[var(--erp-text-primary)] truncate">
                      {agr.vehicle?.make} {agr.vehicle?.model} · {agr.signerName}
                    </span>
                    <span className="num text-[10px] font-semibold uppercase text-[var(--erp-warning)] shrink-0">
                      {agr.vehicle?.registration || 'UNREG'}
                    </span>
                  </Link>
                ))}
                {missingKeyDocsPreview.slice(0, 2).map((veh) => (
                  <Link
                    key={veh.id}
                    href={`/inventory?vehicleId=${encodeURIComponent(veh.id)}`}
                    className="px-2.5 py-2 rounded-lg bg-[var(--erp-danger-soft)]/60 border border-[var(--erp-danger-border)]/70 flex items-center justify-between gap-2 text-xs hover:bg-[var(--erp-danger-soft)] transition-colors"
                  >
                    <span className="font-medium text-[var(--erp-text-primary)] truncate">
                      {veh.make} {veh.model} (Docs pending)
                    </span>
                    <span className="num text-[10px] font-semibold uppercase text-[var(--erp-danger)] shrink-0">
                      {veh.registration || 'UNREG'}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Recent Sales Activity Feed */}
      <Card
        title="Recent Sales Breakdown"
        subtitle="Latest 15 sold vehicles · View full history in Profit Engine"
        padding="none"
        headerAction={
          <Link
            href="/profit"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--erp-accent)] hover:underline whitespace-nowrap"
          >
            Full Profit Ledger
            <ArrowUpRight size={13} />
          </Link>
        }
      >
        {recentSoldVehicles.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Car}
              title="No vehicles sold yet"
              description="Once you record a vehicle sale, revenue, cost, profit, and partner splits appear here automatically."
              compact
            />
          </div>
        ) : (
          <>
            {/* Mobile Card Feed */}
            <div className="md:hidden divide-y divide-[var(--erp-border)]">
              {recentSoldVehicles.map((car) => {
                const totalExp = car.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
                const cost = Number(car.purchasePrice) + totalExp;
                const pft = Number(car.profit || 0);
                const hasPartner = car.partnerships && car.partnerships.length > 0;
                return (
                  <div key={car.id} className="p-4 flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border text-xs font-bold ${
                            pft >= 0
                              ? 'bg-[var(--erp-success-soft)] border-[var(--erp-success-border)] text-[var(--erp-success)]'
                              : 'bg-[var(--erp-danger-soft)] border-[var(--erp-danger-border)] text-[var(--erp-danger)]'
                          }`}
                        >
                          {pft >= 0 ? '↗' : '↙'}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[var(--erp-text-primary)] truncate">
                            {car.make} {car.model}
                            {car.year ? ` (${car.year})` : ''}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="num text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-secondary)]">
                              {car.registration || 'UNREG'}
                            </span>
                            <span className="num text-[11px] text-[var(--erp-text-muted)]">
                              {car.saleDate ? new Date(car.saleDate).toLocaleDateString('en-GB') : '-'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={`num text-sm font-bold ${pft >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'}`}>
                          {pft >= 0 ? '+' : '-'}₹{Math.abs(pft).toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10px] text-[var(--erp-text-muted)]">Profit</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--erp-border)] text-xs">
                      <div>
                        <span className="text-[var(--erp-text-muted)] block text-[10px] uppercase font-semibold">Cost</span>
                        <span className="num font-medium text-[var(--erp-text-secondary)]">₹{cost.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--erp-text-muted)] block text-[10px] uppercase font-semibold">Sale Price</span>
                        <span className="num font-semibold text-[var(--erp-text-primary)]">₹{Number(car.salePrice || 0).toLocaleString('en-IN')}</span>
                      </div>
                    </div>

                    {hasPartner && (
                      <div className="flex flex-wrap gap-1.5">
                        {car.partnerships.map((p) => (
                          <span
                            key={p.id}
                            className="num inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border border-[var(--erp-accent-border)]"
                          >
                            {p.partnerAccount.name} ({Number(p.profitSharePercentage)}%): -₹
                            {(pft * (Number(p.profitSharePercentage) / 100)).toLocaleString('en-IN')}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--erp-surface-subtle)]/70 border-b border-[var(--erp-border)]">
                    <th className="py-3 px-5 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider whitespace-nowrap">Date Sold</th>
                    <th className="py-3 px-5 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Vehicle</th>
                    <th className="py-3 px-5 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">Total Cost</th>
                    <th className="py-3 px-5 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">Sale Price</th>
                    <th className="py-3 px-5 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">Gross Profit</th>
                    <th className="py-3 px-5 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Partner Split</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--erp-border)]">
                  {recentSoldVehicles.map((car) => {
                    const totalExp = car.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
                    const cost = Number(car.purchasePrice) + totalExp;
                    const pft = Number(car.profit || 0);
                    const hasPartner = car.partnerships && car.partnerships.length > 0;
                    return (
                      <tr key={car.id} className="hover:bg-[var(--erp-surface-subtle)]/50 transition-colors">
                        <td className="py-3.5 px-5 num text-xs font-medium text-[var(--erp-text-muted)] whitespace-nowrap">
                          {car.saleDate ? new Date(car.saleDate).toLocaleDateString('en-GB') : '-'}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-6 h-6 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                pft >= 0
                                  ? 'bg-[var(--erp-success-soft)] text-[var(--erp-success)]'
                                  : 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)]'
                              }`}
                            >
                              {pft >= 0 ? '↗' : '↙'}
                            </span>
                            <span className="text-[13px] font-semibold text-[var(--erp-text-primary)] whitespace-nowrap">
                              {car.make} {car.model}
                              {car.year ? ` (${car.year})` : ''}
                            </span>
                            <span className="num text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--erp-surface-subtle)] text-[var(--erp-text-secondary)] border border-[var(--erp-border)]">
                              {car.registration || 'UNREG'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 num text-[13px] text-[var(--erp-text-secondary)] text-right whitespace-nowrap">
                          ₹{cost.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-5 num text-[13px] font-semibold text-[var(--erp-text-primary)] text-right whitespace-nowrap">
                          ₹{Number(car.salePrice || 0).toLocaleString('en-IN')}
                        </td>
                        <td className={`py-3.5 px-5 num text-[13px] font-bold text-right whitespace-nowrap ${pft >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'}`}>
                          {pft >= 0 ? '+' : '-'}₹{Math.abs(pft).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-5 text-xs">
                          {hasPartner ? (
                            <div className="flex flex-col gap-0.5">
                              {car.partnerships.map((p) => (
                                <div key={p.id} className="num whitespace-nowrap">
                                  <span className="font-semibold text-[var(--erp-accent)]">
                                    {p.partnerAccount.name}
                                  </span>
                                  <span className="text-[var(--erp-text-muted)] ml-1">
                                    ({Number(p.profitSharePercentage)}%)
                                  </span>
                                  <span className="font-semibold text-[var(--erp-danger)] ml-1.5">
                                    -₹{(pft * (Number(p.profitSharePercentage) / 100)).toLocaleString('en-IN')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[var(--erp-text-muted)] text-[11px]">No partner</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
