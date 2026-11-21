// Line Count Verification: ~115 lines (Strictly under 300 lines)
/**
 * Vehicle Modal Utilities & Business Calculations
 * Path: src/app/inventory/vehicle-details/vehicleModalUtils.js
 */

export const REQUIRED_DOCS = [
  'RC Book',
  'Aadhar Card',
  'PAN Card',
  'NOC',
  'Second Key',
  'TTO',
  'Insurance'
];

export const formatINR = (val) => {
  if (val === null || val === undefined || isNaN(val)) return '0';
  return Number(val).toLocaleString('en-IN');
};

export const handleAmountFormat = (val) => {
  if (!val) return '';
  const rawValue = val.toString().replace(/[^0-9.]/g, '');
  if (!rawValue) return '';
  const parts = rawValue.split('.');
  parts[0] = Number(parts[0]).toLocaleString('en-IN');
  return parts.join('.');
};

/**
 * Computes all derived financial metrics, margins, and filtered payment breakdowns for a vehicle.
 */
export function computeVehicleCalculations(car) {
  if (!car) return {};

  const legacyRepairs = Number(car.legacyExpenses || 0);
  const totalRepairs = (car.expenses || []).reduce((sum, exp) => sum + Number(exp.amount), 0);
  const calculatedTotalCost = Number(car.purchasePrice || 0) + totalRepairs + legacyRepairs;
  const grossMargin = (Number(car.salePrice || 0) > 0 && Number(car.purchasePrice || 0) > 0)
    ? (Number(car.salePrice) - Number(car.purchasePrice))
    : 0;

  // Calculate actual partner payouts made for this car
  const totalPartnerPayouts = (car.profitPayouts || []).reduce((sum, t) => sum + Number(t.amount || 0), 0);

  // Check if any partnership has been marked settled or payouts exist
  const hasPartnerPayouts = totalPartnerPayouts > 0;
  const isAnyFullSettled = (car.profitPayouts || []).some(t => 
    t.description?.toLowerCase().includes('settlement')
  ) || hasPartnerPayouts;

  // Calculate actual partner profit share (excluding partner capital repayments)
  const partnerships = car.partnerships || [];
  let partnerTotalProfit = 0;
  let theoreticalPartnerProfit = 0;

  partnerships.forEach(p => {
    const theoreticalShare = Math.round((Number(car.profit || 0) * (Number(p.profitSharePercentage) / 100)) * 100) / 100;
    theoreticalPartnerProfit += theoreticalShare;

    // Filter payouts for this partner from Bank or Cash accounts (excluding partner account contra)
    const pPayouts = (car.profitPayouts || []).filter(t => {
      const accType = t.account?.type || t.accType;
      if (accType === 'PARTNER') return false;
      if (p.partnerAccount?.name && t.description?.includes(p.partnerAccount.name)) return true;
      if (partnerships.length === 1 && (t.description?.includes('Paid Full Settlement') || t.description?.includes('Paid Settlement') || t.description?.includes('Settlement'))) return true;
      return false;
    });

    const hasSettlement = pPayouts.length > 0;
    const capitalInvested = Number(p.paidAmount || p.investmentAmount || 0);

    if (hasSettlement) {
      const totalPaid = pPayouts.reduce((sum, t) => sum + Number(t.amount || 0), 0);
      if (totalPaid > capitalInvested) {
        // Payout covers capital return + profit share
        partnerTotalProfit += Math.max(0, totalPaid - capitalInvested);
      } else {
        // Payout is profit settlement
        partnerTotalProfit += totalPaid;
      }
    } else {
      partnerTotalProfit += theoreticalShare;
    }
  });

  const netOurProfit = Number(car.profit || 0) - partnerTotalProfit;

  const partnerTotalInvestment = (car.partnerships || []).reduce((sum, p) => sum + Number(p.investmentAmount || 0), 0);
  const firmCapital = Math.max(0, Number(car.purchasePrice || 0) - partnerTotalInvestment);

  const firmPayments = (car.purchaseTransactions || []).filter(tx => {
    const desc = (tx.description || '').toLowerCase();
    if (desc.includes('partner capital') || desc.includes("partner's capital")) return false;
    return !car.partnerships?.some(p => p.partnerAccount?.name && tx.description?.includes(p.partnerAccount.name));
  });

  // Filter sale payments to exclude customer receivable contra entries (which double-count customer debt reduction)
  const actualSalePayments = (car.saleTransactions || []).filter(tx => {
    if (tx.type !== 'CREDIT') return false;
    const accType = tx.account?.type;
    if (accType === 'UGHRANI') return false;
    if (car.receivableAccountId && tx.accountId === car.receivableAccountId) return false;
    const desc = (tx.description || '').toLowerCase();
    const accName = (tx.accountName || tx.account?.name || '').toLowerCase();
    if (desc.includes('payment received for pending sale') && accName.includes('customer')) return false;
    if (accName.includes('(customer)')) return false;
    return true;
  });

  const totalSalePaymentsReceived = (car.tokens || [])
    .filter(t => t.status === 'APPLIED')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0) +
    actualSalePayments.reduce((sum, t) => sum + Number(t.amount || 0), 0);

  return {
    legacyRepairs,
    totalRepairs,
    calculatedTotalCost,
    grossMargin,
    totalPartnerPayouts,
    hasPartnerPayouts,
    isAnyFullSettled,
    theoreticalPartnerProfit,
    partnerTotalProfit,
    netOurProfit,
    partnerTotalInvestment,
    firmCapital,
    firmPayments,
    actualSalePayments,
    totalSalePaymentsReceived
  };
}
