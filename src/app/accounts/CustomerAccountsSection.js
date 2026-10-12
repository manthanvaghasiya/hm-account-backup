'use client';

import { useState } from 'react';
import { UserCheck, Car, Phone, HandCoins, History, CheckCircle2, Archive, ChevronDown, ChevronUp } from 'lucide-react';
import AccountHistoryModal from './AccountHistoryModal';
import DeleteAccountButton from './DeleteAccountButton';
import TransactionReceiptModal from '@/components/TransactionReceiptModal';
import SettleCustomerPendingModal from '@/components/SettleCustomerPendingModal';

export default function CustomerAccountsSection({ customerAccounts = [], vehicles = [], ledgerAccounts = [] }) {
  const [settleVehicle, setSettleVehicle] = useState(null);
  const [receiptData, setReceiptData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // Group accounts with their linked vehicles and 7-day auto-removal calculation
  const enrichedCustomers = customerAccounts.map(acc => {
    // Find vehicle linked to this account
    const linkedVehicles = vehicles.filter(v => v.receivableAccountId === acc.id);
    
    // Total pending balance from linked vehicles or from account balance
    const vehiclePendingTotal = linkedVehicles.reduce((sum, v) => sum + Number(v.salePendingBalance || 0), 0);
    const balancePending = Math.abs(Number(acc.currentBalance || 0));
    const effectivePending = vehiclePendingTotal > 0 ? vehiclePendingTotal : balancePending;

    const primaryVehicle = linkedVehicles[0] || null;
    const phone = acc.phone || primaryVehicle?.customerMobile || '';
    const cleanName = acc.name.replace(/\s*\(Customer\)\s*/i, '').trim();

    // 7-day auto-removal rule:
    // When customer has given all payment (effectivePending === 0), they remain visible
    // for 7 days, and then are automatically hidden/removed from the active list.
    const isSettled = effectivePending === 0;
    const settledDateStr = primaryVehicle?.updatedAt || acc.updatedAt || acc.createdAt;
    const settledTimestamp = isSettled && settledDateStr ? new Date(settledDateStr).getTime() : null;
    const daysSinceSettled = isSettled && settledTimestamp
      ? Math.max(0, Math.floor((Date.now() - settledTimestamp) / (1000 * 60 * 60 * 24)))
      : 0;
    const isArchived = isSettled && daysSinceSettled >= 7;
    const daysRemaining = Math.max(0, 7 - daysSinceSettled);

    return {
      account: acc,
      cleanName,
      phone,
      linkedVehicles,
      primaryVehicle,
      effectivePending,
      isSettled,
      settledTimestamp,
      daysSinceSettled,
      isArchived,
      daysRemaining
    };
  });

  const activeCustomers = enrichedCustomers.filter(c => !c.isArchived);
  const archivedCustomers = enrichedCustomers.filter(c => c.isArchived);
  const totalReceivable = activeCustomers.reduce((sum, c) => sum + c.effectivePending, 0);

  const handleOpenReceipt = (customer) => {
    const v = customer.primaryVehicle;
    const salePrice = Number(v?.salePrice || 0);
    const loanAmount = customer.effectivePending;
    const downPayment = Math.max(0, salePrice - loanAmount);

    setReceiptData({
      accountId: customer.account.id,
      partyName: customer.cleanName,
      partyType: 'Customer Account',
      phone: customer.phone,
      amount: loanAmount,
      salePrice,
      downPayment,
      customerName: customer.cleanName,
      customerMobile: customer.phone,
      date: v?.saleDate || new Date(),
      isLoanBooking: false,
      vehicleInfo: v ? `${v.make} ${v.model} (${v.registration || 'Unregistered'})` : 'Vehicle Sale',
      type: 'DEBIT',
      description: `Pending Customer Receivable`
    });
    setShowReceiptModal(true);
  };

  const handleOpenSettle = (customer) => {
    if (customer.primaryVehicle) {
      setSettleVehicle({
        ...customer.primaryVehicle,
        customerName: customer.cleanName,
        customerMobile: customer.phone,
        salePendingBalance: customer.effectivePending,
        receivableAccount: customer.account
      });
    } else {
      setSettleVehicle({
        id: customer.account.id,
        make: 'Customer',
        model: 'Receivable',
        registration: customer.cleanName,
        customerName: customer.cleanName,
        customerMobile: customer.phone,
        salePendingBalance: customer.effectivePending,
        receivableAccountId: customer.account.id,
        receivableAccount: customer.account
      });
    }
  };

  return (
    <div className="bg-white dark:bg-[#101726] p-3.5 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col w-full transition-colors">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3 mb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-100 dark:border-emerald-800/40">
            <UserCheck size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-white m-0">
                Customer Receivables
              </h3>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                {activeCustomers.length} Active
              </span>
              {archivedCustomers.length > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                  {archivedCustomers.length} Auto-Archived (&gt;7d)
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 m-0 mt-0.5">
              Pending car sale payments owed by direct buyers. Fully paid customers automatically remove after 7 days.
            </p>
          </div>
        </div>

        {totalReceivable > 0 && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-2 self-start sm:self-center">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Total Receivable:
            </span>
            <span className="text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-300">
              ₹{totalReceivable.toLocaleString('en-IN')}
            </span>
          </div>
        )}
      </div>

      {/* Active Customers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
        {activeCustomers.map(customer => {
          const v = customer.primaryVehicle;
          const isSettled = customer.isSettled;

          return (
            <div 
              key={customer.account.id}
              className={`border rounded-xl p-3.5 flex flex-col justify-between hover:shadow-md transition-all group ${
                isSettled 
                  ? 'bg-emerald-50/20 dark:bg-emerald-950/10 border-emerald-200/60 dark:border-emerald-900/30' 
                  : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
              }`}
            >
              {/* Card Top */}
              <div>
                <div className="flex justify-between items-start gap-2 mb-2">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm sm:text-[15px] font-black text-slate-900 dark:text-white truncate m-0">
                      {customer.cleanName}
                    </h4>
                    {customer.phone && (
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                        <Phone size={11} className="text-emerald-500" />
                        <span>{customer.phone}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <DeleteAccountButton accountId={customer.account.id} accountName={customer.account.name} />
                  </div>
                </div>

                {/* Linked Vehicle Info */}
                {v ? (
                  <div className="bg-white dark:bg-[#101726] p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 mb-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                      <Car size={13} className="text-indigo-500 shrink-0" />
                      <span className="truncate">{v.make} {v.model}</span>
                      <span className="text-[9px] uppercase px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border border-slate-200 dark:border-slate-700">
                        {v.registration || 'UNREG'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      <span>Total: ₹{Number(v.salePrice || 0).toLocaleString('en-IN')}</span>
                      <span>Paid: ₹{(Number(v.salePrice || 0) - Number(v.salePendingBalance || 0)).toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white dark:bg-[#101726] p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 mb-3 text-[11px] text-slate-400 italic">
                    Direct Customer Account
                  </div>
                )}
              </div>

              {/* Balance & Actions */}
              <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-800">
                <div className="flex justify-between items-center mb-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isSettled ? 'Settlement' : 'Pending Amount'}
                  </span>
                  {isSettled ? (
                    <span 
                      title={`Fully settled. Automatically removes in ${customer.daysRemaining} days.`}
                      className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md flex items-center gap-1 border border-emerald-200 dark:border-emerald-800"
                    >
                      <CheckCircle2 size={12} /> Settled • Auto-removes in {customer.daysRemaining === 1 ? '1 day' : `${customer.daysRemaining} days`}
                    </span>
                  ) : (
                    <span className="text-base sm:text-lg font-black text-amber-600 dark:text-amber-400">
                      ₹{customer.effectivePending.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>

                {/* Action Buttons Row */}
                <div className="grid grid-cols-3 gap-1.5">
                  {!isSettled ? (
                    <button
                      type="button"
                      onClick={() => handleOpenSettle(customer)}
                      className="col-span-2 py-1.5 px-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-[11px] rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      title="Settle pending payment from customer"
                    >
                      <HandCoins size={13} />
                      <span>Settle Pay</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="col-span-2 py-1.5 px-2 bg-emerald-100/50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] rounded-lg flex items-center justify-center gap-1 border border-emerald-200/60 dark:border-emerald-800/40"
                    >
                      <CheckCircle2 size={12} />
                      <span>Fully Paid</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleOpenReceipt(customer)}
                    className="py-1.5 px-2 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-[11px] rounded-lg shadow-sm flex items-center justify-center gap-1 transition-all cursor-pointer"
                    title="Send WhatsApp Loan Voucher"
                  >
                    <span>🟢</span>
                    <span className="hidden sm:inline">Voucher</span>
                  </button>
                </div>

                {/* Ledger History Link */}
                <div className="mt-2 text-center">
                  <AccountHistoryModal account={customer.account} ledgerAccounts={ledgerAccounts}>
                    <button
                      type="button"
                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <History size={10} />
                      <span>View Ledger History</span>
                    </button>
                  </AccountHistoryModal>
                </div>
              </div>
            </div>
          );
        })}

        {activeCustomers.length === 0 && (
          <p className="text-slate-400 text-xs sm:text-sm font-medium italic col-span-full py-4 text-center">
            No customer accounts with pending balances. All accounts are settled.
          </p>
        )}
      </div>

      {/* 7-Day Auto-Removal Settled Archive Toggle */}
      {archivedCustomers.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowArchived(prev => !prev)}
            className="text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer bg-transparent border-none p-0"
          >
            <Archive size={13} className="text-slate-400" />
            <span>
              {showArchived 
                ? 'Hide Settled Archive' 
                : `Show Settled Archive (${archivedCustomers.length} fully settled accounts removed after 7 days)`}
            </span>
            {showArchived ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {showArchived && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 mt-3">
              {archivedCustomers.map(customer => {
                const v = customer.primaryVehicle;
                return (
                  <div 
                    key={customer.account.id}
                    className="bg-slate-50/40 dark:bg-slate-900/30 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col justify-between opacity-80 hover:opacity-100 transition-opacity"
                  >
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <h4 className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 truncate m-0">
                          {customer.cleanName}
                        </h4>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          Archived (&gt;7d)
                        </span>
                      </div>
                      {v && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0">
                          {v.make} {v.model} ({v.registration || 'UNREG'}) • ₹{Number(v.salePrice || 0).toLocaleString('en-IN')}
                        </p>
                      )}
                    </div>
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        ✓ Fully Paid
                      </span>
                      <AccountHistoryModal account={customer.account} ledgerAccounts={ledgerAccounts}>
                        <button
                          type="button"
                          className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <History size={10} />
                          <span>Ledger</span>
                        </button>
                      </AccountHistoryModal>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Settle Modal */}
      {settleVehicle && (
        <SettleCustomerPendingModal
          isOpen={!!settleVehicle}
          onClose={() => setSettleVehicle(null)}
          car={settleVehicle}
          accounts={ledgerAccounts}
          onSuccess={() => {
            setSettleVehicle(null);
          }}
        />
      )}

      {/* WhatsApp Receipt Modal */}
      {showReceiptModal && receiptData && (
        <TransactionReceiptModal
          isOpen={showReceiptModal}
          onClose={() => {
            setShowReceiptModal(false);
            setReceiptData(null);
          }}
          receiptData={receiptData}
        />
      )}
    </div>
  );
}
