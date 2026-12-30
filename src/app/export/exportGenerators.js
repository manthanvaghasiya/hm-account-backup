import {
  buildTxExportRows,
  buildVehicleExportRows,
  buildExpenseExportRows,
  buildAccountExportRows,
  downloadCsvFromRows
} from './exportFormatters';

async function loadXlsx() {
  return import('xlsx');
}

async function loadPdfLibs() {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  return { jsPDF, autoTable };
}

function safePdfText(val, fallback = '-') {
  if (val === null || val === undefined) return fallback;
  const cleaned = String(val).replace(/[^\x20-\x7E]/g, '').trim();
  return cleaned || fallback;
}

function addPdfHeader(doc, title, subtitle, kpis) {
  // Flagship Hariram Motors Obsidian + Royal Violet Report Banner
  doc.setFillColor(11, 15, 23);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setFillColor(109, 79, 196);
  doc.rect(0, 22, 297, 1.3, 'F');

  doc.setFontSize(13.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(`HARIRAM MOTORS  ·  ${safePdfText(title.toUpperCase())}`, 14, 11);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(167, 148, 235);
  doc.text(safePdfText(subtitle), 14, 17.5);

  doc.setFillColor(248, 249, 252);
  doc.setDrawColor(218, 224, 232);
  doc.roundedRect(14, 26.5, 269, 11.5, 2, 2, 'FD');
  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);

  kpis.forEach((item, idx) => {
    const xPos = 18 + idx * 66;
    doc.setTextColor(...(item.color || [15, 23, 42]));
    doc.text(safePdfText(item.text), xPos, 33.8);
  });
}

function addPdfFooters(doc) {
  const count = doc.internal.getNumberOfPages();
  for (let i = 1; i <= count; i++) {
    doc.setPage(i);
    doc.setFillColor(109, 79, 196);
    doc.rect(0, 200.5, 297, 0.7, 'F');
    doc.setFillColor(11, 15, 23);
    doc.rect(0, 201.2, 297, 8.8, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(191, 201, 222);
    doc.text('Hariram Motors Accounting  ·  Simada Canal, BRTS Rd, Surat  ·  Confidential Internal Report', 14, 206.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(167, 148, 235);
    doc.text(`Page ${i} of ${count}`, 283, 206.8, { align: 'right' });
  }
}

export async function exportFilteredVehiclesReport({ vehicles, metrics, filterLabel, startDate, endDate, format }) {
  const rows = buildVehicleExportRows(vehicles);
  const safeSlug = filterLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `HariramCars_${safeSlug}_${startDate}_to_${endDate}`;

  if (format === 'csv') {
    await downloadCsvFromRows(rows, fileName);
    return rows.length;
  }

  if (format === 'excel') {
    const XLSX = await loadXlsx();
    const summary = [
      { 'Metric': 'Report View', 'Details': `Vehicles Report - ${filterLabel}` },
      { 'Metric': 'Date Range', 'Details': `${startDate} to ${endDate}` },
      { 'Metric': 'Total Vehicles', 'Details': vehicles.length },
      { 'Metric': 'Sold Vehicles', 'Details': metrics.soldCount },
      { 'Metric': 'In Showroom Vehicles', 'Details': metrics.inStockCount },
      { 'Metric': 'Total Purchase Price', 'Details': `₹ ${metrics.totalBought.toLocaleString('en-IN')}` },
      { 'Metric': 'Total Repairs', 'Details': `₹ ${metrics.totalRepairs.toLocaleString('en-IN')}` },
      { 'Metric': 'Total Investment', 'Details': `₹ ${metrics.totalCost.toLocaleString('en-IN')}` },
      { 'Metric': 'Total Sale Value', 'Details': `₹ ${metrics.totalSale.toLocaleString('en-IN')}` },
      { 'Metric': 'Total Gross Margin', 'Details': `₹ ${metrics.totalGrossProfit.toLocaleString('en-IN')}` },
      { 'Metric': 'Total Firm Net Profit', 'Details': `₹ ${metrics.totalProfit.toLocaleString('en-IN')}` }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Vehicles Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Vehicles List');
    XLSX.writeFile(wb, `${fileName}.xlsx`);
    return rows.length;
  }

  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF('landscape');
  addPdfHeader(doc, `VEHICLES - ${filterLabel}`, `Period: ${startDate} to ${endDate} | Generated: ${new Date().toLocaleDateString('en-GB')}`, [
    { text: `Vehicles: ${vehicles.length} (Sold: ${metrics.soldCount})` },
    { text: `Investment: Rs ${metrics.totalCost.toLocaleString('en-IN')}` },
    { text: `Total Sale: Rs ${metrics.totalSale.toLocaleString('en-IN')}` },
    { text: `Firm Net Profit: Rs ${metrics.totalProfit.toLocaleString('en-IN')}`, color: metrics.totalProfit >= 0 ? [16, 185, 129] : [225, 29, 72] }
  ]);

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Vehicle', 'Reg No', 'Status', 'Buy (Rs)', 'Repairs (Rs)', 'Total Cost (Rs)', 'Sale (Rs)', 'Net Profit (Rs)', 'Sale Date', 'Customer', 'Party', 'Agr. Status']],
    body: rows.map(r => [
      r['Sr. No'],
      safePdfText(r['Vehicle']),
      safePdfText(r['Registration']),
      r['Status'],
      Number(r['Purchase Price (₹)']).toLocaleString('en-IN'),
      Number(r['Total Repairs (₹)']).toLocaleString('en-IN'),
      Number(r['Total Investment (₹)']).toLocaleString('en-IN'),
      typeof r['Sale Price (₹)'] === 'number' ? r['Sale Price (₹)'].toLocaleString('en-IN') : '-',
      typeof r['Firm Net Profit (₹)'] === 'number' ? r['Firm Net Profit (₹)'].toLocaleString('en-IN') : '-',
      r['Sale Date'],
      safePdfText(r['Customer Name']),
      safePdfText(r['Party Type']),
      safePdfText(r['Agreement Status'])
    ]),
    theme: 'striped',
    headStyles: { fillColor: [11, 15, 23], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 252] },
    styles: { fontSize: 6.5, cellPadding: 2 },
    margin: { bottom: 14 },
  });
  addPdfFooters(doc);
  doc.save(`${fileName}.pdf`);
  return rows.length;
}

