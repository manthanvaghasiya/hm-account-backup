import { getAccountBalances } from '@/actions/accounts';
import { Landmark, WalletCards, BriefcaseBusiness, Handshake, Users2, LineChart } from 'lucide-react';
import DeleteAccountButton from './DeleteAccountButton';
import AddAccountModal from './AddAccountModal';
import AccountHistoryModal from './AccountHistoryModal';
import UpadModals from './UpadModals';
import AgentPaymentModal from './AgentPaymentModal';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import prisma from '@/lib/prisma';
import EditProfitShareModal from './EditProfitShareModal';
import EditAccountPhoneModal from './EditAccountPhoneModal';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';
import CustomerAccountsSection from './CustomerAccountsSection';
import { PageHeader, Card } from '@/components/ui';

export default async function AccountsPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/expenses');
  }

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);

  const { accounts } = await getAccountBalances(year, month);

  const rawVehicles = await prisma.vehicle.findMany({
    where: { status: 'SOLD' },
    select: {
      id: true,
      make: true,
      model: true,
      year: true,
      registration: true,
      salePendingBalance: true,
      receivableAccountId: true,
      receivableAccount: { select: { id: true, name: true, type: true } },
      customerName: true,
      customerMobile: true,
      salePrice: true,
      saleDate: true,
      updatedAt: true
    },
    orderBy: [
      { salePendingBalance: 'desc' },
      { saleDate: 'desc' }
    ]
  });
  const vehicles = rawVehicles.map(v => ({
    ...v,
    salePendingBalance: Number(v.salePendingBalance || 0),
    salePrice: Number(v.salePrice || 0),
    updatedAt: v.updatedAt
  }));

  const cashAccounts = accounts?.filter(a => a.type === 'CASH') || [];
  const bankAccounts = accounts?.filter(a => a.type === 'BANK') || [];
  const agentAccounts = accounts?.filter(a => a.type === 'DSA_AGENT' || a.type === 'FINANCIER') || [];

  const customerAccountIds = new Set(vehicles.map(v => v.receivableAccountId).filter(Boolean));
  const isCustomerAccount = (a) => a.name.includes('(Customer)') || customerAccountIds.has(a.id);

  const customerAccounts = accounts?.filter(a => a.type === 'UGHRANI' && isCustomerAccount(a)) || [];
  const ughraniAccounts = accounts?.filter(a => a.type === 'UGHRANI' && !isCustomerAccount(a)) || [];
  const staffAccounts = accounts?.filter(a => a.type === 'STAFF') || [];
  const partnerAccounts = accounts?.filter(a => a.type === 'PARTNER') || [];

  const carPartners = partnerAccounts.filter(a => Number(a.profitShare || 0) === 0);

  // Only show Uchak accounts that have a non-zero balance
  const uchakAccounts = accounts?.filter(a => a.type === 'UCHAK' && Number(a.balance) !== 0) || [];

  // Real Liquidity / Balance Composition (strictly from live account balances)
  const totalCashLiquid = cashAccounts.reduce((s, a) => s + Math.max(0, Number(a.currentBalance || 0)), 0);
  const totalBankLiquid = bankAccounts.reduce((s, a) => s + Math.max(0, Number(a.currentBalance || 0)), 0);
  const totalAgentBal = agentAccounts.reduce((s, a) => s + Math.abs(Number(a.currentBalance || 0)), 0);
  const totalCustomerBal = customerAccounts.reduce((s, a) => s + Math.abs(Number(a.currentBalance || 0)), 0);
  const compositionTotal = totalCashLiquid + totalBankLiquid + totalAgentBal + totalCustomerBal;
  const pct = (v) => (compositionTotal > 0 ? (v / compositionTotal) * 100 : 0);

  return (
    <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-6 text-[var(--erp-text-primary)] pb-24 lg:pb-10">
      {/* Executive Header */}
      <PageHeader
        title="Master Capital & Accounts"
        subtitle="Manage Cash Drawers, Banks, Loan Agents, Customers, and Market Place ledgers."
        icon={Landmark}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AgentPaymentModal
              agentAccounts={[...agentAccounts, ...ughraniAccounts, ...uchakAccounts, ...staffAccounts]}
              ledgerAccounts={[...cashAccounts, ...bankAccounts]}
              vehicles={vehicles}
            />
            <UpadModals
              upadAccounts={[...staffAccounts, ...ughraniAccounts, ...uchakAccounts, ...agentAccounts]}
              ledgerAccounts={[...cashAccounts, ...bankAccounts]}
            />
            <AddAccountModal />
          </div>
        }
      />

      {/* Liquidity Composition Bar (Real live balances) */}
      <Card
        title="Capital & Liquidity Composition"
        subtitle="Live split across Cash, Bank, Loan Agents, and Customer Receivables"
        headerAction={
          <span className="num text-xs sm:text-sm font-bold text-[var(--erp-text-primary)]">
            Liquid: ₹{(totalCashLiquid + totalBankLiquid).toLocaleString('en-IN')}
          </span>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div className="h-3 w-full rounded-full overflow-hidden flex bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)]">
            {totalCashLiquid > 0 && (
              <div
                className="h-full bg-[#059669] dark:bg-[#34d399] transition-all duration-500"
                style={{ width: `${pct(totalCashLiquid)}%` }}
                title={`Cash: ₹${totalCashLiquid.toLocaleString('en-IN')}`}
              />
            )}
            {totalBankLiquid > 0 && (
              <div
                className="h-full bg-[#0284c7] dark:bg-[#38bdf8] transition-all duration-500"
                style={{ width: `${pct(totalBankLiquid)}%` }}
                title={`Bank: ₹${totalBankLiquid.toLocaleString('en-IN')}`}
              />
            )}
            {totalAgentBal > 0 && (
              <div
                className="h-full bg-[#6d4fc4] dark:bg-[#9d8bf0] transition-all duration-500"
                style={{ width: `${pct(totalAgentBal)}%` }}
                title={`Agents/Loans: ₹${totalAgentBal.toLocaleString('en-IN')}`}
              />
            )}
            {totalCustomerBal > 0 && (
              <div
                className="h-full bg-[#d97706] dark:bg-[#fbbf24] transition-all duration-500"
                style={{ width: `${pct(totalCustomerBal)}%` }}
                title={`Customers: ₹${totalCustomerBal.toLocaleString('en-IN')}`}
              />
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              { label: 'Cash Drawers', val: totalCashLiquid, dot: 'bg-[#059669] dark:bg-[#34d399]' },
              { label: 'Bank Accounts', val: totalBankLiquid, dot: 'bg-[#0284c7] dark:bg-[#38bdf8]' },
              { label: 'Loan Agents', val: totalAgentBal, dot: 'bg-[#6d4fc4] dark:bg-[#9d8bf0]' },
              { label: 'Customer Bal.', val: totalCustomerBal, dot: 'bg-[#d97706] dark:bg-[#fbbf24]' },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--erp-surface-subtle)]/70 border border-[var(--erp-border)]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${item.dot}`} />
                  <span className="text-[var(--erp-text-secondary)] font-medium truncate">
                    {item.label}
                  </span>
                </span>
                <span className="num font-bold text-[var(--erp-text-primary)] shrink-0">
                  ₹{item.val.toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <div className="flex flex-col gap-6 md:gap-8">

        {/* CASH DRAWERS */}
        <div className="flex flex-col w-full mb-2">
          <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
            <WalletCards size={18} className="text-emerald-500" />
            <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-white m-0 tracking-tight">Cash Drawers</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
            {cashAccounts.map(acc => (
              <CompactAccountCard
                key={acc.id}
                account={acc}
                selectedYear={year}
                selectedMonth={month}
                accentColor="emerald"
                balanceLogic={(b) => ({ color: b >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400' })}
              />
            ))}
            {cashAccounts.length === 0 && <p className="text-slate-400 text-xs sm:text-sm font-medium italic col-span-full">No cash accounts.</p>}
          </div>
        </div>

        {/* BANK ACCOUNTS */}
        <div className="flex flex-col w-full mb-3">
          <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
            <Landmark size={18} className="text-blue-500" />
            <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-white m-0 tracking-tight">Bank Accounts</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
            {bankAccounts.map(acc => (
              <CompactAccountCard
                key={acc.id}
                account={acc}
                selectedYear={year}
                selectedMonth={month}
                accentColor="blue"
                balanceLogic={(b) => ({ color: b >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600 dark:text-rose-400' })}
              />
            ))}
            {bankAccounts.length === 0 && <p className="text-slate-400 text-xs sm:text-sm font-medium italic col-span-full">No bank accounts.</p>}
          </div>
        </div>

        {/* LOAN AGENTS */}
        <div className="bg-white dark:bg-[#101726] p-3.5 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col w-full transition-colors">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5 mb-2">
            <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center border border-purple-100 dark:border-purple-800/40">
              <BriefcaseBusiness size={17} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-white m-0">Loan Agents</h3>
              <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 m-0 mt-0.5">Track pending loan payouts and commissions from DSA agents.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3">
            {agentAccounts.map(acc => (
              <AccountCard
                key={acc.id}
                account={acc}
                selectedYear={year}
                selectedMonth={month}
                categoryType="PURPLE"
                creditLabel="Loan Payouts Logged"
                debitLabel="Settled / Received"
                firmBalance={acc.currentBalance}
                balanceLogic={(b) => {
                  if (b === 0) return { color: 'text-slate-600 dark:text-slate-400', text: 'Settled' };
                  if (b > 0) return { color: 'text-emerald-600 dark:text-emerald-400', text: '+ Receivable' };
                  return { color: 'text-rose-600 dark:text-rose-400', text: '- Payable' };
                }}
              />
            ))}
            {agentAccounts.length === 0 && <p className="text-slate-400 text-xs sm:text-sm font-medium italic col-span-full py-2">No loan agents added.</p>}
          </div>
        </div>

        {/* CUSTOMER RECEIVABLES */}
        <CustomerAccountsSection
          customerAccounts={customerAccounts}
          vehicles={vehicles}
          ledgerAccounts={[...cashAccounts, ...bankAccounts]}
          agentAccounts={agentAccounts}
        />

        {/* MARKET PLACE */}
        <div className="bg-white dark:bg-[#101726] p-3.5 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col w-full transition-colors">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5 mb-2">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-100 dark:border-amber-800/40">
              <LineChart size={17} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-white m-0">Market Place</h3>
              <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 m-0 mt-0.5">Car repair vendors and parts. Track monthly advances (Upad) and work billed.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3">
            {ughraniAccounts.map(acc => (
              <AccountCard
                key={acc.id}
                account={acc}
                selectedYear={year}
                selectedMonth={month}
                categoryType="AMBER"
                creditLabel="Work Billed (Credit)"
                debitLabel="Upad Paid (Debit)"
                firmBalance={-acc.currentBalance}
                balanceLogic={(b) => {
                  if (b === 0) return { color: 'text-slate-600 dark:text-slate-400', text: 'Settled' };
                  if (b > 0) return { color: 'text-emerald-600 dark:text-emerald-400', text: '+ Advance Given' };
                  return { color: 'text-rose-600 dark:text-rose-400', text: '- Payable' };
                }}
              />
            ))}
            {ughraniAccounts.length === 0 && <p className="text-slate-400 text-xs sm:text-sm font-medium italic col-span-full py-2">No market place accounts added.</p>}
          </div>
        </div>

        {/* STAFF & EMPLOYEES */}
        <div className="bg-white dark:bg-[#101726] p-3.5 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col w-full transition-colors">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5 mb-2">
            <div className="w-8 h-8 rounded-lg bg-pink-50 dark:bg-pink-950/50 text-pink-600 dark:text-pink-400 flex items-center justify-center border border-pink-100 dark:border-pink-800/40">
              <Users2 size={17} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-white m-0">Staff & Employees</h3>
              <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 m-0 mt-0.5">Track staff Upad (Advances given) vs Salary and Bills settled.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3">
            {staffAccounts.map(acc => {
              const firmStaffBal = -acc.currentBalance;
              const availableUpad = acc.currentBalance < 0 ? Math.abs(acc.currentBalance) : 0;
              return (
                <AccountHistoryModal key={acc.id} account={acc} selectedYear={year} selectedMonth={month}>
                  <div className="bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-3.5 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md transition-all cursor-pointer flex flex-col h-full">
                    <div className="flex justify-between items-center mb-2.5 border-b border-slate-100 dark:border-slate-800/80 pb-2 gap-2">
                      <strong className="text-sm sm:text-[15px] font-black tracking-tight flex-1 truncate text-slate-900 dark:text-white" title={acc.name}>{acc.name}</strong>
                      <div className="shrink-0">
                        <DeleteAccountButton accountId={acc.id} accountName={acc.name} />
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 flex-1">
                      <div className="grid grid-cols-2 gap-1.5 sm:gap-2 mb-1">
                        <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Salary Paid</span>
                          <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">₹{acc.salaryGiven?.toLocaleString('en-IN') || '0'}</span>
                        </div>
                        <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Upad Used</span>
                          <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 truncate">₹{acc.upadUsed?.toLocaleString('en-IN') || '0'}</span>
                        </div>
                        <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Upad Given</span>
                          <span className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 truncate">₹{acc.upadGiven?.toLocaleString('en-IN') || '0'}</span>
                        </div>
                        <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Available Upad</span>
                          <span className="text-xs sm:text-sm font-black text-amber-600 dark:text-amber-400 truncate">₹{availableUpad.toLocaleString('en-IN')}</span>
                        </div>
                      </div>

                      <div className="mt-auto pt-1">
                        <div className="flex justify-between items-center bg-white dark:bg-[#0b0f19] border border-slate-200/80 dark:border-slate-800/90 p-2 sm:p-2.5 rounded-lg gap-2 shadow-2xs">
                          <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                            {firmStaffBal > 0 ? '+ Upad Taken' : (firmStaffBal < 0 ? '- Salary Due' : 'Settled')}
                          </span>
                          <span className={`text-base sm:text-lg font-black shrink-0 ${firmStaffBal > 0 ? 'text-emerald-600 dark:text-emerald-400' : (firmStaffBal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400')}`}>
                            {firmStaffBal === 0 ? '₹0' : `${firmStaffBal > 0 ? '+' : '-'}₹${Math.abs(firmStaffBal).toLocaleString('en-IN')}`}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </AccountHistoryModal>
              );
            })}
            {staffAccounts.length === 0 && <p className="text-slate-400 text-xs sm:text-sm font-medium italic col-span-full py-2">No staff accounts added.</p>}
          </div>
        </div>

        {/* UCHAK ACCOUNTS (TEMPORARY ADVANCES) */}
        {uchakAccounts.length > 0 && (
          <div className="bg-white dark:bg-[#101726] p-4 md:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col w-full border-l-4 border-l-orange-500 transition-colors">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3 mb-2">
              <Landmark size={18} className="text-orange-500" />
              <h3 className="text-base font-bold text-slate-800 dark:text-white m-0">Uchak (Temporary Advances)</h3>
            </div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3 mt-1">Short-term cash advances given to third parties. These accounts auto-hide when settled.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
              {uchakAccounts.map(acc => (
                <AccountCard
                key={acc.id}
                account={acc}
                selectedYear={year}
                selectedMonth={month}
                categoryType="ORANGE"
                  creditLabel="Settlement Received"
                  debitLabel="Advance Given"
                  firmBalance={-acc.currentBalance}
                  balanceLogic={(b) => {
                    if (b === 0) return { color: 'text-slate-600 dark:text-slate-400', text: 'Settled' };
                    if (b > 0) return { color: 'text-emerald-600 dark:text-emerald-400', text: '+ Receivable' };
                    return { color: 'text-rose-600 dark:text-rose-400', text: '- Payable' };
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* CAR PARTNERS */}
        <div className="bg-white dark:bg-[#101726] p-4 md:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col w-full transition-colors">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3 mb-2">
            <Handshake size={18} className="text-teal-500" />
            <h3 className="text-base font-bold text-slate-800 dark:text-white m-0">Car Partners</h3>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3 mt-1">Partners who co-invest in individual vehicles.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
            {carPartners.map(acc => (
              <PartnerAccountCard
                key={acc.id}
                account={acc}
                selectedYear={year}
                selectedMonth={month}
              />
            ))}
            {carPartners.length === 0 && <p className="text-slate-400 text-sm font-medium italic col-span-full py-2">No car partners added.</p>}
          </div>
        </div>

      </div>
    </div>
  );
}

function AccountCard({ account, categoryType = 'PURPLE', creditLabel, debitLabel, firmBalance, balanceLogic, hideTotals = false, selectedYear, selectedMonth }) {
  const effectiveBal = firmBalance !== undefined ? firmBalance : account.currentBalance;
  const { color, text } = balanceLogic(effectiveBal);
  const formattedAmount = Math.abs(effectiveBal).toLocaleString('en-IN');
  const sign = effectiveBal > 0 ? '+' : (effectiveBal < 0 ? '-' : '');

  return (
    <AccountHistoryModal account={account} selectedYear={selectedYear} selectedMonth={selectedMonth}>
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-3.5 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md transition-all cursor-pointer flex flex-col h-full bg-slate-50/70 dark:bg-slate-900/60">
        <div className="flex justify-between items-center mb-2.5 border-b border-slate-100 dark:border-slate-800/80 pb-2 gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
            <strong className="text-sm sm:text-[15px] font-black tracking-tight truncate text-slate-900 dark:text-white" title={account.name}>{account.name}</strong>
            {(account.type === 'DSA_AGENT' || account.type === 'FINANCIER') && (
              <EditAccountPhoneModal accountId={account.id} accountName={account.name} currentPhone={account.phone} />
            )}
          </div>
          <div className="shrink-0">
            <DeleteAccountButton accountId={account.id} accountName={account.name} />
          </div>
        </div>
        <div className="flex flex-col gap-2 flex-1">
          {!hideTotals && (
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 mb-0.5">
              <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">{creditLabel}</span>
                <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 truncate">₹{account.totalPaid?.toLocaleString('en-IN') || '0'}</span>
              </div>
              <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">{debitLabel}</span>
                <span className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 truncate">₹{account.totalExpenses?.toLocaleString('en-IN') || '0'}</span>
              </div>
            </div>
          )}

          {hideTotals && account.openingBalance > 0 && (
            <div className="flex justify-between items-center bg-white dark:bg-[#0b0f19] border border-slate-200/80 dark:border-slate-800/90 p-2 rounded-lg mb-1 shadow-2xs">
              <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Opening Balance</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">₹{account.openingBalance.toLocaleString('en-IN')}</span>
            </div>
          )}

          {(account.type === 'DSA_AGENT' || account.type === 'FINANCIER') && (
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 mb-0.5 mt-0.5">
              <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Cash Balance</span>
                <span className={`text-xs sm:text-sm font-bold truncate ${account.cashBalance > 0 ? 'text-emerald-600 dark:text-emerald-400' : (account.cashBalance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400')}`}>
                  {account.cashBalance < 0 ? '-' : (account.cashBalance > 0 ? '+' : '')}₹{Math.abs(account.cashBalance || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 p-2 bg-white dark:bg-[#0b0f19] rounded-lg border border-slate-200/80 dark:border-slate-800/90 shadow-2xs">
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Bank Balance</span>
                <span className={`text-xs sm:text-sm font-bold truncate ${account.bankBalance > 0 ? 'text-emerald-600 dark:text-emerald-400' : (account.bankBalance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400')}`}>
                  {account.bankBalance < 0 ? '-' : (account.bankBalance > 0 ? '+' : '')}₹{Math.abs(account.bankBalance || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          )}

          {account.pendingInvestments > 0 && (
            <div className="flex justify-between items-center bg-rose-50/50 dark:bg-rose-950/20 p-2 rounded-lg border border-rose-200/60 dark:border-rose-900/40 mb-0.5 gap-2 shadow-2xs">
              <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 truncate">Pending Capital</span>
              <span className="text-xs sm:text-sm font-black text-rose-700 dark:text-rose-400 shrink-0">₹{account.pendingInvestments.toLocaleString('en-IN')}</span>
            </div>
          )}

          <div className="mt-auto pt-1">
            <div className="flex justify-between items-center bg-white dark:bg-[#0b0f19] border border-slate-200/80 dark:border-slate-800/90 p-2 sm:p-2.5 rounded-lg gap-2 shadow-2xs">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">{text}</span>
              <span className={`text-base sm:text-lg font-black shrink-0 ${color}`}>
                {effectiveBal === 0 ? '₹0' : `${sign}₹${formattedAmount}`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </AccountHistoryModal>
  );
}

function CompactAccountCard({ account, accentColor = 'emerald', balanceLogic, selectedYear, selectedMonth }) {
  const { color } = balanceLogic(account.currentBalance);

  return (
    <AccountHistoryModal account={account} selectedYear={selectedYear} selectedMonth={selectedMonth}>
      <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md transition-all cursor-pointer flex items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`w-2 h-2 rounded-full ${accentColor === 'emerald' ? 'bg-emerald-500' : 'bg-blue-500'}`} />
            <strong className="text-xs sm:text-[14px] font-black tracking-tight m-0 leading-tight truncate text-slate-900 dark:text-white" title={account.name}>{account.name}</strong>
          </div>
          {account.openingBalance > 0 ? (
            <span className="text-[9px] sm:text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-none mt-1 truncate">Opening: ₹{account.openingBalance.toLocaleString('en-IN')}</span>
          ) : (
            <span className="text-[9px] sm:text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider leading-none mt-0.5">Tap for History</span>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <span className={`num text-sm sm:text-lg font-bold tracking-tight ${color}`}>
            {account.currentBalance < 0 ? '-' : ''}₹{Math.abs(account.currentBalance).toLocaleString('en-IN')}
          </span>
          <DeleteAccountButton accountId={account.id} accountName={account.name} />
        </div>
      </div>
    </AccountHistoryModal>
  );
}

function PartnerAccountCard({ account, selectedYear, selectedMonth }) {
  const cars = account.partnerVehicles || [];

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm flex flex-col h-full bg-white dark:bg-slate-900/60 hover:border-teal-300 dark:hover:border-teal-800/60 transition-all">
      <div className="flex justify-between items-center mb-2 border-b border-slate-100 dark:border-slate-800/80 pb-2 p-3 gap-2">
        <AccountHistoryModal account={account} selectedYear={selectedYear} selectedMonth={selectedMonth}>
          <div className="flex flex-col cursor-pointer min-w-0 flex-1">
            <strong className="text-sm sm:text-[15px] font-black tracking-tight truncate text-slate-900 dark:text-white" title={account.name}>{account.name}</strong>
            {Number(account.profitShare) > 0 && (
              <span className="text-[9px] font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 rounded uppercase tracking-wider w-max mt-0.5 border border-purple-100 dark:border-purple-800/50">{account.profitShare}% Firm Share</span>
            )}
          </div>
        </AccountHistoryModal>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {Number(account.profitShare) > 0 && (
            <EditProfitShareModal accountId={account.id} currentShare={account.profitShare || 0} accountName={account.name} />
          )}
          <DeleteAccountButton accountId={account.id} accountName={account.name} />
        </div>
      </div>

      <div className="flex flex-col gap-2 flex-1 px-3 sm:px-4 pb-3 sm:pb-4">
        {Number(account.profitShare) > 0 ? (
          <div className="text-xs text-purple-600/70 dark:text-purple-400/80 italic p-3 text-center border border-dashed border-purple-200 dark:border-purple-800/60 rounded-lg bg-purple-50/30 dark:bg-purple-950/20">Receives {account.profitShare}% of total firm profits. Tracked on Profit Dashboard.</div>
        ) : cars.length === 0 ? (
          <div className="text-xs text-teal-600/70 dark:text-teal-400/80 italic p-3 text-center border border-dashed border-teal-200 dark:border-teal-800/60 rounded-lg bg-teal-50/30 dark:bg-teal-950/20">No active vehicles.</div>
        ) : (
          <div className="flex flex-col gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 mb-0.5">Partner Vehicles ({cars.length})</span>
            {cars.map((car, idx) => {
              const partnerProfit = Math.round(Number(car.profit || 0) * (Number(car.profitSharePercentage) / 100));
              const isLoss = partnerProfit < 0;
              return (
                <AccountHistoryModal key={idx} account={account} filterVehicle={car} selectedYear={selectedYear} selectedMonth={selectedMonth}>
                  <div className="flex justify-between items-center bg-slate-50/80 dark:bg-[#101726] p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 shadow-2xs relative overflow-hidden cursor-pointer interactive-card group gap-2 hover:border-teal-400/50 transition-all">
                    <div className="flex flex-col z-10 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-200 leading-tight group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors truncate">{car.make} {car.model}</span>
                        <span className={`text-[9px] font-bold px-1 py-0.2 rounded ${car.status === 'SOLD' ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300' : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'}`}>
                          {car.status === 'SOLD' ? 'Sold' : 'Stock'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-0.5 truncate">
                        {car.registration || 'Unregistered'}
                        <span className="text-teal-600 dark:text-teal-400 font-bold ml-1">({Number(car.profitSharePercentage)}% share)</span>
                      </span>
                    </div>
                    <div className="flex flex-col items-end z-10 shrink-0">
                      {car.status === 'SOLD' ? (
                        <>
                          <span className="text-[9px] uppercase font-bold text-slate-400">Share Profit</span>
                          <span className={`text-xs sm:text-[13px] font-black leading-tight ${isLoss ? 'text-rose-600 dark:text-rose-400' : 'text-purple-700 dark:text-purple-300'}`}>
                            {isLoss ? '-₹' : '+₹'}{Math.abs(partnerProfit).toLocaleString('en-IN')}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-[9px] text-teal-600 dark:text-teal-400 uppercase font-bold">Invested</span>
                          <span className="text-xs sm:text-[13px] font-black text-teal-700 dark:text-teal-300 leading-tight">₹{Number(car.investmentAmount || car.purchasePrice || 0).toLocaleString('en-IN')}</span>
                        </>
                      )}
                    </div>
                  </div>
                </AccountHistoryModal>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
