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
      className="bg-[var(--erp-surface)] border border-[var(--erp-border)] hover:border-[var(--erp-accent-border)] rounded-xl p-3.5 shadow-[var(--erp-shadow-card)] flex flex-col gap-3 cursor-pointer transition-all"
    >
      {/* Band 1: Plate + Vehicle Title + Net Profit */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <IndianPlateBadge registration={car.registration} compact={true} />
          <h4 className="m-0 mt-1.5 text-sm font-bold text-[var(--erp-text-primary)] leading-snug truncate">
            {car.make} {car.model}
            {car.year ? (
              <span className="num text-[var(--erp-text-muted)] font-medium ml-1.5">{car.year}</span>
            ) : null}
          </h4>
          <div className="num text-[11px] text-[var(--erp-text-muted)] mt-0.5 truncate">
            {saleDateStr}
            {car.customerName ? ` · ${car.customerName}` : ''}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div
            className={`num text-base font-bold inline-flex items-center gap-0.5 ${
              displayProfit >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'
            }`}
          >
            {displayProfit >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            <span>
              {displayProfit >= 0 ? '+' : '-'}₹{Math.abs(displayProfit).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="text-[9px] uppercase tracking-wider font-semibold text-[var(--erp-text-muted)]">
            {hasPartner ? 'Firm Profit' : 'Net Profit'}
          </div>
        </div>
      </div>

      {/* Band 2: Clean Meta Pills */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <PartyChip isCustomer={agr.isCustomer} />
        {hasPartner && (
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
            Partner
          </span>
        )}
        {hasPartner && Number(car.partnerProfitShare || 0) > 0 && (
          <span className="num text-[10px] text-purple-600 dark:text-purple-400 font-semibold">
            Ptr: -₹{Number(car.partnerProfitShare).toLocaleString('en-IN')}
          </span>
        )}
      </div>

      {/* Band 3: Cost & Sale Box */}
      <div className="rounded-lg bg-[var(--erp-surface-subtle)]/75 border border-[var(--erp-border)] p-2.5 grid grid-cols-2 gap-2">
        <div>
          <span className="text-[10px] uppercase font-semibold text-[var(--erp-text-muted)] block">
            Total Cost
          </span>
          <span className="num text-xs font-bold text-[var(--erp-text-secondary)]">
            ₹{Number(car.totalCost || 0).toLocaleString('en-IN')}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[10px] uppercase font-semibold text-[var(--erp-text-muted)] block">
            Sale Amount
          </span>
          <span className="num text-sm font-bold text-[var(--erp-text-primary)]">
            ₹{Number(car.salePrice || 0).toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* Pending Banner (if any) */}
      {(hasSalePending || hasPurchasePending) && (
        <div className="flex flex-col gap-1.5">
          {hasSalePending && (
            <div className="flex items-center justify-between gap-2 flex-wrap px-2.5 py-2 rounded-lg bg-[var(--erp-warning-soft)] border border-[var(--erp-warning-border)]">
              <div className="text-[11px] font-semibold text-[var(--erp-warning)]">
                {isLoanAgent ? 'Loan Pending:' : 'Pending:'}{' '}
                <span className="num font-bold">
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer"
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
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold cursor-pointer"
                >
                  <HandCoins size={11} />
                  <span>Settle</span>
                </button>
              </div>
            </div>
          )}
          {hasPurchasePending && (
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--erp-danger-soft)] border border-[var(--erp-danger-border)] text-[11px] font-semibold text-[var(--erp-danger)]">
              <span>Purchase Payable</span>
              <span className="num font-bold">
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