export async function exportFilteredExpensesReport({ expenses, totalAmount, filterLabel, startDate, endDate, format }) {
  const rows = buildExpenseExportRows(expenses);
  const safeSlug = filterLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `HariramCars_${safeSlug}_${startDate}_to_${endDate}`;

  if (format === 'csv') {
    await downloadCsvFromRows(rows, fileName);
    return rows.length;
  }

  if (format === 'excel') {
    const XLSX = await loadXlsx();
    const summary = [
      { 'Metric': 'Report View', 'Details': `Expense Vouchers - ${filterLabel}` },
      { 'Metric': 'Date Range', 'Details': `${startDate} to ${endDate}` },
      { 'Metric': 'Total Vouchers', 'Details': expenses.length },
      { 'Metric': 'Total Expense Amount', 'Details': `₹ ${totalAmount.toLocaleString('en-IN')}` }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Expenses Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Expense Vouchers');
    XLSX.writeFile(wb, `${fileName}.xlsx`);
    return rows.length;
  }

  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF('landscape');
  addPdfHeader(doc, `EXPENSES - ${filterLabel}`, `Period: ${startDate} to ${endDate} | Generated: ${new Date().toLocaleDateString('en-GB')}`, [
    { text: `Total Vouchers: ${expenses.length}` },
    { text: `Total Amount: Rs ${totalAmount.toLocaleString('en-IN')}`, color: [225, 29, 72] }
  ]);

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Date', 'Type', 'Amount (Rs)', 'Description', 'Linked Car', 'Status']],
    body: rows.map(r => [
      r['Sr. No'],
      r['Date'],
      safePdfText(r['Expense Type']),
      Number(r['Amount (₹)']).toLocaleString('en-IN'),
      safePdfText(r['Description']),
      safePdfText(r['Linked Car']),
      r['Status']
    ]),
    theme: 'striped',
    headStyles: { fillColor: [11, 15, 23], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 252] },
    styles: { fontSize: 7.5, cellPadding: 2.2 },
    margin: { bottom: 14 },
  });
  addPdfFooters(doc);
  doc.save(`${fileName}.pdf`);
  return rows.length;
}

