'use client';

import { HandCoins, MessageCircle, TrendingUp, TrendingDown } from 'lucide-react';
import {
  IndianPlateBadge,
  PartyChip,
  AgreementActionPill,
  getAgreementStatusSummary,
} from '../VehicleRowParts';

export default function SoldVehicleMobileCard({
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
    : 'Unknown';

  return (
    <div
      onClick={() => onSelectCar(car)}
      className="relative overflow-hidden bg-[var(--erp-surface)] border border-[var(--erp-border)]/90 active:border-[var(--erp-accent-border)] rounded-[20px] p-3.5 pl-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] dark:shadow-[0_4px_16px_-4px_rgba(0,0,0,0.45)] flex flex-col gap-2.5 cursor-pointer transition-transform duration-150 active:scale-[0.985]"
    >
      {/* Left Profit Status Rail */}
      <span
        aria-hidden="true"
        className={`absolute left-0 top-3.5 bottom-3.5 w-[3.5px] rounded-r-full ${
          displayProfit >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
        }`}
      />

      {/* Row 1: Car Identity + Net Profit Hero */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="m-0 text-[15px] font-extrabold text-[var(--erp-text-primary)] tracking-[-0.015em] leading-snug truncate">
            {car.make} {car.model}
            {car.year ? (
              <span className="num text-[var(--erp-text-muted)] font-semibold ml-1.5">{car.year}</span>
            ) : null}
          </h4>
          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
            <IndianPlateBadge registration={car.registration} compact={true} />
            <span className="num text-[10.5px] font-medium text-[var(--erp-text-muted)]">
              · {saleDateStr}
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div
            className={`num text-[16px] font-extrabold inline-flex items-center gap-0.5 tracking-[-0.02em] leading-tight whitespace-nowrap ${
              displayProfit >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'
            }`}
          >
            {displayProfit >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            <span>
              {displayProfit >= 0 ? '+' : '-'}₹{Math.abs(displayProfit).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="text-[9.5px] uppercase tracking-[0.06em] font-semibold text-[var(--erp-text-muted)] mt-0.5">
            {hasPartner ? 'Firm Profit' : 'Net Profit'}
          </div>
        </div>
      </div>

      {/* Row 2: Clean Inline Meta */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <PartyChip isCustomer={agr.isCustomer} />
          {hasPartner && (
            <span className="text-[10.5px] font-bold text-purple-600 dark:text-purple-400">
              • Partner{Number(car.partnerProfitShare || 0) > 0 ? ` (-₹${Number(car.partnerProfitShare).toLocaleString('en-IN')})` : ''}
            </span>
          )}
        </div>
        {car.customerName && (
          <span className="text-[11px] font-medium text-[var(--erp-text-muted)] truncate max-w-[115px] text-right">
            {car.customerName}
          </span>
        )}
      </div>

      {/* Row 3: Hairline Cost & Sale Strip (no nested box) */}
      <div className="pt-2.5 border-t border-[var(--erp-border)]/70 flex items-baseline justify-between gap-2">
        <div>
          <span className="text-[9.5px] uppercase font-semibold tracking-wider text-[var(--erp-text-muted)] mr-1.5">
            Cost
          </span>
          <span className="num text-[12.5px] font-bold text-[var(--erp-text-secondary)]">
            ₹{Number(car.totalCost || 0).toLocaleString('en-IN')}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[9.5px] uppercase font-semibold tracking-wider text-[var(--erp-text-muted)] mr-1.5">
            Sale
          </span>
          <span className="num text-[14px] font-extrabold text-[var(--erp-text-primary)]">
            ₹{Number(car.salePrice || 0).toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* Pending Banner (only when unpaid) */}
      {(hasSalePending || hasPurchasePending) && (
        <div className="flex flex-col gap-1.5">
          {hasSalePending && (
            <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl bg-[var(--erp-warning-soft)] border border-[var(--erp-warning-border)]/70">
              <div className="text-[11px] font-semibold text-[var(--erp-warning)]">
                {isLoanAgent ? 'Loan Due:' : 'Due:'}{' '}
                <span className="num font-extrabold">
                  ₹{Number(car.salePendingBalance).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {isLoanAgent && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenReceipt(car);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold cursor-pointer"
                  >
                    <MessageCircle size={11} />
                    <span>DSA</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSettleCar(car);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10.5px] font-bold cursor-pointer"
                >
                  <HandCoins size={11} />
                  <span>Settle</span>
                </button>
              </div>
            </div>
          )}
          {hasPurchasePending && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[var(--erp-danger-soft)] text-[11px] font-semibold text-[var(--erp-danger)]">
              <span>Seller Payable</span>
              <span className="num font-extrabold">
                ₹{Number(car.purchasePendingBalance).toLocaleString('en-IN')}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Action Button */}
      {onOpenAgreement && (
        <AgreementActionPill
          summary={agr}
          isBusy={isLoadingAgreement}
          onClick={(e) => {
            e.stopPropagation();
            onOpenAgreement(car);
          }}
          fullWidth={true}
          labelOverride={agr.agreement ? `${agr.statusLabel} · View / Print PDF` : 'Generate Sale PDF'}
        />
      )}
    </div>
  );
}
