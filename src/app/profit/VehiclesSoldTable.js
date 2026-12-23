'use client';

import { useState } from 'react';
import { Car } from 'lucide-react';
import VehicleDetailsModal from '@/app/inventory/VehicleDetailsModal';
import { Card, EmptyState } from '@/components/ui';

export default function VehiclesSoldTable({ vehicles = [], accounts = [] }) {
  const [selectedCar, setSelectedCar] = useState(null);

  return (
    <>
      <Card
        title="Vehicles Sold"
        subtitle="Click any row to inspect complete purchase, repair & settlement details"
        padding="none"
        headerAction={
          <span className="num text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-secondary)]">
            {vehicles.length} {vehicles.length === 1 ? 'car' : 'cars'}
          </span>
        }
      >
        {vehicles.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Car}
              title="No cars sold this month"
              description="Sold vehicles for the active month will appear here with cost, margin, and partner splits."
              compact
            />
          </div>
        ) : (
          <>
            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-[var(--erp-border)]">
              {vehicles.map((v) => {
                const hasPartner = Number(v.partnerShare || 0) > 0;
                const firmShare =
                  v.netOurProfit !== undefined
                    ? Number(v.netOurProfit)
                    : Number(v.profit || 0) - Number(v.partnerShare || 0);
                const buyPrice = Number(v.purchasePrice || 0);
                const repairs = Number(v.totalExpenses || 0);
                const cost = buyPrice + repairs;
                const salePrice = Number(v.salePrice || 0);
                const marginPct = cost > 0 ? (Number(v.profit || 0) / cost) * 100 : null;

                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedCar(v)}
                    className="w-full text-left p-4 hover:bg-[var(--erp-surface-subtle)]/50 transition-colors cursor-pointer flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-[var(--erp-text-primary)] truncate">
                          {v.make} {v.model}
                          {v.year ? ` (${v.year})` : ''}
                        </div>
                        <span className="num inline-flex mt-1 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-secondary)]">
                          {v.registration || 'UNREG'}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={`num text-[15px] font-bold ${firmShare >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'}`}>
                          {firmShare >= 0 ? '+' : '-'}₹{Math.abs(firmShare).toLocaleString('en-IN')}
                        </div>
                        {marginPct !== null && (
                          <span
                            className={`num inline-flex mt-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-semibold border ${
                              marginPct >= 0
                                ? 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]'
                                : 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border-[var(--erp-danger-border)]'
                            }`}
                          >
                            {marginPct >= 0 ? '+' : ''}
                            {marginPct.toFixed(1)}%
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--erp-border)] text-xs">
                      <div>
                        <span className="block text-[10px] uppercase font-semibold text-[var(--erp-text-muted)]">Buy</span>
                        <span className="num font-medium text-[var(--erp-text-secondary)]">
                          ₹{buyPrice.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase font-semibold text-[var(--erp-text-muted)]">Cost</span>
                        <span className="num font-medium text-[var(--erp-text-secondary)]">
                          ₹{cost.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] uppercase font-semibold text-[var(--erp-text-muted)]">Sale</span>
                        <span className="num font-semibold text-[var(--erp-text-primary)]">
                          ₹{salePrice.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    {hasPartner && (
                      <div className="num text-[11px] text-[var(--erp-warning)] font-medium">
                        Total profit ₹{Number(v.profit || 0).toLocaleString('en-IN')} · Partner -₹
                        {Number(v.partnerShare).toLocaleString('en-IN')}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/70">
                    <th className="px-5 py-3 text-left text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Vehicle</th>
                    <th className="px-4 py-3 text-right text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Buy</th>
                    <th className="px-4 py-3 text-right text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Total Cost</th>
                    <th className="px-4 py-3 text-right text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Sale</th>
                    <th className="px-5 py-3 text-right text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Firm Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--erp-border)]">
                  {vehicles.map((v) => {
                    const hasPartner = Number(v.partnerShare || 0) > 0;
                    const firmShare =
                      v.netOurProfit !== undefined
                        ? Number(v.netOurProfit)
                        : Number(v.profit || 0) - Number(v.partnerShare || 0);
                    const buyPrice = Number(v.purchasePrice || 0);
                    const cost = buyPrice + Number(v.totalExpenses || 0);
                    const salePrice = Number(v.salePrice || 0);
                    const marginPct = cost > 0 ? (Number(v.profit || 0) / cost) * 100 : null;

                    return (
                      <tr
                        key={v.id}
                        className="hover:bg-[var(--erp-surface-subtle)]/60 transition-colors cursor-pointer group"
                        onClick={() => setSelectedCar(v)}
                      >
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-[var(--erp-text-primary)] text-[13.5px] group-hover:text-[var(--erp-accent)] transition-colors">
                            {v.make} {v.model}
                            {v.year ? ` (${v.year})` : ''}
                          </div>
                          <span className="num text-[10px] font-semibold uppercase mt-1 inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] text-[var(--erp-text-secondary)]">
                            {v.registration || 'UNREG'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right num text-[13px] text-[var(--erp-text-secondary)] whitespace-nowrap">
                          {buyPrice > 0 ? `₹${buyPrice.toLocaleString('en-IN')}` : '-'}
                        </td>
                        <td className="px-4 py-3.5 text-right num text-[13px] text-[var(--erp-text-secondary)] whitespace-nowrap">
                          {cost > 0 ? `₹${cost.toLocaleString('en-IN')}` : '-'}
                        </td>
                        <td className="px-4 py-3.5 text-right num text-[13px] font-semibold text-[var(--erp-text-primary)] whitespace-nowrap">
                          {salePrice > 0 ? `₹${salePrice.toLocaleString('en-IN')}` : '-'}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="flex flex-col items-end">
                            <div className="flex items-center gap-1.5">
                              <span className={`num font-bold text-[15px] ${firmShare >= 0 ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]'}`}>
                                {firmShare >= 0 ? '+' : '-'}₹{Math.abs(firmShare).toLocaleString('en-IN')}
                              </span>
                              {marginPct !== null && (
                                <span
                                  className={`num px-1.5 py-0.2 rounded-full text-[10px] font-semibold border ${
                                    marginPct >= 0
                                      ? 'bg-[var(--erp-success-soft)] text-[var(--erp-success)] border-[var(--erp-success-border)]'
                                      : 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border-[var(--erp-danger-border)]'
                                  }`}
                                >
                                  {marginPct >= 0 ? '+' : ''}
                                  {marginPct.toFixed(1)}%
                                </span>
                              )}
                            </div>
                            {hasPartner && (
                              <span className="num text-[10.5px] text-[var(--erp-text-muted)] mt-0.5">
                                Total: ₹{Number(v.profit || 0).toLocaleString('en-IN')}{' '}
                                <span className="text-[var(--erp-warning)] font-semibold">
                                  (Partner: -₹{Number(v.partnerShare).toLocaleString('en-IN')})
                                </span>
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <VehicleDetailsModal
        car={selectedCar}
        isOpen={!!selectedCar}
        onClose={() => setSelectedCar(null)}
        accounts={accounts}
      />
    </>
  );
}
