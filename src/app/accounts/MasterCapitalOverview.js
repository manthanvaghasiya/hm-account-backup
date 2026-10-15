'use client';

import { useState } from 'react';
import { 
  WalletCards, 
  Landmark, 
  ArrowDownRight, 
  ArrowUpRight, 
  Scale, 
  Coins, 
  BriefcaseBusiness, 
  Users, 
  HandCoins, 
  Car,
  ChevronDown,
  ChevronUp,
  Info
} from 'lucide-react';

export default function MasterCapitalOverview({
  cashAccounts = [],
  bankAccounts = [],
  agentAccounts = [],
  customerAccounts = [],
  ughraniAccounts = [],
  staffAccounts = [],
  uchakAccounts = [],
  partnerAccounts = [],
  vehicles = [],
  purchasePendingVehicles = []
}) {
  const [showDetails, setShowDetails] = useState(false);

  // 1. LIQUID FUNDS (Cash + Banks)
  const totalCash = cashAccounts.reduce((sum, a) => sum + Math.max(0, Number(a.currentBalance || 0)), 0);
  const totalBank = bankAccounts.reduce((sum, a) => sum + Math.max(0, Number(a.currentBalance || 0)), 0);
  const totalLiquid = totalCash + totalBank;

  // 2. RECEIVABLES (Money WE have to RECEIVE / લેવાના છે -> Plus +)
  // a. Loan Agents (Bank Loan Disbursements pending)
  const loanReceivables = agentAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal > 0 ? sum + bal : sum;
  }, 0);

  // b. Customer Receivables (Direct Car buyers pending balances - excluding loan agents already tracked above)
  const customerReceivables = vehicles.reduce((sum, v) => {
    const isLoanAgent = v.receivableAccount && ['DSA_AGENT', 'FINANCIER'].includes(v.receivableAccount.type);
    if (isLoanAgent) return sum; // Tracked under loanReceivables above
    return sum + Number(v.salePendingBalance || 0);
  }, 0);

  // c. Market Place / Vendor Advances (Where Upad Paid > Work Billed)
  // In raw DB: vendor currentBalance = Credit (work) - Debit (upad).
  // When Debit > Credit, currentBalance < 0. From firm perspective, vendor owes us work/money: -currentBalance.
  const vendorAdvances = ughraniAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal < 0 ? sum + Math.abs(bal) : sum;
  }, 0);

  // d. Uchak Cash Advances (Temporary advances given to third parties)
  // In raw DB: advance is Debit, so currentBalance < 0. Party owes us: -currentBalance.
  const uchakReceivables = uchakAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal < 0 ? sum + Math.abs(bal) : sum;
  }, 0);

  // e. Staff Upad (Advances given to staff exceeding salary)
  // In raw DB: upad is Debit, so currentBalance < 0. Staff owes us: -currentBalance.
  const staffUpadReceivables = staffAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal < 0 ? sum + Math.abs(bal) : sum;
  }, 0);

  const totalReceivables = loanReceivables + customerReceivables + vendorAdvances + uchakReceivables + staffUpadReceivables;

  // 3. PAYABLES (Money WE have to PAY / દેવાના છે -> Minus -)
  // a. Market Place Unpaid Bills (Where Work Billed > Upad Paid)
  // In raw DB: currentBalance > 0 means Credit (work) > Debit (upad). Firm owes vendor: currentBalance.
  const vendorPayables = ughraniAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal > 0 ? sum + bal : sum;
  }, 0);

  // b. Staff Salary Due
  const staffSalariesDue = staffAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal > 0 ? sum + bal : sum;
  }, 0);

  // c. Loan Agent Payables (In rare case where firm owes loan agent)
  const loanPayables = agentAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal < 0 ? sum + Math.abs(bal) : sum;
  }, 0);

  // d. Car Purchase Udhari Payables (Vehicles bought with pending balance)
  const vehiclePurchasePayables = (purchasePendingVehicles || []).reduce(
    (sum, v) => sum + Number(v.purchasePendingBalance || 0), 0
  );

  // e. Uchak Temporary Deposits Received (Where third party deposited funds with us)
  const uchakPayables = uchakAccounts.reduce((sum, a) => {
    const bal = Number(a.currentBalance || 0);
    return bal > 0 ? sum + bal : sum;
  }, 0);

  const totalPayables = vendorPayables + staffSalariesDue + loanPayables + vehiclePurchasePayables + uchakPayables;

  // 4. NET WORKING CAPITAL
  // Liquid Funds + What we have to receive - What we have to pay
  const netWorkingCapital = totalLiquid + totalReceivables - totalPayables;

  return (
    <div className="w-full bg-white dark:bg-[#101726] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-4 sm:p-6 mb-6 transition-all">
      {/* Overview Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-slate-100 dark:border-slate-800/80 gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
            <Scale size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white m-0 tracking-tight">
                Master Capital Summary (મૂડી વિશ્લેષણ)
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800">
                Firm Perspective
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium m-0 mt-0.5">
              આપણા પોઈન્ટ ઓફ વ્યુથી: લેવાના નાણાં (+) પ્લસ | દેવાના નાણાં (-) માઇનસ
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowDetails(!showDetails)}
          className="self-start sm:self-center text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200/70 transition-all cursor-pointer border border-slate-200/60 dark:border-slate-700/60"
        >
          <span>{showDetails ? 'Hide Breakdown' : 'View Breakdown'}</span>
          {showDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {/* 4 Main Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        
        {/* Card 1: Liquid Funds */}
        <div className="p-4 rounded-xl bg-gradient-to-br from-slate-50 to-blue-50/40 dark:from-[#0d1424] dark:to-blue-950/20 border border-blue-100/80 dark:border-blue-900/40 flex flex-col justify-between relative overflow-hidden group hover:border-blue-300 dark:hover:border-blue-700 transition-all shadow-2xs">
          <div className="flex justify-between items-start mb-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                Liquid Funds (શિલક)
              </span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-1 tracking-tight">
                ₹{totalLiquid.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-blue-100/70 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-200/60 dark:border-blue-800/60">
              <Landmark size={18} />
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-2 border-t border-blue-100/60 dark:border-blue-900/30">
            <span>Cash: ₹{totalCash.toLocaleString('en-IN')}</span>
            <span>Bank: ₹{totalBank.toLocaleString('en-IN')}</span>
          </div>
        </div>

        {/* Card 2: Total Receivables (+) */}
        <div className="p-4 rounded-xl bg-gradient-to-br from-slate-50 to-emerald-50/50 dark:from-[#0d1424] dark:to-emerald-950/20 border border-emerald-100/80 dark:border-emerald-900/40 flex flex-col justify-between relative overflow-hidden group hover:border-emerald-300 dark:hover:border-emerald-700 transition-all shadow-2xs">
          <div className="flex justify-between items-start mb-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Total Receivables (લેવાના છે)
                </span>
                <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">
                  + PLUS
                </span>
              </div>
              <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tracking-tight">
                +₹{totalReceivables.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-100/70 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200/60 dark:border-emerald-800/60">
              <ArrowDownRight size={18} />
            </div>
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-2 border-t border-emerald-100/60 dark:border-emerald-900/30 truncate">
            Loan Agents: ₹{loanReceivables.toLocaleString('en-IN')} • Buyers: ₹{customerReceivables.toLocaleString('en-IN')}
          </div>
        </div>

        {/* Card 3: Total Payables (-) */}
        <div className="p-4 rounded-xl bg-gradient-to-br from-slate-50 to-rose-50/50 dark:from-[#0d1424] dark:to-rose-950/20 border border-rose-100/80 dark:border-rose-900/40 flex flex-col justify-between relative overflow-hidden group hover:border-rose-300 dark:hover:border-rose-700 transition-all shadow-2xs">
          <div className="flex justify-between items-start mb-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  Total Payables (દેવાના છે)
                </span>
                <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300">
                  - MINUS
                </span>
              </div>
              <div className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400 mt-1 tracking-tight">
                {totalPayables > 0 ? `-₹${totalPayables.toLocaleString('en-IN')}` : '₹0'}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-rose-100/70 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-200/60 dark:border-rose-800/60">
              <ArrowUpRight size={18} />
            </div>
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-2 border-t border-rose-100/60 dark:border-rose-900/30 truncate">
            Vendor Bills: ₹{vendorPayables.toLocaleString('en-IN')} • Salary Due: ₹{staffSalariesDue.toLocaleString('en-IN')}
          </div>
        </div>

        {/* Card 4: Net Working Capital */}
        <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 text-white flex flex-col justify-between relative overflow-hidden shadow-md ring-1 ring-white/10 group">
          <div className="absolute right-0 top-0 w-24 h-24 bg-indigo-500/10 rounded-full blur-xl pointer-events-none"></div>
          <div className="flex justify-between items-start mb-2 relative z-10">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                Net Working Capital (કુલ મૂડી)
              </span>
              <div className="text-xl sm:text-2xl font-black text-white mt-1 tracking-tight drop-shadow-sm">
                ₹{netWorkingCapital.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-white/10 text-white flex items-center justify-center shrink-0 border border-white/20 backdrop-blur-md">
              <Coins size={18} />
            </div>
          </div>
          <div className="text-[10px] sm:text-[11px] font-medium text-indigo-200/80 pt-2 border-t border-white/10 truncate relative z-10">
            શિલક + લેણી રકમ - દેવું (Net Worth)
          </div>
        </div>

      </div>

      {/* Expandable Breakdown Drawer */}
      {showDetails && (
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-4 animate-in fade-in slide-in-from-top-2 duration-200">
          
          {/* Detailed Receivables Breakdown */}
          <div className="bg-slate-50/80 dark:bg-slate-900/50 p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-800">
            <div className="flex items-center gap-2 mb-2.5 pb-2 border-b border-slate-200/60 dark:border-slate-800">
              <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                લેવાના નાણાંનું વિવરણ (+ Receivables)
              </span>
            </div>
            <div className="flex flex-col gap-2 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                  <BriefcaseBusiness size={13} className="text-purple-500" /> Loan Agents (DSA Banks):
                </span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  +₹{loanReceivables.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                  <Car size={13} className="text-indigo-500" /> Direct Car Buyers (Pending Ughrani):
                </span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  +₹{customerReceivables.toLocaleString('en-IN')}
                </span>
              </div>
              {vendorAdvances > 0 && (
                <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                  <span className="text-slate-600 dark:text-slate-400">Market Place Advances Given:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    +₹{vendorAdvances.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
              {uchakReceivables > 0 && (
                <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                  <span className="text-slate-600 dark:text-slate-400">Uchak Advances Given:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    +₹{uchakReceivables.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
              {staffUpadReceivables > 0 && (
                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                    <Users size={13} className="text-pink-500" /> Staff Upad Advance:
                  </span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    +₹{staffUpadReceivables.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Detailed Payables Breakdown */}
          <div className="bg-slate-50/80 dark:bg-slate-900/50 p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-800">
            <div className="flex items-center gap-2 mb-2.5 pb-2 border-b border-slate-200/60 dark:border-slate-800">
              <div className="w-2 h-2 rounded-full bg-rose-500"></div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                દેવાના નાણાંનું વિવરણ (- Payables)
              </span>
            </div>
            <div className="flex flex-col gap-2 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400">Market Place Unpaid Bills:</span>
                <span className={`font-bold ${vendorPayables > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                  {vendorPayables > 0 ? `-₹${vendorPayables.toLocaleString('en-IN')}` : '₹0'}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400">Staff Salaries Payable:</span>
                <span className={`font-bold ${staffSalariesDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                  {staffSalariesDue > 0 ? `-₹${staffSalariesDue.toLocaleString('en-IN')}` : '₹0'}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400">Loan Agent Deductions/Payables:</span>
                <span className={`font-bold ${loanPayables > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                  {loanPayables > 0 ? `-₹${loanPayables.toLocaleString('en-IN')}` : '₹0'}
                </span>
              </div>
              {vehiclePurchasePayables > 0 && (
                <div className="flex justify-between items-center py-1 border-b border-slate-200/40 dark:border-slate-800/50">
                  <span className="text-slate-600 dark:text-slate-400">Car Purchase Udhari:</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    -₹{vehiclePurchasePayables.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
              {uchakPayables > 0 && (
                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-600 dark:text-slate-400">Uchak Advances Received:</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    -₹{uchakPayables.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
