'use client';

import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowUpRight, ArrowDownRight, Clock, FileText, Trash2, MessageSquare, Car, HandCoins, CheckCircle2, FileSpreadsheet, FileDown, Download } from 'lucide-react';
import { getAccountTransactions } from '@/actions/accounts';
import { deleteExpense } from '@/actions/expenses';
import toast from 'react-hot-toast';
import TransactionReceiptModal from '@/components/TransactionReceiptModal';
import SettleCustomerPendingModal from '@/components/SettleCustomerPendingModal';
import EditAccountPhoneModal from './EditAccountPhoneModal';
import { openWhatsAppQuery } from '@/lib/shareHelper';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export default function AccountHistoryModal({ account, filterVehicle, children, ledgerAccounts = [], selectedYear, selectedMonth }) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [customerSummary, setCustomerSummary] = useState(null);
  const [modalLedgerAccounts, setModalLedgerAccounts] = useState(ledgerAccounts);
  const [currentAccountState, setCurrentAccountState] = useState(account);
  const [loading, setLoading] = useState(false);
  const [receiptTx, setReceiptTx] = useState(null);
  const [accountPhone, setAccountPhone] = useState(account.phone || '');
  const [isSettleOpen, setIsSettleOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

    const [viewMode, setViewMode] = useState(filterVehicle ? 'ALL' : 'MONTH');
  const [monthMeta, setMonthMeta] = useState(null);

  const fetchTransactions = async (mode = viewMode) => {
    setLoading(true);
    const yr = mode === 'MONTH' ? selectedYear : undefined;
    const mo = mode === 'MONTH' ? selectedMonth : undefined;
    const result = await getAccountTransactions(account.id, yr, mo);
    if (result.success) {
      setTransactions(result.transactions);
      setCustomerSummary(result.customerSummary || null);
      setMonthMeta(result.monthInfo || null);
      if (result.ledgerAccounts?.length) {
        setModalLedgerAccounts(result.ledgerAccounts);
      }
      if (result.account) {
        setCurrentAccountState(prev => ({
          ...prev,
          ...result.account
        }));
        if (result.account.phone !== undefined) {
          setAccountPhone(result.account.phone || '');
        }
      }
    }
    setLoading(false);
  };

  const openModal = async () => {
    setIsOpen(true);
    const initialMode = filterVehicle ? 'ALL' : (selectedYear !== undefined ? 'MONTH' : 'ALL');
    setViewMode(initialMode);
    await fetchTransactions(initialMode);
  };

  const reloadData = async () => {
    await fetchTransactions(viewMode);
  };

  const handleDeleteTx = async (txId) => {
    if (!window.confirm('Delete this ledger transaction? This will automatically reverse the account balance impact.')) {
      return;
    }
    const res = await deleteExpense(txId, true);
    if (res?.success) {
      toast.success('Transaction deleted');
      await reloadData();
    } else {
      toast.error(res?.error || 'Failed to delete');
    }
  };

  const isCustomerAccount = currentAccountState.name?.includes('(Customer)') || !!customerSummary;
  const customerPending = customerSummary ? customerSummary.pendingBalance : Math.abs(currentAccountState.currentBalance || 0);
  const isSettled = customerSummary ? customerSummary.isSettled : (Number(currentAccountState.currentBalance || 0) === 0);

  const settleCar = customerSummary ? {
    id: customerSummary.vehicleId,
    make: customerSummary.vehicleTitle.split(' ')[0] || 'Vehicle',
    model: customerSummary.vehicleTitle.split(' ').slice(1).join(' ') || '',
    registration: customerSummary.vehicleTitle,
    customerName: customerSummary.customerName,
    customerMobile: customerSummary.customerMobile,
    salePendingBalance: customerSummary.pendingBalance,
    receivableAccountId: currentAccountState.id,
    receivableAccount: currentAccountState
  } : null;

  const displayTxs = useMemo(() => {
    if (!transactions) return [];
    if (filterVehicle) {
      const targetVid = filterVehicle.vehicleId || filterVehicle.id;
      return transactions.filter(t => {
        if (t.isCarryOver) return false;
        if (t.referenceId && targetVid && t.referenceId === targetVid) return true;
        if (t.vehicle?.id && targetVid && t.vehicle.id === targetVid) return true;
        const desc = t.description?.toLowerCase() || '';
        if (filterVehicle.registration && filterVehicle.registration !== 'Unregistered') {
          return desc.includes(filterVehicle.registration.toLowerCase());
        }
        return desc.includes(filterVehicle.make?.toLowerCase()) && desc.includes(filterVehicle.model?.toLowerCase());
      });
    }
    return transactions;
  }, [transactions, filterVehicle]);

  const statementMetrics = useMemo(() => {
    let credit = 0;
    let debit = 0;
    displayTxs.forEach(t => {
      const amt = Number(t.amount || 0);
      if (t.type === 'CREDIT') credit += amt;
      else if (t.type === 'DEBIT') debit += amt;
    });
    return {
      inflow: credit,
      outflow: debit,
      net: credit - debit,
      count: displayTxs.length
    };
  }, [displayTxs]);

  const handleExportStatement = (exportFormat = 'excel') => {
    if (!displayTxs || displayTxs.length === 0) {
      toast.error('No transactions available to export.');
      return;
    }

    try {
      const accName = currentAccountState.name || 'Account';
      const accType = currentAccountState.type || '';
      const periodLabel = filterVehicle 
        ? `${filterVehicle.make} ${filterVehicle.model} (${filterVehicle.registration})`
        : (viewMode === 'MONTH' && selectedYear !== undefined && selectedMonth !== undefined
            ? new Date(selectedYear, selectedMonth, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' })
            : 'All Time History');

      const rawBal = Number(currentAccountState.currentBalance || 0);
      const isMarketPlace = currentAccountState.type === 'UGHRANI' && !isCustomerAccount;
      const isUchak = currentAccountState.type === 'UCHAK';
      const isStaff = currentAccountState.type === 'STAFF';
      const firmBal = (isMarketPlace || isUchak || isStaff) ? -rawBal : rawBal;

      const safeFileName = `HariramCars_${accName.replace(/[^a-zA-Z0-9_-]/g, '_')}_Statement`;

      const rows = displayTxs.map((t, idx) => ({
        'Sr. No': idx + 1,
        'Date': new Date(t.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        'Flow': t.type === 'CREDIT' ? 'CREDIT (+)' : 'DEBIT (-)',
        'Mode': t.transactionMode || 'CASH',
        'Amount (₹)': Number(t.amount || 0),
        'Description': t.description || t.category || '-',
        'Linked Vehicle': t.vehicle ? `${t.vehicle.make} ${t.vehicle.model} (${t.vehicle.registration || 'Unregistered'})` : (filterVehicle ? `${filterVehicle.make} ${filterVehicle.model} (${filterVehicle.registration})` : '-')
      }));

      if (exportFormat === 'excel') {
        const summary = [
          { 'Statement Summary': 'Firm Name', 'Details': 'HARIRAM CARS' },
          { 'Statement Summary': 'Account Name', 'Details': accName },
          { 'Statement Summary': 'Account Type', 'Details': accType },
          { 'Statement Summary': 'Contact Phone', 'Details': accountPhone || currentAccountState.phone || '-' },
          { 'Statement Summary': 'Statement Period', 'Details': periodLabel },
          { 'Statement Summary': 'Generated On', 'Details': new Date().toLocaleString('en-IN') },
          { 'Statement Summary': 'Total Records', 'Details': displayTxs.length },
          { 'Statement Summary': 'Total Money Received (Credits)', 'Details': `₹ ${statementMetrics.inflow.toLocaleString('en-IN')}` },
          { 'Statement Summary': 'Total Money Paid (Debits)', 'Details': `₹ ${statementMetrics.outflow.toLocaleString('en-IN')}` },
          { 'Statement Summary': 'Closing Account Balance', 'Details': `${firmBal >= 0 ? '+' : '-'}₹ ${Math.abs(firmBal).toLocaleString('en-IN')} (${firmBal >= 0 ? 'Receivable' : 'Payable'})` },
        ];

        const wb = XLSX.utils.book_new();
        const wsSummary = XLSX.utils.json_to_sheet(summary);
        const wsRows = XLSX.utils.json_to_sheet(rows);

        XLSX.utils.book_append_sheet(wb, wsSummary, "Statement Summary");
        XLSX.utils.book_append_sheet(wb, wsRows, "Transactions Register");
        XLSX.writeFile(wb, `${safeFileName}.xlsx`);
        toast.success(`Excel statement downloaded: ${accName}`);

      } else if (exportFormat === 'pdf') {
        const doc = new jsPDF('portrait');

        // Brand Header
        doc.setFontSize(16);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text("HARIRAM CARS", 14, 15);

        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(79, 70, 229);
        doc.text(`ACCOUNT STATEMENT: ${accName.toUpperCase()}`, 14, 21);

        doc.setFontSize(8);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(`Type: ${accType} | Phone: ${accountPhone || currentAccountState.phone || '-'} | Period: ${periodLabel} | Generated: ${new Date().toLocaleDateString('en-GB')}`, 14, 26);

        // KPI Box
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(14, 29, 182, 11, 1.5, 1.5, 'FD');
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(`Entries: ${displayTxs.length}`, 18, 36);
        doc.setTextColor(16, 185, 129);
        doc.text(`Credits: +Rs ${statementMetrics.inflow.toLocaleString('en-IN')}`, 60, 36);
        doc.setTextColor(239, 68, 68);
        doc.text(`Debits: -Rs ${statementMetrics.outflow.toLocaleString('en-IN')}`, 110, 36);
        doc.setTextColor(firmBal >= 0 ? 16 : 225, firmBal >= 0 ? 185 : 29, firmBal >= 0 ? 129 : 72);
        doc.text(`Bal: ${firmBal >= 0 ? '+' : '-'}Rs ${Math.abs(firmBal).toLocaleString('en-IN')}`, 155, 36);

        autoTable(doc, {
          startY: 44,
          head: [['#', 'Date', 'Flow', 'Mode', 'Amount (Rs)', 'Description', 'Linked Car']],
          body: rows.map(r => [
            r['Sr. No'],
            r['Date'],
            r['Flow'].includes('CREDIT') ? '+' : '-',
            r['Mode'],
            Number(r['Amount (₹)']).toLocaleString('en-IN'),
            r['Description'],
            r['Linked Vehicle']
          ]),
          theme: 'striped',
          headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          styles: { fontSize: 7, cellPadding: 2 }
        });

        doc.save(`${safeFileName}.pdf`);
        toast.success(`PDF statement downloaded: ${accName}`);
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to export statement: ' + (err.message || err));
    }
  };

  return (
    <>
      <div onClick={openModal} className="cursor-pointer h-full">
        {children}
      </div>

      {isOpen && mounted && createPortal(
        <div className="fixed inset-0 z-[99999] flex flex-col justify-end md:flex-row md:justify-end p-0 bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setIsOpen(false)}></div>
          <div className="bg-[var(--erp-surface)] rounded-t-3xl md:rounded-none md:rounded-l-2xl shadow-2xl w-full md:max-w-3xl overflow-hidden flex flex-col max-h-[92dvh] md:max-h-screen md:h-screen relative z-10 fade-in-up border-t md:border-t-0 md:border-l border-[var(--erp-border)]">
            {/* Mobile Drag Handle */}
            <div className="md:hidden flex justify-center pt-3 pb-1 bg-[var(--erp-surface-subtle)]">
              <div className="w-10 h-1 bg-[var(--erp-border-strong)] rounded-full"></div>
            </div>

            {/* Sticky Passbook Drawer Header */}
            <div className="px-5 py-4 md:px-6 md:py-5 border-b border-[var(--erp-border)] flex justify-between items-center bg-[var(--erp-surface-subtle)]/75 backdrop-blur-xl sticky top-0 z-10 transition-colors">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg md:text-xl font-bold text-slate-800 dark:text-white m-0">
                    {currentAccountState.name} {filterVehicle ? `(${filterVehicle.make} ${filterVehicle.model} - ${filterVehicle.registration})` : 'Ledger'}
                  </h2>
                  {(currentAccountState.type === 'DSA_AGENT' || currentAccountState.type === 'FINANCIER') && (
                    <EditAccountPhoneModal
                      accountId={currentAccountState.id}
                      accountName={currentAccountState.name}
                      currentPhone={accountPhone}
                      buttonStyle="header"
                    />
                  )}
                  {selectedYear !== undefined && selectedMonth !== undefined && !isCustomerAccount && (
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('MONTH');
                          fetchTransactions('MONTH');
                        }}
                        className={`px-2 py-0.5 rounded-md transition-all ${
                          viewMode === 'MONTH'
                            ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-2xs font-extrabold'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {new Date(selectedYear, selectedMonth, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' })}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('ALL');
                          fetchTransactions('ALL');
                        }}
                        className={`px-2 py-0.5 rounded-md transition-all ${
                          viewMode === 'ALL'
                            ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-2xs font-extrabold'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        All History {monthMeta?.allCount ? `(${monthMeta.allCount})` : ''}
                      </button>
                    </div>
                  )}
                </div>

                {/* Balance Status Line */}
                {filterVehicle ? (
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    <span className="text-xs font-bold text-teal-600 dark:text-teal-400 uppercase tracking-wider">
                      Partner Deal:
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800">
                      Share: {Number(filterVehicle.profitSharePercentage || 0)}%
                    </span>
                    {Number(filterVehicle.investmentAmount || 0) > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        Invested: ₹{Number(filterVehicle.investmentAmount).toLocaleString('en-IN')}
                      </span>
                    )}
                    {filterVehicle.status === 'SOLD' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                        Sold • Profit Share: ₹{Math.round(Number(filterVehicle.profit || 0) * (Number(filterVehicle.profitSharePercentage || 0) / 100)).toLocaleString('en-IN')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                        In Stock (Active)
                      </span>
                    )}
                  </div>
                ) : (
                  isCustomerAccount ? (
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Customer Status:
                      </span>
                      {!isSettled ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                          Pending to Pay: ₹{customerPending.toLocaleString('en-IN')} (Receivable)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 size={13} className="text-emerald-500" />
                          All Paid • Fully Settled (₹0)
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Account Balance:
                      </span>
                      {(() => {
                        const rawBal = Number(currentAccountState.currentBalance || 0);
                        const isMarketPlace = currentAccountState.type === 'UGHRANI' && !isCustomerAccount;
                        const isUchak = currentAccountState.type === 'UCHAK';
                        const isStaff = currentAccountState.type === 'STAFF';

                        // Calculate firm perspective balance (+ = Receivable, - = Payable)
                        const firmBal = (isMarketPlace || isUchak || isStaff) ? -rawBal : rawBal;

                        if (firmBal === 0) {
                          return (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              <CheckCircle2 size={13} className="text-slate-500" /> Settled • ₹0
                            </span>
                          );
                        }

                        if (firmBal > 0) {
                          return (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                              +₹{firmBal.toLocaleString('en-IN')} (Receivable)
                            </span>
                          );
                        }

                        return (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                            <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                            -₹{Math.abs(firmBal).toLocaleString('en-IN')} (Payable)
                          </span>
                        );
                      })()}
                    </div>
                  )
                )}
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExportStatement('excel')}
                  disabled={loading || displayTxs.length === 0}
                  title="Download Statement in Excel (.xlsx)"
                  className="px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1 disabled:opacity-40 cursor-pointer shadow-2xs active:scale-95"
                >
                  <FileSpreadsheet size={14} className="text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportStatement('pdf')}
                  disabled={loading || displayTxs.length === 0}
                  title="Download Statement in PDF (.pdf)"
                  className="px-2.5 py-1.5 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1 disabled:opacity-40 cursor-pointer shadow-2xs active:scale-95"
                >
                  <FileDown size={14} className="text-indigo-600 dark:text-indigo-400" />
                  <span className="hidden sm:inline">PDF</span>
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 rounded-full transition-colors border-none bg-transparent cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Content Body */}
            <div className="p-4 md:p-6 overflow-y-auto flex-1 bg-white dark:bg-[#101726] transition-colors">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-12 gap-4">
                  <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
                  <div className="text-slate-500 dark:text-slate-400 font-medium text-sm">Loading ledger entries...</div>
                </div>
              ) : (
                <>
                  {/* Customer Deal Overview Card */}
                  {customerSummary && (
                    <div className="mb-5 p-4 rounded-xl bg-gradient-to-br from-slate-50 to-indigo-50/30 dark:from-slate-900/90 dark:to-indigo-950/20 border border-slate-200 dark:border-slate-800 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200 dark:border-indigo-800 shrink-0">
                            <Car size={16} />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-slate-800 dark:text-white m-0">
                              {customerSummary.vehicleTitle}
                            </h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0">
                              Customer: {customerSummary.customerName} {customerSummary.customerMobile ? `• ${customerSummary.customerMobile}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {customerSummary.saleDate && (
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                              Sale Date: {new Date(customerSummary.saleDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                          {!customerSummary.isSettled && (
                            <button
                              type="button"
                              onClick={() => setIsSettleOpen(true)}
                              className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 text-xs font-bold rounded-lg shadow-sm flex items-center gap-1 transition-all cursor-pointer border-none"
                            >
                              <HandCoins size={12} />
                              <span>Settle Pay</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 3 Metric Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3">
                        {/* 1. Total Car Price */}
                        <div className="p-3 bg-white dark:bg-[#101726] rounded-lg border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Total Car Price
                          </span>
                          <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
                            ₹{customerSummary.salePrice.toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                            Agreed Sale Value
                          </span>
                        </div>

                        {/* 2. Already Paid */}
                        <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-lg border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                            Already Paid
                          </span>
                          <span className="text-base sm:text-lg font-black text-emerald-700 dark:text-emerald-400 mt-1">
                            ₹{customerSummary.alreadyPaid.toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 font-medium mt-0.5">
                            {customerSummary.isSettled ? 'Token + All Payments Received' : 'Token + Payments Received'}
                          </span>
                        </div>

                        {/* 3. Need to Pay / Pending */}
                        <div className={`p-3 rounded-lg border flex flex-col justify-between ${
                          customerSummary.isSettled 
                            ? 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800' 
                            : 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                        }`}>
                          <span className={`text-[10px] font-bold uppercase tracking-wider ${
                            customerSummary.isSettled ? 'text-slate-500 dark:text-slate-400' : 'text-amber-700 dark:text-amber-400'
                          }`}>
                            Need to Pay (Pending)
                          </span>
                          <span className={`text-base sm:text-lg font-black mt-1 ${
                            customerSummary.isSettled ? 'text-slate-600 dark:text-slate-300' : 'text-amber-700 dark:text-amber-400'
                          }`}>
                            {customerSummary.isSettled ? '₹0' : `₹${customerSummary.pendingBalance.toLocaleString('en-IN')}`}
                          </span>
                          <span className={`text-[10px] font-medium mt-0.5 ${
                            customerSummary.isSettled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                          }`}>
                            {customerSummary.isSettled ? '✓ Fully Cleared' : 'Remaining Balance Due'}
                          </span>
                        </div>
                      </div>

                      {/* Payment Progress Bar */}
                      <div className="mt-3 bg-white dark:bg-[#101726] p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800">
                        <div className="flex justify-between items-center text-xs font-bold mb-1.5">
                          <span className="text-slate-600 dark:text-slate-300">
                            Payment Progress
                          </span>
                          <span className={customerSummary.isSettled ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'}>
                            {customerSummary.paidPercentage}% Paid
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                          <div 
                            className={`h-full transition-all duration-500 ${
                              customerSummary.isSettled ? 'bg-emerald-500' : 'bg-indigo-600'
                            }`}
                            style={{ width: `${customerSummary.paidPercentage}%` }}
                          />
                        </div>
                        <div className="flex justify-between items-center text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-1">
                          <span>Paid: ₹{customerSummary.alreadyPaid.toLocaleString('en-IN')}</span>
                          <span>Pending: ₹{customerSummary.pendingBalance.toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {transactions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
                      <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center text-slate-400 dark:text-slate-500 mb-2">
                        <FileText size={24} />
                      </div>
                      <h3 className="text-lg font-bold text-slate-700 dark:text-slate-300 m-0">No Transactions Yet</h3>
                      <p className="text-slate-500 dark:text-slate-400 font-medium text-sm max-w-sm m-0">There are no ledger entries recorded for this account.</p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {/* Statement Quick Toolbar */}
                      {displayTxs.length > 0 && (
                        <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 flex-wrap">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Statement:</span>
                            <span className="bg-white dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                              {displayTxs.length} Records
                            </span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-100 dark:border-emerald-800/60">
                              +₹{statementMetrics.inflow.toLocaleString('en-IN')}
                            </span>
                            <span className="text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded-md border border-rose-100 dark:border-rose-800/60">
                              -₹{statementMetrics.outflow.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleExportStatement('excel')}
                              className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer active:scale-95"
                            >
                              <FileSpreadsheet size={13} />
                              <span>Excel</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportStatement('pdf')}
                              className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer active:scale-95"
                            >
                              <FileDown size={13} />
                              <span>PDF</span>
                            </button>
                          </div>
                        </div>
                      )}
                      {(() => {
                        let displayTxs = transactions;

                        if (filterVehicle) {
                          const targetVid = filterVehicle.vehicleId || filterVehicle.id;
                          displayTxs = transactions.filter(t => {
                            if (t.isCarryOver) return false;
                            if (t.referenceId && targetVid && t.referenceId === targetVid) {
                              return true;
                            }
                            if (t.vehicle?.id && targetVid && t.vehicle.id === targetVid) {
                              return true;
                            }
                            const desc = t.description?.toLowerCase() || '';
                            if (filterVehicle.registration && filterVehicle.registration !== 'Unregistered') {
                              return desc.includes(filterVehicle.registration.toLowerCase());
                            }
                            return desc.includes(filterVehicle.make.toLowerCase()) && desc.includes(filterVehicle.model.toLowerCase());
                          });
                        }

                        if (displayTxs.length === 0 && filterVehicle) {
                          return (
                            <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
                              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center text-slate-400 mb-2">
                                <FileText size={24} />
                              </div>
                              <h3 className="text-lg font-bold text-slate-700 dark:text-slate-300 m-0">No Transactions Found</h3>
                              <p className="text-slate-500 dark:text-slate-400 font-medium text-sm max-w-sm m-0">
                                There are no ledger entries explicitly linked to {filterVehicle.make} {filterVehicle.model} ({filterVehicle.registration}).
                              </p>
                            </div>
                          );
                        }

                        if (currentAccountState.type !== 'PARTNER' || filterVehicle) {
                          return displayTxs.map(t => (
                            <TransactionItem
                              key={t.id}
                              t={t}
                              isCustomerAccount={isCustomerAccount}
                              onDelete={handleDeleteTx}
                              onSendReceipt={(tx) => setReceiptTx(tx)}
                            />
                          ));
                        }

                        const grouped = {};
                        const unlinked = [];

                        currentAccountState.partnerVehicles?.forEach(v => {
                          const vid = v.vehicleId || v.id;
                          grouped[vid] = { vehicle: v, txs: [] };
                        });

                        transactions.forEach(t => {
                          if (t.isCarryOver) {
                            unlinked.push(t);
                            return;
                          }
                          let matched = false;
                          const targetVid = t.referenceId || t.vehicle?.id;

                          // 1. Precise foreign key match
                          if (targetVid && grouped[targetVid]) {
                            grouped[targetVid].txs.push(t);
                            matched = true;
                          } else if (currentAccountState.partnerVehicles) {
                            // 2. Strict registration match or make/model
                            const desc = t.description?.toLowerCase() || '';
                            for (const v of currentAccountState.partnerVehicles) {
                              const vid = v.vehicleId || v.id;
                              const hasReg = v.registration && v.registration !== 'Unregistered' && desc.includes(v.registration.toLowerCase());
                              const hasMakeModel = desc.includes(v.make.toLowerCase()) && desc.includes(v.model.toLowerCase());

                              if (hasReg || (!v.registration && hasMakeModel)) {
                                grouped[vid].txs.push(t);
                                matched = true;
                                break;
                              }
                            }
                          }

                          if (!matched) {
                            unlinked.push(t);
                          }
                        });

                        const vehicleGroups = Object.values(grouped);
                        const hasAnyData = vehicleGroups.some(g => g.txs.length > 0) || unlinked.length > 0 || vehicleGroups.length > 0;

                        if (!hasAnyData) {
                          return (
                            <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
                              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center text-slate-400 mb-2">
                                <FileText size={24} />
                              </div>
                              <h3 className="text-lg font-bold text-slate-700 dark:text-slate-300 m-0">No Transactions Found</h3>
                              <p className="text-slate-500 dark:text-slate-400 font-medium text-sm max-w-sm m-0">
                                No ledger transactions found for this partner account.
                              </p>
                            </div>
                          );
                        }

                        return (
                          <div className="flex flex-col gap-5">
                            {vehicleGroups.map(g => (
                              <div key={g.vehicle.vehicleId || g.vehicle.id} className="border border-teal-100 dark:border-teal-900/40 rounded-xl overflow-hidden shadow-sm bg-white dark:bg-[#101726]">
                                <div className="bg-teal-50/60 dark:bg-teal-950/30 px-4 py-3 border-b border-teal-100 dark:border-teal-900/40 flex justify-between items-center flex-wrap gap-2">
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <h4 className="m-0 text-[15px] font-bold text-slate-800 dark:text-white">
                                        {g.vehicle.make} {g.vehicle.model}
                                      </h4>
                                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                        {g.vehicle.registration || 'Unregistered'}
                                      </span>
                                      <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                        g.vehicle.status === 'SOLD' 
                                          ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300' 
                                          : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                      }`}>
                                        {g.vehicle.status === 'SOLD' ? 'Sold' : 'In Stock'}
                                      </span>
                                    </div>
                                    <p className="m-0 text-xs font-semibold text-teal-700 dark:text-teal-400 mt-1">
                                      Partner Share: {Number(g.vehicle.profitSharePercentage)}%
                                      {Number(g.vehicle.investmentAmount || 0) > 0 && ` • Invested: ₹${Number(g.vehicle.investmentAmount).toLocaleString('en-IN')}`}
                                      {g.vehicle.status === 'SOLD' && ` • Vehicle Profit: ₹${Math.round(Number(g.vehicle.profit || 0)).toLocaleString('en-IN')}`}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex flex-col">
                                  {g.txs.length > 0 ? (
                                    g.txs.map(t => (
                                      <TransactionItem
                                        key={t.id}
                                        t={t}
                                        isCustomerAccount={isCustomerAccount}
                                        onDelete={handleDeleteTx}
                                        onSendReceipt={(tx) => setReceiptTx(tx)}
                                        onShareWhatsApp={(tx) => openWhatsAppQuery(tx, modalLedgerAccounts)}
                                        className="border-b last:border-0 rounded-none border-slate-100 dark:border-slate-800 shadow-none"
                                      />
                                    ))
                                  ) : (
                                    <div className="py-3 px-4 text-xs text-slate-400 dark:text-slate-500 italic bg-slate-50/40 dark:bg-slate-900/20">
                                      {g.vehicle.status === 'IN_STOCK' 
                                        ? 'Vehicle currently in stock. Realized profit share transactions will be logged upon vehicle sale.' 
                                        : 'No transactions recorded for this vehicle.'}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}

                            {unlinked.length > 0 && (
                              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm bg-white dark:bg-[#101726]">
                                <div className="bg-slate-50 dark:bg-slate-900/50 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                                  <h4 className="m-0 text-[14px] font-bold text-slate-700 dark:text-slate-300">
                                    General Transactions
                                  </h4>
                                </div>
                                <div className="flex flex-col">
                                  {unlinked.map(t => (
                                    <TransactionItem
                                      key={t.id}
                                      t={t}
                                      isCustomerAccount={isCustomerAccount}
                                      onDelete={handleDeleteTx}
                                      onSendReceipt={(tx) => setReceiptTx(tx)}
                                      onShareWhatsApp={(tx) => openWhatsAppQuery(tx, modalLedgerAccounts)}
                                      className="border-b last:border-0 rounded-none border-slate-100 dark:border-slate-800 shadow-none"
                                    />
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 sm:px-6 sm:py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 transition-colors">
              <div className="flex items-center gap-2 flex-wrap">
                {isCustomerAccount && !isSettled && (
                  <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                    Remaining Pending: ₹{customerPending.toLocaleString('en-IN')}
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportStatement('excel')}
                    disabled={loading || displayTxs.length === 0}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                  >
                    <FileSpreadsheet size={13} />
                    <span>Download Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportStatement('pdf')}
                    disabled={loading || displayTxs.length === 0}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                  >
                    <FileDown size={13} />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-bold text-xs sm:text-sm shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Close Ledger
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Settle Modal directly from Ledger */}
      {isSettleOpen && settleCar && (
        <SettleCustomerPendingModal
          isOpen={isSettleOpen}
          onClose={() => setIsSettleOpen(false)}
          car={settleCar}
          accounts={modalLedgerAccounts}
          onSuccess={async () => {
            setIsSettleOpen(false);
            await reloadData();
          }}
        />
      )}

      {/* Receipt Modal */}
      {receiptTx && (() => {
        const isLoanAgent = currentAccountState.type === 'DSA_AGENT' || currentAccountState.type === 'FINANCIER';
        const isPendingLoanReceivable = receiptTx.description?.includes('Pending Receivable') || receiptTx.description?.includes('Pending Loan Disbursement');
        const v = receiptTx.vehicle || (customerSummary ? {
          make: customerSummary.vehicleTitle.split(' ')[0],
          model: customerSummary.vehicleTitle.split(' ').slice(1).join(' '),
          registration: customerSummary.vehicleTitle,
          salePrice: customerSummary.salePrice,
          customerName: customerSummary.customerName,
          customerMobile: customerSummary.customerMobile
        } : null);

        return (
          <TransactionReceiptModal
            isOpen={!!receiptTx}
            onClose={() => setReceiptTx(null)}
            receiptData={{
              accountId: currentAccountState.id,
              partyName: currentAccountState.name,
              partyType: isCustomerAccount ? 'Customer Account' : (isLoanAgent ? 'Loan Agent' : (currentAccountState.type || '')),
              phone: accountPhone || currentAccountState.phone || customerSummary?.customerMobile || '',
              amount: receiptTx.amount,
              date: receiptTx.date,
              type: receiptTx.type,
              transactionMode: receiptTx.transactionMode,
              description: receiptTx.description,
              currentBalance: customerSummary ? customerSummary.pendingBalance : currentAccountState.currentBalance,
              isLoanBooking: isLoanAgent && isPendingLoanReceivable,
              salePrice: v ? Number(v.salePrice || 0) : 0,
              downPayment: v ? Math.max(0, Number(v.salePrice || 0) - Number(receiptTx.amount || 0)) : 0,
              customerName: v?.customerName || customerSummary?.customerName || '',
              customerMobile: v?.customerMobile || customerSummary?.customerMobile || '',
              vehicleInfo: v ? `${v.make} ${v.model} (${v.registration || 'Unregistered'})` : (receiptTx.description || '')
            }}
          />
        );
      })()}
    </>
  );
}

function TransactionItem({ t, className = '', isCustomerAccount = false, onDelete, onSendReceipt, onShareWhatsApp }) {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async (e) => {
    e.stopPropagation();
    if (!onDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await onDelete(t.id);
    } finally {
      setIsDeleting(false);
    }
  };

  const isAutoEntry = t.description?.includes('Auto-Entry:');
  const isPendingReceivable = t.description?.includes('Pending Receivable');
  const isPaymentReceived = t.type === 'CREDIT' && (t.description?.includes('Payment Received') || t.description?.includes('Received Pending Payment'));

  return (
    <div className={`p-4 md:p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 md:gap-0 rounded-xl border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-all bg-white dark:bg-[#101726] group ${className}`}>
      <div className="flex items-start gap-3.5 flex-1 min-w-0">
        <div className={`mt-0.5 w-10 h-10 rounded-full flex items-center justify-center shrink-0 border ${
          t.type === 'CREDIT' 
            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-800/60' 
            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-800/60'
        }`}>
          {t.type === 'CREDIT' ? <ArrowDownRight size={18} /> : <ArrowUpRight size={18} />}
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="m-0 mb-1 font-bold text-slate-800 dark:text-white text-[14px] sm:text-[15px] leading-snug break-words">
            {t.description || t.category}
          </h4>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
            <span className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-md font-semibold border border-slate-200 dark:border-slate-700 shadow-2xs">
              <Clock size={12} className="text-slate-400" />
              {new Date(t.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
            </span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] uppercase font-bold tracking-wider shadow-2xs border ${
              (t.transactionMode === 'CASH' && t.category !== 'EXPENSE') 
                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800' 
                : t.transactionMode === 'BANK' 
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800' 
                  : 'bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-800'
            }`}>
              {t.category === 'EXPENSE' ? 'UGHRANI / PENDING' : t.transactionMode}
            </span>
            {t.isCarryOver && (
              <span className="px-2 py-0.5 rounded text-[10px] bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800">
                Opening Balance • Settlement
              </span>
            )}
            {isAutoEntry && (
              <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold border border-slate-200 dark:border-slate-700">
                Auto Entry
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between md:justify-end w-full md:w-auto border-t border-slate-100 dark:border-slate-800 md:border-t-0 pt-3 md:pt-0 mt-1 md:mt-0 gap-3 shrink-0">
        <div className="md:hidden text-xs font-bold text-slate-400 uppercase tracking-wider">
          {isCustomerAccount ? (t.type === 'CREDIT' ? 'Paid' : 'Pending Due') : 'Amount'}
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="text-right">
            <div className={`font-black text-base sm:text-lg tracking-tight ${
              t.type === 'CREDIT' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}>
              {t.type === 'CREDIT' ? '+' : '-'}₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            {isCustomerAccount && (
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t.type === 'CREDIT' ? 'Payment Received' : 'Pending Receivable'}
              </div>
            )}
          </div>

          {onShareWhatsApp && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onShareWhatsApp(t);
              }}
              title="Share Query on WhatsApp"
              className="py-1 px-2 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 active:scale-95 rounded-lg transition-all border border-emerald-200 dark:border-emerald-800 flex items-center gap-1 text-[11px] font-bold shadow-2xs cursor-pointer"
            >
              <MessageSquare size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span>WhatsApp</span>
            </button>
          )}

          {onSendReceipt && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSendReceipt(t);
              }}
              title="Send SMS / WhatsApp Receipt"
              className="py-1 px-2 text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 rounded-lg transition-all border border-slate-200 dark:border-slate-750 flex items-center gap-1 text-[11px] font-bold shadow-2xs cursor-pointer"
            >
              <FileText size={13} className="text-slate-500" />
              <span>SMS</span>
            </button>
          )}

          {onDelete && !t.isCarryOver && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              title="Delete transaction"
              className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors border border-transparent hover:border-red-200 dark:hover:border-red-800 opacity-80 md:opacity-0 group-hover:opacity-100 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