export async function exportFilteredAccountsReport({ accounts, startDate, endDate, format }) {
  const rows = buildAccountExportRows(accounts);
  const fileName = `HariramCars_Accounts_Summary_${startDate}_to_${endDate}`;

  if (format === 'csv') {
    await downloadCsvFromRows(rows, fileName);
    return rows.length;
  }
  if (format === 'excel') {
    const XLSX = await loadXlsx();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Master Accounts');
    XLSX.writeFile(wb, `${fileName}.xlsx`);
    return rows.length;
  }

  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF('landscape');
  addPdfHeader(doc, 'MASTER ACCOUNTS SUMMARY', `Period: ${startDate} to ${endDate} | Generated: ${new Date().toLocaleDateString('en-GB')}`, [
    { text: `Total Accounts: ${accounts.length}` }
  ]);
  autoTable(doc, {
    startY: 41,
    head: [['#', 'Account Name', 'Type', 'Opening (Rs)', 'Inflow (Rs)', 'Outflow (Rs)', 'Net (Rs)', 'Tx Count', 'Share %']],
    body: rows.map(r => [
      r['Sr. No'],
      safePdfText(r['Account Name']),
      r['Type'],
      r['Opening Balance (₹)'].toLocaleString('en-IN'),
      r['Period Inflow (₹)'].toLocaleString('en-IN'),
      r['Period Outflow (₹)'].toLocaleString('en-IN'),
      r['Net Movement (₹)'].toLocaleString('en-IN'),
      r['Period Transactions'],
      `${r['Profit Share (%)']}%`
    ]),
    theme: 'striped',
    headStyles: { fillColor: [11, 15, 23], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 252] },
    styles: { fontSize: 7.5, cellPadding: 2.2 },
    margin: { bottom: 14 },
  });
  addPdfFooters(doc);
  doc.save(`${fileName}.pdf`);
  return rows.length;
}

export async function exportFilteredTransactionsReport({ transactions, txMetrics, title, fileName, startDate, endDate, selectedAccountObj, format }) {
  const rows = buildTxExportRows(transactions, selectedAccountObj);

  if (format === 'csv') {
    await downloadCsvFromRows(rows, fileName);
    return rows.length;
  }

  if (format === 'excel') {
    const XLSX = await loadXlsx();
    const summary = [
      { 'Metric': 'Report Title', 'Details': title },
      { 'Metric': 'Firm Name', 'Details': 'HARIRAM CARS' },
      { 'Metric': 'Selected Account', 'Details': selectedAccountObj ? `${selectedAccountObj.name} (${selectedAccountObj.type})` : 'All Filtered Accounts' },
      { 'Metric': 'Date Range', 'Details': `${startDate} to ${endDate}` },
      { 'Metric': 'Generated At', 'Details': new Date().toLocaleString('en-IN') },
      { 'Metric': 'Total Transactions', 'Details': transactions.length },
      { 'Metric': 'Cash/Bank Inflow (Credits)', 'Details': `₹ ${txMetrics.inflow.toLocaleString('en-IN')}` },
      { 'Metric': 'Cash/Bank Outflow (Debits)', 'Details': `₹ ${txMetrics.outflow.toLocaleString('en-IN')}` },
      { 'Metric': 'Net Period Movement', 'Details': `${txMetrics.net >= 0 ? '+' : ''}₹ ${txMetrics.net.toLocaleString('en-IN')}` }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Statement Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Transactions Register');
    XLSX.writeFile(wb, `${fileName}.xlsx`);
    return rows.length;
  }

  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF('landscape');
  addPdfHeader(doc, title, `Period: ${startDate} to ${endDate} | Generated: ${new Date().toLocaleDateString('en-GB')}`, [
    { text: `Total Records: ${transactions.length}` },
    { text: `Money In: Rs ${txMetrics.inflow.toLocaleString('en-IN')}`, color: [16, 185, 129] },
    { text: `Money Out: Rs ${txMetrics.outflow.toLocaleString('en-IN')}`, color: [239, 68, 68] },
    { text: `Net: ${txMetrics.net >= 0 ? '+' : ''}Rs ${txMetrics.net.toLocaleString('en-IN')}`, color: txMetrics.net >= 0 ? [16, 185, 129] : [225, 29, 72] }
  ]);

  autoTable(doc, {
    startY: 41,
    head: [['#', 'Date', 'Flow', 'Mode', 'Amount (Rs)', 'Account', 'Category', 'Description', 'Linked Car']],
    body: rows.map(r => [
      r['Sr. No'],
      r['Date'],
      r['Flow'].includes('CREDIT') ? '+' : '-',
      r['Mode'],
      Number(r['Amount (₹)']).toLocaleString('en-IN'),
      safePdfText(r['Account']),
      r['Category'],
      safePdfText(r['Description']),
      safePdfText(r['Linked Vehicle'])
    ]),
    theme: 'striped',
    headStyles: { fillColor: [11, 15, 23], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 252] },
    styles: { fontSize: 7, cellPadding: 2.2 },
    margin: { bottom: 14 },
  });
  addPdfFooters(doc);
  doc.save(`${fileName}.pdf`);
  return rows.length;
}
