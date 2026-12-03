/**
 * Production-Hardened Financial Audit PDF Generator
 * - Private output directory (never exposes sensitive financials in public/)
 * - Dynamic DB-driven calculations (zero hardcoded totals)
 * - Exponential-backoff retries, timeouts, atomic file writes, and structured logging
 */
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
const { jsPDF } = require('jspdf');
const autoTable = require('jspdf-autotable').default || require('jspdf-autotable');

const LOG = {
  info: (msg, meta = {}) => console.log(JSON.stringify({ level: 'INFO', ts: new Date().toISOString(), msg, ...meta })),
  warn: (msg, meta = {}) => console.warn(JSON.stringify({ level: 'WARN', ts: new Date().toISOString(), msg, ...meta })),
  error: (msg, meta = {}) => console.error(JSON.stringify({ level: 'ERROR', ts: new Date().toISOString(), msg, ...meta }))
};

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('DATABASE_URL=')) {
        return trimmed.slice('DATABASE_URL='.length).replace(/(^["'])|(["']$)/g, '');
      }
    }
  }
  throw new Error('DATABASE_URL is missing from environment and .env');
}

function createPool(databaseUrl) {
  const isLocal = /localhost|127\.0\.0\.1/i.test(databaseUrl);
  const allowSelfSigned = process.env.DB_SSL_REJECT_UNAUTHORIZED === 'false';
  return new Pool({
    connectionString: databaseUrl,
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 15000,
    statement_timeout: 30000,
    ssl: isLocal ? false : { rejectUnauthorized: !allowSelfSigned }
  });
}

async function withRetry(fn, { retries = 3, baseDelayMs = 500, label = 'operation' } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const isTransient = ['ECONNRESET', 'ETIMEDOUT', '57P01', '53300', '08006'].includes(err.code) ||
        /terminated unexpectedly|timeout/i.test(err.message);
      if (!isTransient || attempt === retries) break;
      const delay = baseDelayMs * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150);
      LOG.warn(`Retrying ${label}`, { attempt, delayMs: delay, error: err.message });
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

/**
 * Strips non-WinAnsi characters (e.g. emojis/unsupported scripts) so standard
 * PDF Helvetica never renders garbled glyph boxes.
 */
