import { sanitizeSpreadsheetCell } from './exportMetrics.js';

export function formatExportDate(dateVal) {
  if (!dateVal) return '-';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

export function buildTxExportRows(transactions, selectedAccountObj = null) {
  return (transactions || []).map((t, idx) => ({
    'Sr. No': idx + 1,
    'Date': formatExportDate(t.date),
    'Flow': t.type === 'CREDIT' ? 'INCOME / IN (CREDIT)' : 'EXPENSE / OUT (DEBIT)',
    'Mode': t.transactionMode || 'CASH',
    'Amount (₹)': Number(t.amount || 0),
    'Account': sanitizeSpreadsheetCell(t.account?.name || selectedAccountObj?.name || 'N/A'),
    'Account Type': t.account?.type || selectedAccountObj?.type || 'N/A',
    'Category': t.category?.replace(/_/g, ' ') || 'GENERAL',
    'Description': sanitizeSpreadsheetCell(t.description || '-'),
    'Linked Vehicle': t.vehicle ? `${t.vehicle.make} ${t.vehicle.model} (${t.vehicle.registration || 'Unregistered'})` : '-',
    'Transaction ID': t.id
  }));
}

export function buildVehicleExportRows(vehicles) {
  return (vehicles || []).map((v, idx) => {
    const legacyCost = Number(v.legacyExpenses || 0);
    const standardRepairCost = v.expenses
      ?.filter(e => e.expenseType === 'CAR_EXPENSE' && e.status === 'APPROVED')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0) || 0;
    const totalRepairCost = standardRepairCost + legacyCost;
    const purchasePrice = Number(v.purchasePrice || 0);
    const totalCost = purchasePrice + totalRepairCost;
    const salePrice = v.status === 'SOLD' && v.salePrice != null ? Number(v.salePrice) : null;
    const grossMargin = salePrice != null ? salePrice - purchasePrice : null;
    const firmNet = v.status === 'SOLD' ? Number(v.firmNetProfit ?? v.profit ?? 0) : null;

    return {
      'Sr. No': idx + 1,
      'Vehicle': `${v.make} ${v.model}`,
      'Registration': v.registration || 'Unregistered',
      'Status': v.status === 'SOLD' ? 'SOLD' : 'IN STOCK',
      'Purchase Price (₹)': purchasePrice,
      'Total Repairs (₹)': totalRepairCost,
      'Total Investment (₹)': totalCost,
      'Sale Price (₹)': salePrice !== null ? salePrice : '-',
      'Gross Margin (₹)': grossMargin !== null ? grossMargin : '-',
      'Firm Net Profit (₹)': firmNet !== null ? firmNet : '-',
      'Purchase Date': formatExportDate(v.purchaseDate),
      'Sale Date': formatExportDate(v.saleDate),
      'Customer Name': sanitizeSpreadsheetCell(v.customerName || '-'),
      'Customer Mobile': v.customerMobile || '-',
      'Party Type': sanitizeSpreadsheetCell(v.partyType || (v.status === 'SOLD' ? v.salePartyType : v.purchasePartyType) || 'CUSTOMER'),
      'Agreement Status': sanitizeSpreadsheetCell(v.latestAgreementStatus || 'NONE')
    };
  });
}

export function buildAgreementExportRows(agreements) {
  return (agreements || []).map((a, idx) => ({
    'Sr. No': idx + 1,
    'Agreement ID': a.id || '-',
    'Created Date': formatExportDate(a.createdAt),
    'Type': sanitizeSpreadsheetCell(a.agreementType || '-'),
    'Vehicle': sanitizeSpreadsheetCell(a.vehicleLabel || '-'),
    'Registration': sanitizeSpreadsheetCell(a.vehicleReg || 'Unregistered'),
    'Party Type': sanitizeSpreadsheetCell(a.partyType || 'CUSTOMER'),
    'Signer Name': sanitizeSpreadsheetCell(a.signerName || '-'),
    'Status': sanitizeSpreadsheetCell(a.status || '-'),
    'Provider': sanitizeSpreadsheetCell(a.esignProvider || '-'),
    'Signed Date': formatExportDate(a.signedAt)
  }));
}

export function buildMessageLogExportRows(messageLogs) {
  return (messageLogs || []).map((l, idx) => ({
    'Sr. No': idx + 1,
    'Date': formatExportDate(l.createdAt),
    'Channel': sanitizeSpreadsheetCell(l.channel || '-'),
    'Event Type': sanitizeSpreadsheetCell(l.eventType || '-'),
    'Recipient (Masked)': sanitizeSpreadsheetCell(l.recipientMasked || '-'),
    'Reference ID': sanitizeSpreadsheetCell(l.referenceId || '-'),
    'Provider': sanitizeSpreadsheetCell(l.provider || '-'),
    'Delivery Status': sanitizeSpreadsheetCell(l.status || '-')
  }));
}

export function buildExpenseExportRows(expenses) {
  return (expenses || []).map((e, idx) => ({
    'Sr. No': idx + 1,
    'Date': formatExportDate(e.date),
    'Expense Type': e.expenseType?.replace(/_/g, ' ') || '-',
    'Amount (₹)': Number(e.amount || 0),
    'Description': sanitizeSpreadsheetCell(e.description || '-'),
    'Linked Car': e.vehicle ? `${e.vehicle.make} ${e.vehicle.model} (${e.vehicle.registration || 'Unregistered'})` : '-',
    'Status': e.status || 'APPROVED'
  }));
}

export function buildAccountExportRows(accounts) {
  return (accounts || []).map((a, idx) => ({
    'Sr. No': idx + 1,
    'Account Name': sanitizeSpreadsheetCell(a.name || '-'),
    'Type': a.type || '-',
    'Opening Balance (₹)': Number(a.openingBalance || 0),
    'Period Inflow (₹)': Number(a.periodCredit || 0),
    'Period Outflow (₹)': Number(a.periodDebit || 0),
    'Net Movement (₹)': Number(a.periodNet || 0),
    'Period Transactions': Number(a.txCount || 0),
    'Profit Share (%)': Number(a.profitShare || 0)
  }));
}

export async function downloadCsvFromRows(rows, fileName) {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.json_to_sheet(rows);
  const csvString = `\uFEFF${XLSX.utils.sheet_to_csv(sheet)}`;
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
