'use client';

import { useState, useMemo, useDeferredValue } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Search,
  CarFront,
  History,
  ChevronDown,
  ChevronRight,
  Coins,
  LayoutGrid,
  List,
  X,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { usePreferences, recordRecentVehicle, hapticTap } from '@/lib/usePreferences';
import SoldHistoryClientList from './SoldHistoryClientList';
import { generateVehicleAgreement } from '@/actions/agreements';
import { Card, EmptyState } from '@/components/ui';
import {
  IndianPlateBadge,
  VehicleAgeBadge,
  DocsScoreMeter,
  PartyChip,
  AgreementActionPill,
  getAgreementStatusSummary,
  getDocsCompleteness,
  calculateDaysInStock,
} from './VehicleRowParts';

const VehicleDetailsModal = dynamic(() => import('./VehicleDetailsModal'), { ssr: false });
const ReceiveTokenModal = dynamic(() => import('./ReceiveTokenModal'), { ssr: false });
const AgreementPreviewModal = dynamic(() => import('./AgreementPreviewModal'), { ssr: false });

const VALID_FILTERS = new Set([
  'ALL',
  'AVAILABLE',
  'BOOKED',
  'PENDING_ESIGN',
  'MISSING_DOCS',
  'DEALER',
  'SOLD',
]);