function sanitizePdfText(value, fallback = '-') {
  if (value === null || value === undefined) return fallback;
  const cleaned = String(value).replace(/[^\x20-\x7E\xA0-\xFF]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

function formatInr(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 'Rs 0';
  return `${num < 0 ? '-' : ''}Rs ${Math.abs(Math.round(num)).toLocaleString('en-IN')}`;
}

function computeAuditMetrics({ soldVehicles, partnerships, payouts, expenseStats, inStockCars }) {
  const partnerByVehicle = new Map();
  for (const p of partnerships) {
    const list = partnerByVehicle.get(p.vehicleId) || [];
    list.push(p);
    partnerByVehicle.set(p.vehicleId, list);
  }

  const payoutsByVehicle = new Map();
  for (const t of payouts) {
    const list = payoutsByVehicle.get(t.referenceId) || [];
    list.push(t);
    payoutsByVehicle.set(t.referenceId, list);
  }

  let sumBuy = 0;
  let sumSale = 0;
  let sumGross = 0;
  let sumPartner = 0;
  let sumNet = 0;

  const vehicleRows = soldVehicles.map((v, idx) => {
    const buy = Number(v.purchasePrice || 0);
    const sale = Number(v.salePrice || 0);
    const gross = sale - buy;
    const parts = partnerByVehicle.get(v.id) || [];
    const txs = payoutsByVehicle.get(v.id) || [];

    let partnerShare = 0;
    for (const p of parts) {
      const pName = (p.partnerName || '').toLowerCase();
      const matched = txs.filter(t =>
        pName ? ((t.description || '').toLowerCase().includes(pName) || parts.length === 1) : true
      );
      const cap = Number(v.isLegacy ? p.investmentAmount : (p.paidAmount || p.investmentAmount || 0));
      if (matched.length > 0) {
        const actualPaid = matched.reduce((s, t) => s + Number(t.amount || 0), 0);
        partnerShare += actualPaid > cap ? Math.max(0, actualPaid - cap) : actualPaid;
      } else {
        partnerShare += Math.round((gross * (Number(p.profitSharePercentage || 0) / 100)) * 100) / 100;
      }
    }

    const net = gross - partnerShare;
    sumBuy += buy;
    sumSale += sale;
    sumGross += gross;
    sumPartner += partnerShare;
    sumNet += net;

    return {
      index: idx + 1,
      registration: sanitizePdfText(v.registration, 'UNREG'),
      model: sanitizePdfText(v.model),
      buy,
      sale,
      gross,
      partnerShare,
      net
    };
  });

  const stockPartnerMap = new Map();
  for (const p of partnerships) {
    stockPartnerMap.set(p.vehicleId, (stockPartnerMap.get(p.vehicleId) || 0) + Number(p.investmentAmount || 0));
  }

  let stockFirmTotal = 0;
  for (const car of inStockCars) {
    const pCap = stockPartnerMap.get(car.id) || 0;
    stockFirmTotal += Math.max(0, Number(car.purchasePrice || 0) - pCap - Number(car.purchasePendingBalance || 0));
  }

  const approvedExpenseCount = Number(expenseStats?.count || 0);
  const approvedExpenseTotal = Number(expenseStats?.total || 0);

  return {
    vehicleRows,
    totals: {
      soldCount: soldVehicles.length,
      inStockCount: inStockCars.length,
      sumBuy,
      sumSale,
      sumGross,
      sumPartner,
      sumNet,
      approvedExpenseCount,
      approvedExpenseTotal,
      stockFirmTotal,
      netOperatingMargin: sumNet - approvedExpenseTotal
    }
  };
}

function buildAuditPdf(auditData, generatedAt = new Date()) {
  const { vehicleRows, totals } = auditData;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const addSectionHeader = (title, y) => {
    doc.setFillColor(30, 41, 59);
    doc.rect(14, y, pageWidth - 28, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(sanitizePdfText(title), 18, y + 5);
    return y + 10;
  };

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('HARIRAM CARS', 14, 12);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text('LIVE ACCOUNTING AUDIT & RECONCILIATION REPORT', 14, 18);
  doc.text(`Generated: ${generatedAt.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })} IST | Source: Live PostgreSQL`, 14, 23);

  let currentY = addSectionHeader('1. LIVE EXECUTIVE SUMMARY', 34);

  autoTable(doc, {
    startY: currentY,
    head: [['Accounting Domain', 'Count', 'Software Live Total']],
    body: [
      ['Sold Vehicles Firm Net Profit', `${totals.soldCount} Cars`, formatInr(totals.sumNet)],
      ['Approved Expenses', `${totals.approvedExpenseCount} Bills`, formatInr(totals.approvedExpenseTotal)],
      ['Showroom Stock Firm Capital', `${totals.inStockCount} Cars`, formatInr(totals.stockFirmTotal)],
      ['Net Operating Margin (Profit - Expenses)', '-', formatInr(totals.netOperatingMargin)]
    ],
    theme: 'grid',
    headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 95 },
      1: { halign: 'center', cellWidth: 35 },
      2: { halign: 'right', fontStyle: 'bold', cellWidth: 52 }
    },
    margin: { left: 14, right: 14 }
  });

  doc.addPage();
  currentY = addSectionHeader(`2. VEHICLE-BY-VEHICLE PROFIT (${totals.soldCount} SOLD CARS)`, 16);

  const tableBody = vehicleRows.map(r => [
    String(r.index),
    r.registration,
    r.model,
    Math.round(r.buy).toLocaleString('en-IN'),
    Math.round(r.sale).toLocaleString('en-IN'),
    Math.round(r.gross).toLocaleString('en-IN'),
    r.partnerShare > 0 ? Math.round(r.partnerShare).toLocaleString('en-IN') : '-',
    Math.round(r.net).toLocaleString('en-IN')
  ]);

  tableBody.push([
    'TOTAL',
    `${totals.soldCount} CARS`,
    '',
    Math.round(totals.sumBuy).toLocaleString('en-IN'),
    Math.round(totals.sumSale).toLocaleString('en-IN'),
    Math.round(totals.sumGross).toLocaleString('en-IN'),
    Math.round(totals.sumPartner).toLocaleString('en-IN'),
    Math.round(totals.sumNet).toLocaleString('en-IN')
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['#', 'Registration', 'Model', 'Buy (Rs)', 'Sale (Rs)', 'Gross (Rs)', 'Partner (Rs)', 'Firm Net (Rs)']],
    body: tableBody,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
    bodyStyles: { fontSize: 7, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 26, fontStyle: 'bold' },
      2: { cellWidth: 26 },
      3: { cellWidth: 24, halign: 'right' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 24, halign: 'right' },
      6: { cellWidth: 22, halign: 'right' },
      7: { cellWidth: 26, halign: 'right', fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.row.index === tableBody.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
    margin: { left: 14, right: 14 }
  });

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Hariram Cars Audit Report | Page ${i} of ${totalPages}`, 14, 290);
    doc.text('Confidential - Internal Management Only', pageWidth - 65, 290);
  }

  return Buffer.from(doc.output('arraybuffer'));
}

function writeFileAtomic(targetPath, buffer) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, targetPath);
}

async function main() {
  const databaseUrl = loadDatabaseUrl();
  const pool = createPool(databaseUrl);

  try {
    LOG.info('Fetching live accounting snapshot');
    const [soldRes, partRes, payoutRes, expRes, stockRes] = await withRetry(
      () => Promise.all([
        pool.query(`SELECT id, registration, model, "purchasePrice", "salePrice", "isLegacy" FROM "Vehicle" WHERE status = 'SOLD' ORDER BY "saleDate" ASC, "createdAt" ASC`),
        pool.query(`SELECT p."vehicleId", p."investmentAmount", p."paidAmount", p."profitSharePercentage", a.name AS "partnerName" FROM "Partnership" p LEFT JOIN "Account" a ON a.id = p."partnerAccountId"`),
        pool.query(`SELECT t."referenceId", t.amount, t.description FROM "Transaction" t JOIN "Account" a ON a.id = t."accountId" WHERE t.category = 'GENERAL' AND t.type = 'DEBIT' AND a.type IN ('BANK', 'CASH') AND (t.description ILIKE '%Settlement%')`),
        pool.query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(amount), 0) AS total FROM "Expense" WHERE status = 'APPROVED'`),
        pool.query(`SELECT id, "purchasePrice", "purchasePendingBalance" FROM "Vehicle" WHERE status = 'IN_STOCK'`)
      ]),
      { label: 'postgres_audit_snapshot' }
    );

    const auditData = computeAuditMetrics({
      soldVehicles: soldRes.rows,
      partnerships: partRes.rows,
      payouts: payoutRes.rows,
      expenseStats: expRes.rows[0],
      inStockCars: stockRes.rows
    });

    const pdfBuffer = buildAuditPdf(auditData);
    const outPath = process.env.AUDIT_PDF_OUT_PATH || path.join(__dirname, '../reports/Hariram_Cars_Accounting_Audit_Report.pdf');
    writeFileAtomic(outPath, pdfBuffer);

    LOG.info('Audit PDF generated successfully', { outPath, bytes: pdfBuffer.length, totals: auditData.totals });
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    LOG.error('Audit PDF generation failed', { error: err.message });
    process.exitCode = 1;
  });
}

module.exports = { computeAuditMetrics, sanitizePdfText, formatInr, buildAuditPdf };
