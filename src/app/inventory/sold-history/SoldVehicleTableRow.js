'use client';

import { HandCoins, MessageCircle, TrendingUp, TrendingDown } from 'lucide-react';
import {
  IndianPlateBadge,
  PartyChip,
  AgreementActionPill,
  getAgreementStatusSummary,
} from '../VehicleRowParts';

export default function SoldVehicleTableRow({
  car,
  onSelectCar,
  onOpenReceipt,
  onSettleCar,
  onOpenAgreement,
  isLoadingAgreement = false,
}) {
  const displayProfit =
    car.firmNetProfit !== undefined && car.firmNetProfit !== null
      ? car.firmNetProfit
      : Number(car.salePrice || 0) - Number(car.purchasePrice || 0) - (car.partnerProfitShare || 0);
  const hasPartner = car.partnerships && car.partnerships.length > 0;
  const agr = getAgreementStatusSummary(car, 'SALE');
  const isLoanAgent =
    car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type);
  const hasSalePending = Number(car.salePendingBalance || 0) > 0;
  const hasPurchasePending = !car.isLegacy && Number(car.purchasePendingBalance || 0) > 0;
  const saleDateStr = car.saleDate
    ? new Date(car.saleDate).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

  return (
    <tr
      onClick={() => onSelectCar(car)}
      className="group hover:bg-[var(--erp-accent-soft)]/35 transition-colors cursor-pointer"
    >
      {/* Col 1: Crisp 2-line Vehicle Identity */}
      <td className="py-3.5 px-4 align-middle min-w-[215px]">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-semibold text-[var(--erp-text-primary)] tracking-[-0.01em] group-hover:text-[var(--erp-accent)] transition-colors truncate">
            {car.make} {car.model}
          </span>
          {car.year ? (
            <span className="num text-[11px] font-medium text-[var(--erp-text-muted)] shrink-0">
              {car.year}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5 mt-1.5">
          <IndianPlateBadge registration={car.registration} compact={true} />
          <PartyChip isCustomer={agr.isCustomer} />
          {hasPartner && (
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
              Partner
            </span>
          )}
        </div>
      </td>

      {/* Col 2: Buyer & Date */}
      <td className="py-3.5 px-3 align-middle min-w-[150px]">
        <div className="text-[13px] font-semibold text-[var(--erp-text-primary)] capitalize truncate max-w-[180px]">
          {car.customerName || '—'}
        </div>
        <div className="num text-[11px] text-[var(--erp-text-muted)] mt-0.5 whitespace-nowrap">
          {saleDateStr}
          {car.customerMobile ? ` · ${car.customerMobile}` : ''}
        </div>
      </td>

      {/* Col 3: Cost vs Sale */}
      <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
        <div className="num text-[13px] font-semibold text-[var(--erp-text-primary)]">
          Sale ₹{Number(car.salePrice || 0).toLocaleString('en-IN')}
        </div>
        <div className="num text-[11px] text-[var(--erp-text-muted)] mt-0.5">
          Cost ₹{Number(car.totalCost || 0).toLocaleString('en-IN')}
        </div>
      </td>

      {/* Col 4: Pending Receivable / Payable + Inline Settle */}
      <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
        {hasSalePending ? (
          <div className="flex flex-col items-end gap-1">
            <span className="num text-[12px] font-bold text-[var(--erp-warning)]">
              ₹{Number(car.salePendingBalance).toLocaleString('en-IN')}
              {car.receivableAccount?.name ? (
                <span className="font-medium text-[10px] text-[var(--erp-text-muted)] ml-1">
                  ({car.receivableAccount.name})
                </span>
              ) : null}
            </span>
            <div className="inline-flex items-center gap-1">
              {isLoanAgent && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenReceipt(car);
                  }}
                  title="Send WhatsApp Loan File Voucher"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition-colors cursor-pointer"
                >
                  <MessageCircle size={10} />
                  <span>DSA</span>
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSettleCar(car);
                }}
                title="Settle Pending Amount"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold transition-colors cursor-pointer"
              >
                <HandCoins size={10} />
                <span>Settle</span>
              </button>
            </div>
          </div>
        ) : hasPurchasePending ? (
          <span className="num text-[11px] font-semibold text-[var(--erp-danger)]">
            Pay ₹{Number(car.purchasePendingBalance).toLocaleString('en-IN')}
          </span>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--erp-success-soft)] text-[var(--erp-success)] border border-[var(--erp-success-border)]">
            Settled
          </span>
        )}
      </td>

      {/* Col 5: Dedicated Agreement Button */}
      <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
        {onOpenAgreement ? (
          <AgreementActionPill
            summary={agr}
            isBusy={isLoadingAgreement}
            onClick={(e) => {
              e.stopPropagation();
              onOpenAgreement(car);
            }}
            labelOverride={agr.agreement ? agr.statusLabel : 'Create PDF'}
          />
        ) : (
          <span className="text-xs text-[var(--erp-text-muted)]">—</span>
        )}
      </td>

      {/* Col 6: Firm Net Profit */}
      <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
        <div
          className={`num text-[15px] font-bold tracking-tight inline-flex items-center gap-1 ${
            displayProfit >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'
          }`}
        >
          {displayProfit >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
          <span>
            {displayProfit >= 0 ? '+' : '-'}₹{Math.abs(displayProfit).toLocaleString('en-IN')}
          </span>
        </div>
        {hasPartner && Number(car.partnerProfitShare || 0) > 0 && (
          <div className="num text-[10px] font-medium text-purple-600 dark:text-purple-400 mt-0.5">
            Partner: -₹{Number(car.partnerProfitShare).toLocaleString('en-IN')}
          </div>
        )}
      </td>
    </tr>
  );
}