export default function InventoryClientList({
  inStock,
  sold,
  accounts = [],
  initialSelectedCar = null,
  initialFilter = 'ALL',
  esignMeter = null,
}) {
  const router = useRouter();
  const [prefs, updatePrefs] = usePreferences();
  const [selectedCar, setSelectedCar] = useState(initialSelectedCar);
  const [receivingTokenCar, setReceivingTokenCar] = useState(null);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [previewVehicleLabel, setPreviewVehicleLabel] = useState('');
  const [openingAgreementCarId, setOpeningAgreementCarId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState(() => {
    if (VALID_FILTERS.has(initialFilter) && initialFilter !== 'ALL') return initialFilter;
    if (typeof window !== 'undefined') {
      try {
        const saved = window.sessionStorage.getItem('hm_inv_filter');
        if (saved && VALID_FILTERS.has(saved)) return saved;
      } catch {}
    }
    return VALID_FILTERS.has(initialFilter) ? initialFilter : 'ALL';
  });
  const viewMode = prefs.inventoryViewMode === 'GRID' ? 'GRID' : 'TABLE';
  const setViewMode = (mode) => {
    hapticTap(8);
    updatePrefs({ inventoryViewMode: mode === 'GRID' ? 'GRID' : 'TABLE' });
  };
  const openCarDetails = (car) => {
    hapticTap(6);
    if (car) recordRecentVehicle(car);
    setSelectedCar(car);
  };
  const handleManualRefresh = () => {
    if (isRefreshing) return;
    hapticTap(8);
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 650);
  };
  const [showEsignMeter, setShowEsignMeter] = useState(false);

  const handleOpenVehicleAgreement = async (e, car) => {
    e.stopPropagation();
    const { purchaseAgr } = getAgreementStatusSummary(car, 'PURCHASE');
    const vLabel = `${car.make} ${car.model} (${car.registration || 'UNREG'})`;
    if (purchaseAgr) {
      setPreviewVehicleLabel(vLabel);
      setPreviewAgreement(purchaseAgr);
      return;
    }
    setOpeningAgreementCarId(car.id);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: car.id,
        agreementType: 'PURCHASE',
        checklistDocs: Array.isArray(car.receivedDocs) ? car.receivedDocs : [],
      });
      if (res?.success && res.agreement) {
        setPreviewVehicleLabel(vLabel);
        setPreviewAgreement(res.agreement);
        router.refresh();
      } else {
        toast.error(res?.error || 'Could not open agreement');
      }
    } finally {
      setOpeningAgreementCarId(null);
    }
  };

  const filterCounts = useMemo(() => {
    const list = inStock || [];
    return {
      ALL: list.length,
      AVAILABLE: list.filter((c) => !c.tokens?.some((t) => t.status === 'ACTIVE')).length,
      BOOKED: list.filter((c) => c.tokens?.some((t) => t.status === 'ACTIVE')).length,
      PENDING_ESIGN: list.filter((c) => getAgreementStatusSummary(c, 'PURCHASE').needsCustomerEsign)
        .length,
      MISSING_DOCS: list.filter((c) => {
        const { count, total } = getDocsCompleteness(c);
        return count < total;
      }).length,
      DEALER: list.filter((c) => c.purchasePartyType === 'DEALER').length,
      SOLD: sold?.length || 0,
    };
  }, [inStock, sold]);

  const filteredStock = useMemo(() => {
    if (!inStock) return [];
    let filtered = inStock;

    if (statusFilter === 'BOOKED') {
      filtered = filtered.filter((car) => car.tokens?.some((t) => t.status === 'ACTIVE'));
    } else if (statusFilter === 'AVAILABLE') {
      filtered = filtered.filter((car) => !car.tokens?.some((t) => t.status === 'ACTIVE'));
    } else if (statusFilter === 'PENDING_ESIGN') {
      filtered = filtered.filter(
        (car) => getAgreementStatusSummary(car, 'PURCHASE').needsCustomerEsign
      );
    } else if (statusFilter === 'MISSING_DOCS') {
      filtered = filtered.filter((car) => {
        const { count, total } = getDocsCompleteness(car);
        return count < total;
      });
    } else if (statusFilter === 'DEALER') {
      filtered = filtered.filter((car) => car.purchasePartyType === 'DEALER');
    }

    if (deferredSearchQuery.trim()) {
      const q = deferredSearchQuery.toLowerCase();
      const qClean = q.replace(/[^a-z0-9]/g, '');
      filtered = filtered.filter((car) => {
        const regClean = String(car.registration || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return (
          car.make?.toLowerCase().includes(q) ||
          car.model?.toLowerCase().includes(q) ||
          car.year?.toString().includes(q) ||
          car.registration?.toLowerCase().includes(q) ||
          (qClean.length >= 2 && regClean.includes(qClean)) ||
          car.sellerName?.toLowerCase().includes(q)
        );
      });
    }
    return filtered;
  }, [inStock, deferredSearchQuery, statusFilter]);

  const filterOptions = [
    { id: 'ALL', label: 'All Stock', count: filterCounts.ALL, tone: 'accent' },
    { id: 'AVAILABLE', label: 'Available', count: filterCounts.AVAILABLE, tone: 'success' },
    { id: 'BOOKED', label: 'Booked', count: filterCounts.BOOKED, tone: 'info' },
    { id: 'PENDING_ESIGN', label: 'Pending e-Sign', count: filterCounts.PENDING_ESIGN, tone: 'warning' },
    { id: 'MISSING_DOCS', label: 'Missing Docs', count: filterCounts.MISSING_DOCS, tone: 'danger' },
    { id: 'DEALER', label: 'Dealer', count: filterCounts.DEALER, tone: 'accent' },
    { id: 'SOLD', label: 'Sold', count: filterCounts.SOLD, tone: 'neutral' },
  ];

  const getStockMetrics = (car) => {
    const partnerPending = (car.partnerships || []).reduce(
      (sum, p) => sum + (Number(p.investmentAmount) - Number(p.paidAmount || 0)),
      0
    );
    const hasFirmPending = Number(car.purchasePendingBalance) > 0;
    const hasPartnerPending = partnerPending > 0;
    const daysInStock = calculateDaysInStock(car.purchaseDate);
    const isBooked = car.tokens?.some((t) => t.status === 'ACTIVE');
    const partnerInvestment = (car.partnerships || []).reduce(
      (sum, p) => sum + Number(p.investmentAmount || 0),
      0
    );
    const firmInvestment = Math.max(0, Number(car.purchasePrice || 0) - partnerInvestment);
    const totalCost = Math.max(1, Number(car.totalCost || 0));
    const purchPct = Math.round((Number(car.purchasePrice || 0) / totalCost) * 100);
    const repairPct = Math.max(0, 100 - purchPct);
    return {
      partnerPending,
      hasFirmPending,
      hasPartnerPending,
      daysInStock,
      isBooked,
      partnerInvestment,
      firmInvestment,
      purchPct,
      repairPct,
    };
  };

  return (
    <div className="w-full flex flex-col gap-5 sm:gap-6">
      {/* ACTIVE STOCK & FILTERS — Flutter edge-to-edge on mobile, framed card on desktop */}
      <Card
        padding={false}
        className="overflow-visible md:overflow-hidden !bg-transparent md:!bg-[var(--erp-surface)] !border-0 md:!border !shadow-none md:!shadow-[var(--erp-shadow-card)] !rounded-none md:!rounded-2xl"
      >
        {/* Card Header */}
        <div className="px-1 md:px-5 py-2.5 md:py-3.5 md:border-b border-[var(--erp-border)] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] text-[var(--erp-accent)] flex items-center justify-center shrink-0">
              {statusFilter === 'SOLD' ? <History size={16} /> : <CarFront size={16} />}
            </div>
            <div className="min-w-0">
              <h2 className="m-0 text-sm sm:text-[15px] font-semibold text-[var(--erp-text-primary)] tracking-[-0.01em] truncate">
                {statusFilter === 'SOLD' ? 'Sold Vehicles (This Month)' : 'Showroom Stock'}
              </h2>
              <p className="m-0 text-[11px] text-[var(--erp-text-muted)]">
                {statusFilter === 'SOLD'
                  ? `${sold?.length || 0} completed sales`
                  : `${filteredStock.length} of ${inStock?.length || 0} active vehicles`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Subtle mobile/tablet pull-to-refresh substitute */}
            <button
              type="button"
              onClick={handleManualRefresh}
              aria-label="Refresh stock list"
              title="Refresh stock"
              className="md:hidden w-9 h-9 rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[var(--erp-text-secondary)] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            >
              <RefreshCw size={15} className={isRefreshing ? 'animate-spin text-[var(--erp-accent)]' : ''} />
            </button>

            {/* Compact Desktop View Toggle */}
            {statusFilter !== 'SOLD' && (
              <div
                className="hidden md:inline-flex items-center rounded-lg bg-[var(--erp-surface-subtle)] border border-[var(--erp-border)] p-0.5"
                role="group"
                aria-label="Stock layout"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('TABLE')}
                  aria-pressed={viewMode === 'TABLE'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${viewMode === 'TABLE'
                      ? 'bg-[var(--erp-surface)] text-[var(--erp-text-primary)] shadow-2xs'
                      : 'text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)]'
                    }`}
                >
                  <List size={13} />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('GRID')}
                  aria-pressed={viewMode === 'GRID'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${viewMode === 'GRID'
                      ? 'bg-[var(--erp-surface)] text-[var(--erp-text-primary)] shadow-2xs'
                      : 'text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)]'
                    }`}
                >
                  <LayoutGrid size={13} />
                  <span>Cards</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Search + Filter Pills + Optional e-Sign Meter */}
        <div className="px-0 md:px-5 py-2 md:py-3 md:border-b border-[var(--erp-border)] bg-transparent md:bg-[var(--erp-surface-subtle)]/40 flex flex-col gap-2.5 md:gap-3">
          {esignMeter && (
            <div className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] px-3 py-2">
              <button
                type="button"
                onClick={() => setShowEsignMeter((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--erp-accent)]">
                    <Coins size={13} />
                    <span>Month e-Sign Meter</span>
                  </span>
                  <span className="num text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--erp-accent-soft)] text-[var(--erp-accent)] border border-[var(--erp-accent-border)]">
                    {esignMeter.customerEsignCount} e-Sign · Est. ₹
                    {Number(esignMeter.estimatedCostInr || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="num text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--erp-success-soft)] text-[var(--erp-success)] border border-[var(--erp-success-border)]">
                    Saved ₹{Number(esignMeter.estimatedSavedInr || 0).toLocaleString('en-IN')} (
                    {esignMeter.dealerBypassedCount} Dealer)
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className={`text-[var(--erp-text-muted)] transition-transform shrink-0 ${showEsignMeter ? 'rotate-180' : ''
                    }`}
                />
              </button>
              {showEsignMeter && (
                <div className="mt-2.5 pt-2.5 border-t border-[var(--erp-border)] grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-[10px] text-[var(--erp-text-muted)] block">
                      Est. @ ₹{esignMeter.unitCostInr}/sign
                    </span>
                    <strong className="num text-[var(--erp-text-primary)]">
                      ₹{Number(esignMeter.estimatedCostInr || 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--erp-text-muted)] block">
                      Dealer Bypass Saved
                    </span>
                    <strong className="num text-[var(--erp-success)]">
                      ₹{Number(esignMeter.estimatedSavedInr || 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--erp-text-muted)] block">
                      Offline Wet-Signed
                    </span>
                    <strong className="num text-[var(--erp-text-primary)]">
                      {esignMeter.offlineSignedCount}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            {/* Search Input */}
            <div className="relative flex-1 min-w-0 lg:max-w-sm">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--erp-text-muted)] pointer-events-none"
              />
              <input
                type="text"
                placeholder="Search make, model, plate, seller..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] text-xs sm:text-[13px] font-medium text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] outline-none focus:border-[var(--erp-accent)] focus:ring-2 focus:ring-[var(--erp-accent-ring)] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--erp-text-muted)] hover:text-[var(--erp-text-primary)] cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Filter Pills with Live Counts */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0 -mx-1 px-1 snap-x">
              {filterOptions.map((opt) => {
                const active = statusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      hapticTap(6);
                      setStatusFilter(opt.id);
                      try { window.sessionStorage.setItem('hm_inv_filter', opt.id); } catch {}
                    }}
                    className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap transition-all cursor-pointer shrink-0 ${active
                        ? 'bg-[var(--erp-accent)] text-white dark:text-[#0b0f17] border-[var(--erp-accent)] shadow-2xs'
                        : 'bg-[var(--erp-surface)] text-[var(--erp-text-secondary)] border-[var(--erp-border)] hover:border-[var(--erp-border-strong)] hover:text-[var(--erp-text-primary)]'
                      }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`num text-[10px] px-1.5 py-[1px] rounded-full leading-tight ${active
                          ? 'bg-white/20 text-white dark:bg-black/15 dark:text-[#0b0f17]'
                          : 'bg-[var(--erp-surface-subtle)] text-[var(--erp-text-muted)]'
                        }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* BODY: SOLD VIEW vs STOCK VIEW */}
        {statusFilter === 'SOLD' ? (
          <div className="pt-2 px-0 md:p-5">
            <SoldHistoryClientList sold={sold} accounts={accounts} embedded={true} />
          </div>
        ) : filteredStock.length === 0 ? (
          <div className="py-6 px-2 md:p-6">
            <EmptyState
              icon={CarFront}
              title="No matching vehicles"
              description="Try clearing your search query or switching to All Stock."
              action={
                (searchQuery.trim() !== '' || statusFilter !== 'ALL') ? (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap(8);
                      setSearchQuery('');
                      setStatusFilter('ALL');
                      try { window.sessionStorage.removeItem('hm_inv_filter'); } catch {}
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--erp-accent)] text-white dark:text-[#0b0f17] text-xs font-semibold hover:bg-[var(--erp-accent-hover)] transition-colors cursor-pointer"
                  >
                    <X size={13} />
                    Reset Filters
                  </button>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile Flutter-Style Edge-to-Edge Cards OR Desktop Grid View */}
            <div
              className={`${viewMode === 'GRID'
                  ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 px-0 py-2.5 md:p-5'
                  : 'flex flex-col gap-2.5 px-0 py-2 md:hidden'
                }`}
            >
              {filteredStock.map((car) => {
                const m = getStockMetrics(car);
                const agr = getAgreementStatusSummary(car, 'PURCHASE');
                const docs = getDocsCompleteness(car);
                const isBusy = openingAgreementCarId === car.id;
                const accentRail =
                  m.daysInStock > 60 && !car.isLegacy
                    ? 'bg-rose-500'
                    : m.isBooked
                      ? 'bg-sky-500'
                      : agr.needsCustomerEsign
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                const docsDotColor =
                  docs.count === 0
                    ? 'bg-rose-500'
                    : docs.count === docs.total
                      ? 'bg-emerald-500'
                      : 'bg-amber-500';

                return (
                  <div
                    key={car.id}
                    onClick={() => openCarDetails(car)}
                    className="relative overflow-hidden bg-[var(--erp-surface)] border border-[var(--erp-border)]/90 active:border-[var(--erp-accent-border)] rounded-[20px] p-3.5 pl-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] dark:shadow-[0_4px_16px_-4px_rgba(0,0,0,0.45)] flex flex-col gap-2.5 cursor-pointer transition-transform duration-150 active:scale-[0.985]"
                  >
                    {/* Left Status Rail (Flutter Material 3 feel) */}
                    <span aria-hidden="true" className={`absolute left-0 top-3.5 bottom-3.5 w-[3.5px] rounded-r-full ${accentRail}`} />

                    {/* Row 1: Car Identity + Right-Aligned Total Cost Hero */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="m-0 text-[15px] font-bold text-[var(--erp-text-primary)] tracking-[-0.015em] leading-snug truncate">
                          {car.make} {car.model}
                        </h3>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <IndianPlateBadge registration={car.registration} compact={true} />
                          {car.year && (
                            <span className="num text-[11px] font-semibold text-[var(--erp-text-muted)]">
                              · {car.year}
                            </span>
                          )}
                          {m.isBooked && (
                            <span className="px-1.5 py-[1px] rounded-full text-[9.5px] font-bold uppercase tracking-wider bg-[var(--erp-info-soft)] text-[var(--erp-info)]">
                              Booked
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="num text-[16px] font-bold text-[var(--erp-text-primary)] tracking-[-0.025em] leading-tight whitespace-nowrap">
                          ₹{Number(car.totalCost || 0).toLocaleString('en-IN')}
                        </div>
                        <div className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[var(--erp-text-muted)] mt-0.5">
                          Total Cost
                        </div>
                      </div>
                    </div>

                    {/* Row 2: Clean Inline Meta Strip (No nested boxes!) */}
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--erp-text-secondary)]">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <span className={`w-1.5 h-1.5 rounded-full ${docsDotColor}`} />
                          <span className="num">{docs.count}/{docs.total}</span>
                          <span className="font-medium text-[var(--erp-text-muted)]">docs</span>
                        </span>
                        <span className="text-[var(--erp-border-strong)]">•</span>
                        <VehicleAgeBadge days={m.daysInStock} isLegacy={car.isLegacy} compact={true} />
                        {!agr.isCustomer && (
                          <>
                            <span className="text-[var(--erp-border-strong)]">•</span>
                            <span className="text-[10.5px] font-bold text-[var(--erp-warning)]">Dealer</span>
                          </>
                        )}
                        {car.partnerships?.length > 0 && (
                          <>
                            <span className="text-[var(--erp-border-strong)]">•</span>
                            <span className="text-[10.5px] font-bold text-[var(--erp-accent)]">Partner</span>
                          </>
                        )}
                      </div>
                      {car.sellerName && (
                        <span className="text-[10.5px] font-medium text-[var(--erp-text-muted)] truncate max-w-[96px] text-right">
                          {car.sellerName}
                        </span>
                      )}
                    </div>

                    {/* Row 3: Hairline Divider + Slim Cost Bar + Inline Breakdown */}
                    <div className="pt-2.5 border-t border-[var(--erp-border)]/70 flex flex-col gap-1.5">
                      <div className="w-full h-1.5 rounded-full bg-[var(--erp-surface-subtle)] overflow-hidden flex">
                        <div
                          className="h-full bg-[var(--erp-accent)]/75 rounded-l-full"
                          style={{ width: `${m.purchPct}%` }}
                        />
                        {m.repairPct > 0 && (
                          <div className="h-full bg-rose-500 rounded-r-full" style={{ width: `${m.repairPct}%` }} />
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="num font-semibold text-[var(--erp-text-secondary)]">
                          Buy ₹{Number(car.purchasePrice || 0).toLocaleString('en-IN')}
                        </span>
                        {Number(car.totalExpenses || 0) > 0 ? (
                          <span className="num font-semibold text-[var(--erp-danger)]">
                            +₹{Number(car.totalExpenses || 0).toLocaleString('en-IN')} rep
                          </span>
                        ) : (
                          <span className="font-medium text-[var(--erp-text-muted)]">No repairs</span>
                        )}
                      </div>
                      {(m.hasFirmPending || m.hasPartnerPending) && (
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--erp-warning)] pt-0.5">
                          <span>Pending Payable</span>
                          <span className="num">
                            {m.hasFirmPending
                              ? `₹${Number(car.purchasePendingBalance).toLocaleString('en-IN')} Firm`
                              : ''}
                            {m.hasFirmPending && m.hasPartnerPending ? ' · ' : ''}
                            {m.hasPartnerPending
                              ? `₹${m.partnerPending.toLocaleString('en-IN')} Ptr`
                              : ''}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Row 4: Native Pill Actions (40px tap height) */}
                    <div className="flex items-center gap-2 pt-0.5">
                      <div className="flex-1 min-w-0">
                        <AgreementActionPill
                          summary={agr}
                          isBusy={isBusy}
                          onClick={(e) => handleOpenVehicleAgreement(e, car)}
                          fullWidth={true}
                          labelOverride={agr.purchaseAgr ? `${agr.statusLabel} · PDF` : agr.statusLabel}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openCarDetails(car);
                        }}
                        className="h-10 px-3.5 rounded-xl bg-[var(--erp-surface-subtle)] hover:bg-[var(--erp-accent-soft)] text-[var(--erp-text-primary)] hover:text-[var(--erp-accent)] text-xs font-bold inline-flex items-center gap-0.5 shrink-0 cursor-pointer transition-colors"
                      >
                        <span>Details</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View (Clean 7 Columns — Zero Badge Soup) */}
            {viewMode === 'TABLE' && (
              <div className="hidden md:block w-full overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/60">
                      <th className="py-3 px-4 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider whitespace-nowrap">
                        Vehicle
                      </th>
                      <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider whitespace-nowrap">
                        Status &amp; Docs
                      </th>
                      <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider whitespace-nowrap">
                        Age
                      </th>
                      <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                        Buy / Repairs
                      </th>
                      <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                        Pending Pay
                      </th>
                      <th className="py-3 px-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                        Total Cost
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right whitespace-nowrap">
                        Agreement
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--erp-border)]">
                    {filteredStock.map((car) => {
                      const m = getStockMetrics(car);
                      const agr = getAgreementStatusSummary(car, 'PURCHASE');
                      const isBusy = openingAgreementCarId === car.id;

                      return (
                        <tr
                          key={car.id}
                          onClick={() => openCarDetails(car)}
                          className="group hover:bg-[var(--erp-accent-soft)]/35 transition-colors cursor-pointer"
                        >
                          {/* Col 1: Crisp 2-line Vehicle Identity */}
                          <td className="py-3.5 px-4 align-middle min-w-[230px]">
                            <div className="flex items-center gap-2">
                              <span className="text-[14px] font-semibold text-[var(--erp-text-primary)] tracking-[-0.01em] group-hover:text-[var(--erp-accent)] transition-colors truncate">
                                {car.make} {car.model}
                              </span>
                              {car.year ? (
                                <span className="num text-[11px] font-medium text-[var(--erp-text-muted)] shrink-0">
                                  {car.year}
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium text-[var(--erp-text-muted)] border border-dashed border-[var(--erp-border-strong)] rounded px-1 py-0.5 shrink-0">
                                  +Yr
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1.5">
                              <IndianPlateBadge registration={car.registration} compact={true} />
                              {car.sellerName && (
                                <span className="text-[11px] text-[var(--erp-text-muted)] truncate max-w-[140px]">
                                  from {car.sellerName}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Col 2: Clean Badges + Docs Progress Bar */}
                          <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                            <div className="flex flex-col gap-1.5 items-start">
                              <div className="flex items-center gap-1.5">
                                <PartyChip isCustomer={agr.isCustomer} />
                                {m.isBooked && (
                                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--erp-info-soft)] text-[var(--erp-info)] border border-[var(--erp-info-border)]">
                                    Booked
                                  </span>
                                )}
                                {car.partnerships?.length > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
                                    Partner
                                  </span>
                                )}
                              </div>
                              <DocsScoreMeter car={car} align="left" />
                            </div>
                          </td>

                          {/* Col 3: Aging Heat Pill */}
                          <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                            <VehicleAgeBadge days={m.daysInStock} isLegacy={car.isLegacy} />
                          </td>

                          {/* Col 4: Purchase Price + Repairs */}
                          <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                            <div className="num text-[13px] font-semibold text-[var(--erp-text-primary)]">
                              ₹{Number(car.purchasePrice || 0).toLocaleString('en-IN')}
                            </div>
                            <div className="num text-[11px] mt-0.5">
                              {Number(car.totalExpenses || 0) > 0 ? (
                                <span className="text-[var(--erp-danger)] font-medium">
                                  +₹{Number(car.totalExpenses || 0).toLocaleString('en-IN')} repair
                                </span>
                              ) : (
                                <span className="text-[var(--erp-text-muted)]">No repair</span>
                              )}
                            </div>
                          </td>

                          {/* Col 5: Pending Pay */}
                          <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                            {m.hasFirmPending || m.hasPartnerPending ? (
                              <div className="flex flex-col items-end gap-0.5">
                                {m.hasFirmPending && (
                                  <span className="num text-[12px] font-semibold text-[var(--erp-warning)]">
                                    ₹{Number(car.purchasePendingBalance).toLocaleString('en-IN')}{' '}
                                    <span className="text-[9px] uppercase opacity-80">Firm</span>
                                  </span>
                                )}
                                {m.hasPartnerPending && (
                                  <span className="num text-[12px] font-semibold text-purple-600 dark:text-purple-400">
                                    ₹{m.partnerPending.toLocaleString('en-IN')}{' '}
                                    <span className="text-[9px] uppercase opacity-80">Ptr</span>
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-[var(--erp-text-muted)]">—</span>
                            )}
                          </td>

                          {/* Col 6: Total Locked Cost */}
                          <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap">
                            <div className="num text-[15px] font-bold text-[var(--erp-text-primary)] tracking-tight">
                              ₹{Number(car.totalCost || 0).toLocaleString('en-IN')}
                            </div>
                            {m.partnerInvestment > 0 && (
                              <div className="num text-[10px] text-[var(--erp-text-muted)] mt-0.5">
                                Firm ₹{m.firmInvestment.toLocaleString('en-IN')} · Ptr ₹
                                {m.partnerInvestment.toLocaleString('en-IN')}
                              </div>
                            )}
                          </td>

                          {/* Col 7: Dedicated Agreement Button + Row Arrow */}
                          <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <AgreementActionPill
                                summary={agr}
                                isBusy={isBusy}
                                onClick={(e) => handleOpenVehicleAgreement(e, car)}
                              />
                              <ChevronRight
                                size={15}
                                className="text-[var(--erp-border-strong)] group-hover:text-[var(--erp-accent)] group-hover:translate-x-0.5 transition-all"
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>

      {/* RECENT SALES SECTION (Only on ALL filter so Sold tab isn't duplicated) */}
      {statusFilter === 'ALL' && (
        <Card padding={false} className="overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--erp-border)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--erp-success-soft)] border border-[var(--erp-success-border)] text-[var(--erp-success)] flex items-center justify-center shrink-0">
                <History size={16} />
              </div>
              <div>
                <h2 className="m-0 text-sm sm:text-[15px] font-semibold text-[var(--erp-text-primary)] tracking-[-0.01em]">
                  Recent Sales
                </h2>
                <p className="m-0 text-[11px] text-[var(--erp-text-muted)]">
                  {sold?.length || 0} vehicles sold in this period
                </p>
              </div>
            </div>
          </div>
          <SoldHistoryClientList sold={sold} accounts={accounts} embedded={true} />
        </Card>
      )}

      <VehicleDetailsModal
        car={selectedCar}
        isOpen={!!selectedCar}
        onClose={() => setSelectedCar(null)}
        accounts={accounts}
        inStock={inStock}
        onReceiveToken={() => {
          setSelectedCar(null);
          setReceivingTokenCar(selectedCar);
        }}
      />

      <ReceiveTokenModal
        vehicle={receivingTokenCar}
        isOpen={!!receivingTokenCar}
        onClose={() => setReceivingTokenCar(null)}
        inStock={inStock}
        accounts={accounts}
      />

      <AgreementPreviewModal
        isOpen={Boolean(previewAgreement)}
        onClose={() => setPreviewAgreement(null)}
        agreement={previewAgreement}
        vehicleLabel={previewVehicleLabel}
        onAgreementUpdated={(updated) => {
          setPreviewAgreement(updated);
          router.refresh();
        }}
      />
    </div>
  );
}
