import { getMonthlyProfitData, getPendingPayables, getFoundersData } from '@/actions/profit';
import { getAccountBalances } from '@/actions/accounts';
import {
  BarChart3,
  CircleDollarSign,
  Building2,
  Landmark,
  Wallet,
  TrendingUp,
  Users,
  ArrowRight,
} from 'lucide-react';
import PendingPayablesModal from './PendingPayablesModal';
import ProfitChartsLazy from './ProfitChartsLazy';
import VehiclesSoldTable from './VehiclesSoldTable';
import FoundersUpadModal from './FoundersUpadModal';
import EditPartnersModal from './EditPartnersModal';
import { cookies } from 'next/headers';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';
import { allocateShares, math } from '@/lib/math';
import { PageHeader, Card, KpiCard, ProgressMeter, InfoHint } from '@/components/ui';

export default async function ProfitDashboard() {
  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);
  const monthLabel = new Date(year, month, 1).toLocaleString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const [result, payablesResult, balancesResult, foundersResult] = await Promise.all([
    getMonthlyProfitData(year, month),
    getPendingPayables(),
    getAccountBalances(),
    getFoundersData(year, month),
  ]);

  const data = result.success ? result.data : null;
  const payables = payablesResult.success ? payablesResult.payables : [];
  const receivables = payablesResult.success ? payablesResult.receivables || [] : [];
  const accounts = payablesResult.success ? payablesResult.accounts : [];
  const foundersList = foundersResult?.success ? foundersResult.founders : [];

  let capitalMetrics = { cash: 0, bank: 0, total: 0 };
  let udhariAccounts = [];
  if (balancesResult.accounts) {
    const cash = balancesResult.accounts
      .filter((a) => a.type === 'CASH')
      .reduce((sum, a) => sum + a.currentBalance, 0);
    const bank = balancesResult.accounts
      .filter((a) => a.type === 'BANK')
      .reduce((sum, a) => sum + a.currentBalance, 0);
    capitalMetrics = { cash, bank, total: cash + bank };

    const isCustomerAccount = (a) => a.name.includes('(Customer)');
    udhariAccounts = balancesResult.accounts.filter(
      (a) =>
        ['UGHRANI', 'FINANCIER', 'DSA_AGENT'].includes(a.type) &&
        !isCustomerAccount(a) &&
        Math.abs(a.currentBalance) > 0
    );
  }

  const totalMarketplacePending = udhariAccounts.reduce(
    (sum, a) => sum + Math.abs(a.currentBalance),
    0
  );

  if (!data) return null;

  const totalLedgerNet = math.sub(data.totalLedgerIncome || 0, data.totalLedgerExpenses || 0);
  const founderShares = allocateShares(
    data.founderNetProfit || 0,
    foundersList.map((f) => ({ percentage: f.profitShare || 0 }))
  );
  const totalPartnerShare = math.sum(founderShares);
  const totalFoundersUpad = math.sum(foundersList.map((f) => Number(f.upadTaken || 0)));
  const totalRetained = math.sub(totalPartnerShare, totalFoundersUpad);

  const bridgeSteps = [
    {
      label: 'Gross Car Profit',
      value: Number(data.totalGrossProfit || 0),
      sign: '',
      tone: 'text-[var(--erp-success)] bg-[var(--erp-success-soft)] border-[var(--erp-success-border)]',
    },
    {
      label: 'Office Expenses',
      value: Number(data.totalOfficeExpenseAmount || 0),
      sign: '−',
      tone: 'text-[var(--erp-danger)] bg-[var(--erp-danger-soft)] border-[var(--erp-danger-border)]',
    },
    {
      label: 'Car Repairs',
      value: Number(data.totalCarExpenseAmount || 0),
      sign: '−',
      tone: 'text-[var(--erp-warning)] bg-[var(--erp-warning-soft)] border-[var(--erp-warning-border)]',
    },
    {
      label: 'Net Period Profit',
      value: Number(totalLedgerNet),
      sign: '=',
      tone:
        totalLedgerNet >= 0
          ? 'text-[var(--erp-accent)] bg-[var(--erp-accent-soft)] border-[var(--erp-accent-border)]'
          : 'text-[var(--erp-danger)] bg-[var(--erp-danger-soft)] border-[var(--erp-danger-border)]',
    },
    {
      label: 'Upad Drawn',
      value: totalFoundersUpad,
      sign: '−',
      tone: 'text-[var(--erp-danger)] bg-[var(--erp-surface-subtle)] border-[var(--erp-border)]',
    },
    {
      label: 'Retained Payable',
      value: totalRetained,
      sign: '=',
      tone:
        totalRetained >= 0
          ? 'text-[var(--erp-success)] bg-[var(--erp-success-soft)] border-[var(--erp-success-border)]'
          : 'text-[var(--erp-danger)] bg-[var(--erp-danger-soft)] border-[var(--erp-danger-border)]',
    },
  ];

  return (
    <div className="w-full max-w-7xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 flex flex-col gap-4 sm:gap-6 overflow-x-clip">
      {/* Header */}
      <PageHeader
        title="Profit Dashboard"
        subtitle={`Realized cash-basis profit, capital liquidity & partner splits for ${monthLabel}.`}
        icon={BarChart3}
      />

      {/* Overall Capital Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <KpiCard
          label="Liquid Cash"
          value={`₹${capitalMetrics.cash.toLocaleString('en-IN')}`}
          sublabel="Cash in showroom drawers"
          info="Total live balance across all CASH accounts right now."
          icon={Landmark}
          tone="success"
          href="/accounts"
        />
        <KpiCard
          label="Bank Balance"
          value={`₹${capitalMetrics.bank.toLocaleString('en-IN')}`}
          sublabel="Active bank accounts"
          info="Combined live balance across all linked BANK accounts."
          icon={Building2}
          tone="info"
          href="/accounts"
        />
        <div className="rounded-2xl bg-[#0b0f17] text-white p-5 border border-white/[0.08] shadow-sm flex items-center justify-between gap-4 relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-[#8b75d7]/20 blur-2xl pointer-events-none" />
          <div className="relative z-10 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Total Operating Capital
              <InfoHint text="Combined liquid Cash + Bank funds immediately available to buy cars or pay expenses." />
            </div>
            <div className="num text-[26px] sm:text-[32px] font-bold tracking-[-0.03em] text-white mt-2 leading-tight break-words">
              ₹{capitalMetrics.total.toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-slate-400 mt-1">Cash + Bank liquidity</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-white/[0.08] border border-white/[0.12] text-[#c4b5fd] flex items-center justify-center shrink-0 relative z-10">
            <CircleDollarSign size={22} />
          </div>
        </div>
      </div>

      {/* Visual Profit Flow / Bridge Card */}
      <Card
        title="Profit Flow Bridge"
        subtitle="Plain-English breakdown from vehicle profit down to partner retained balances"
      >
        <div className="w-full min-w-0 max-w-full flex items-stretch gap-2 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {bridgeSteps.map((step, idx) => (
            <div key={step.label} className="flex items-center gap-2 shrink-0 flex-1 min-w-[136px]">
              <div className={`w-full rounded-xl border p-3 ${step.tone}`}>
                <div className="text-[10px] font-semibold uppercase tracking-wider opacity-85 truncate">
                  {step.label}
                </div>
                <div className="num text-base sm:text-lg font-bold mt-1 whitespace-nowrap">
                  {step.sign && <span className="mr-0.5">{step.sign}</span>}
                  {step.value < 0 && step.sign !== '−' ? '-' : ''}₹
                  {Math.abs(step.value).toLocaleString('en-IN')}
                </div>
              </div>
              {idx < bridgeSteps.length - 1 && (
                <ArrowRight size={14} className="text-[var(--erp-text-muted)] shrink-0 opacity-60" />
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Top Metrics & Chart Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Left: Executive Summary */}
        <div className="lg:col-span-1 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl surface-card p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)]">
                In Stock
              </div>
              <div className="num text-2xl font-bold text-[var(--erp-text-primary)] mt-1.5">
                {data.inStockCount}
              </div>
            </div>
            <div className="rounded-2xl surface-card p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)]">
                Sold ({monthLabel.slice(0, 3)})
              </div>
              <div className="num text-2xl font-bold text-[var(--erp-warning)] mt-1.5">
                {data.soldCount}
              </div>
            </div>
          </div>

          <KpiCard
            label="Stock Value"
            value={`₹${(data.inStockValue || 0).toLocaleString('en-IN')}`}
            sublabel="Capital locked in yard"
            info="Total purchase cost plus approved repairs on currently unsold cars."
            tone="success"
          />

          <KpiCard
            label="Total Income"
            value={`₹${(data.totalLedgerIncome || 0).toLocaleString('en-IN')}`}
            sublabel="Cash-basis inflow"
            info="Operating income + realized vehicle profit credited this month."
            icon={TrendingUp}
            tone="success"
          />

          <KpiCard
            label="Total Expenses"
            value={`₹${(data.totalLedgerExpenses || 0).toLocaleString('en-IN')}`}
            sublabel="Approved operating spend"
            info="All approved office & non-capital expenses for this period."
            tone="danger"
          />

          <KpiCard
            label="Net Period Profit"
            value={`${totalLedgerNet >= 0 ? '' : '-'}₹${Math.abs(totalLedgerNet).toLocaleString('en-IN')}`}
            sublabel="Income minus Expenses"
            tone={totalLedgerNet >= 0 ? 'accent' : 'danger'}
          />
        </div>

        {/* Right: Chart Card */}
        <Card
          className="lg:col-span-3"
          title="Revenue vs. Expenses Overview"
          subtitle="Click any legend pill below to show or hide a category"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-5">
            <div className="rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] truncate">
                Gross Car Profit
              </div>
              <div className="num text-base font-bold text-[var(--erp-success)] mt-1 truncate">
                ₹{(data.totalGrossProfit || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] truncate">
                Office Expenses
              </div>
              <div className="num text-base font-bold text-[var(--erp-danger)] mt-1 truncate">
                ₹{(data.totalOfficeExpenseAmount || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] truncate">
                Car Expenses
              </div>
              <div className="num text-base font-bold text-[var(--erp-warning)] mt-1 truncate">
                ₹{(data.totalCarExpenseAmount || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] truncate">
                Staff &amp; Advances
              </div>
              <div className="num text-base font-bold text-[var(--erp-info)] mt-1 truncate">
                ₹{(data.totalAdvanceAmount || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] p-3 col-span-2 sm:col-span-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-accent)] truncate">
                Gross Profit
              </div>
              <div className={`num text-base font-bold mt-1 truncate ${data.netProfit >= 0 ? 'text-[var(--erp-accent)]' : 'text-[var(--erp-danger)]'}`}>
                {data.netProfit >= 0 ? '' : '-'}₹{Math.abs(data.netProfit || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <ProfitChartsLazy data={data} />
        </Card>
      </div>

      {/* Founders & Profit Distribution */}
      <Card
        title="Founders & Profit Distribution"
        subtitle="Ownership share, Upad (drawings) withdrawn, and remaining balance"
        headerAction={
          foundersList.length > 0 && (
            <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-wrap sm:items-center sm:w-auto">
              <EditPartnersModal partners={foundersList} />
              <FoundersUpadModal founders={foundersList} ledgerAccounts={accounts} />
            </div>
          )
        }
      >
        {foundersList.length === 0 ? (
          <div className="p-8 text-center text-sm font-medium text-[var(--erp-text-muted)]">
            No founders data available.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {foundersList.map((founder, founderIdx) => {
              const sharePercent = (founder.profitShare || 0) / 100;
              const profitShare = founderShares[founderIdx] ?? 0;
              const drawn = Number(founder.upadTaken || 0);
              const retained = math.sub(profitShare, drawn);
              const recent = founder.recentUpar || [];
              const drawnRatio = profitShare > 0 ? Math.min(100, (drawn / profitShare) * 100) : drawn > 0 ? 100 : 0;

              return (
                <div
                  key={founder.id}
                  className="rounded-2xl bg-[var(--erp-surface-subtle)]/60 border border-[var(--erp-border)] p-5 flex flex-col gap-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3 pb-4 border-b border-[var(--erp-border)]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg font-bold text-[var(--erp-text-primary)] m-0 break-words">
                          {founder.name}
                        </h3>
                        <span className="num text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border border-[var(--erp-accent-border)] whitespace-nowrap">
                          {Math.round(sharePercent * 10000) / 100}% Stake
                        </span>
                      </div>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)]">
                        Profit Share
                      </div>
                      <div className="num text-xl font-bold text-[var(--erp-text-primary)] mt-0.5">
                        ₹{profitShare.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  {/* Progress Meter: Drawn vs Share */}
                  <ProgressMeter
                    value={drawnRatio}
                    max={100}
                    tone={retained >= 0 ? 'accent' : 'danger'}
                    label="Upad withdrawn vs. share earned"
                    valueLabel={`${Math.round(drawnRatio)}% drawn`}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] p-3.5">
                      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-danger)]">
                        Upad Drawn
                        <InfoHint text="Personal withdrawals taken by the founder against their share of profit." />
                      </div>
                      <div className="num text-lg font-bold text-[var(--erp-danger)] mt-1">
                        -₹{drawn.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] p-3.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-success)]">
                        Retained Balance
                      </div>
                      <div className={`num text-lg font-bold mt-1 ${retained >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'}`}>
                        {retained >= 0 ? '' : '-'}₹{Math.abs(retained).toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  <div className="mt-auto pt-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--erp-text-muted)] mb-2 flex items-center gap-2">
                      Recent Upad
                      <span className="flex-1 h-px bg-[var(--erp-border)]" />
                    </div>
                    {recent.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        {recent.map((tx, idx) => (
                          <div
                            key={idx}
                            className="flex justify-between items-start sm:items-center bg-[var(--erp-surface)] px-3 py-2 rounded-lg border border-[var(--erp-border)] text-xs gap-2"
                          >
                            <div className="min-w-0 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2">
                              <span className="num font-semibold text-[var(--erp-text-primary)] shrink-0">
                                {new Date(tx.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                              </span>
                              <span className="text-[10.5px] text-[var(--erp-text-muted)] break-words">
                                {tx.mode} · {tx.description}
                              </span>
                            </div>
                            <span className="num font-bold text-[var(--erp-danger)] shrink-0">
                              -₹{Number(tx.amount || 0).toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--erp-text-muted)] text-center py-3 rounded-lg border border-dashed border-[var(--erp-border)]">
                        No recent Upad withdrawn
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Bottom Grid: Vehicles Sold + Payables/Udhari */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className="lg:col-span-2">
          <VehiclesSoldTable vehicles={data.vehicles} accounts={accounts} />
        </div>

        <div className="lg:col-span-1 flex flex-col gap-4">
          <Card
            title="Agents & Udhari Ledgers"
            subtitle="Non-zero open balances"
            headerAction={
              <span className="num text-xs font-bold text-[var(--erp-warning)]">
                ₹{totalMarketplacePending.toLocaleString('en-IN')}
              </span>
            }
          >
            <div className="flex flex-col gap-2 max-h-[280px] overflow-y-auto pr-0.5">
              {udhariAccounts.length === 0 ? (
                <div className="text-xs text-[var(--erp-text-muted)] text-center py-5">
                  No pending udhari balances.
                </div>
              ) : (
                udhariAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex justify-between items-center bg-[var(--erp-surface-subtle)]/70 px-3 py-2.5 rounded-xl border border-[var(--erp-border)] gap-2"
                  >
                    <span className="text-[13px] font-semibold text-[var(--erp-text-primary)] truncate">
                      {acc.name}
                    </span>
                    <span className="num text-[13px] font-bold text-[var(--erp-danger)] whitespace-nowrap">
                      ₹{Math.abs(acc.currentBalance).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))
              )}
            </div>
            {udhariAccounts.length > 0 && (
              <div className="mt-3 pt-3 border-t border-[var(--erp-border)] flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                  <Wallet size={13} className="text-[var(--erp-warning)]" />
                  Total Pending
                </span>
                <span className="num text-base font-bold text-[var(--erp-text-primary)]">
                  ₹{totalMarketplacePending.toLocaleString('en-IN')}
                </span>
              </div>
            )}
          </Card>

          <PendingPayablesModal payables={payables} receivables={receivables} accounts={accounts} />
        </div>
      </div>
    </div>
  );
}
