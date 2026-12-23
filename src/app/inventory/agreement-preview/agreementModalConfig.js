export const AGREEMENT_TYPE_LABELS = {
  PURCHASE: 'Vehicle Purchase Agreement',
  SALE: 'Vehicle Sale & Delivery Agreement',
  BOOKING_TOKEN: 'Advance Booking Token Receipt',
};

export const AGREEMENT_STATUS_CONFIG = {
  DRAFT: {
    label: 'Draft',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-400',
  },
  PENDING_SIGN: {
    label: 'Waiting OTP',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500 animate-pulse',
  },
  CUSTOMER_SIGNED: {
    label: 'Customer Signed',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
    dot: 'bg-blue-500',
  },
  COMPLETED: {
    label: 'Signed',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  OFFLINE_SIGNED: {
    label: 'Offline Signed',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  FAILED: {
    label: 'Failed',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
  },
  EXPIRED: {
    label: 'Expired',
    className: 'bg-slate-100 text-slate-500 border-slate-200',
    dot: 'bg-slate-400',
  },
};

export function getSignerRoleBadgeMeta(agreementType, isCustomerDeal) {
  if (!isCustomerDeal) return null;
  if (agreementType === 'PURCHASE') {
    return {
      text: 'Customer as Seller — વાહન વેચનાર (Top)',
      className: 'bg-rose-50 text-rose-800 border-rose-200',
    };
  }
  if (agreementType === 'SALE') {
    return {
      text: 'Customer as Buyer — વાહન લેનાર (Bottom)',
      className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  return null;
}
