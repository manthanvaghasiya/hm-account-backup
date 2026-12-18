'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Clock, BadgeCent, ChevronRight, AlertTriangle, CarFront, History, FileCheck2, Fingerprint, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import VehicleDetailsModal from './VehicleDetailsModal';
import ReceiveTokenModal from './ReceiveTokenModal';
import SoldHistoryClientList from './SoldHistoryClientList';
import AgreementPreviewModal from './AgreementPreviewModal';
import { generateVehicleAgreement } from '@/actions/agreements';

function getAgreementStatusSummary(car) {
  const agreements = Array.isArray(car?.agreements) ? car.agreements : [];
  const purchaseAgr = agreements.find((a) => a.agreementType === 'PURCHASE') || agreements[0] || null;
  const isSigned = agreements.some((a) => ['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status));
  const isCustomer = car?.purchasePartyType !== 'DEALER';
  const hasPendingAgr = agreements.some(
    (a) => a.partyType !== 'DEALER' && !['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)
  );
  const needsCustomerEsign = isCustomer && (!purchaseAgr || hasPendingAgr);

  return {
    purchaseAgr,
    isSigned,
    isCustomer,
    needsCustomerEsign,
    isDealer: !isCustomer && !needsCustomerEsign,
  };
}

export default function InventoryClientList({ inStock, sold, accounts = [] }) {
  const router = useRouter();
  const [selectedCar, setSelectedCar] = useState(null);
  const [receivingTokenCar, setReceivingTokenCar] = useState(null);
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [previewVehicleLabel, setPreviewVehicleLabel] = useState('');
  const [openingAgreementCarId, setOpeningAgreementCarId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const handleOpenVehicleAgreement = async (e, car) => {
    e.stopPropagation();
    const { purchaseAgr } = getAgreementStatusSummary(car);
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

  const calculateDaysInStock = (purchaseDate) => {
    if (!purchaseDate) return null;
    const diffTime = Math.abs(new Date() - new Date(purchaseDate));
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const filteredStock = useMemo(() => {
    if (!inStock) return [];
    let filtered = inStock;

    if (statusFilter === 'BOOKED') {
      filtered = filtered.filter(car => car.tokens?.some(t => t.status === 'ACTIVE'));
    } else if (statusFilter === 'AVAILABLE') {
      filtered = filtered.filter(car => !car.tokens?.some(t => t.status === 'ACTIVE'));
    } else if (statusFilter === 'PENDING_ESIGN') {
      filtered = filtered.filter(car => getAgreementStatusSummary(car).needsCustomerEsign);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(car =>
        car.make?.toLowerCase().includes(q) ||
        car.model?.toLowerCase().includes(q) ||
        car.year?.toString().includes(q) ||
        car.registration?.toLowerCase().includes(q)
      );
    }
    return filtered;
  }, [inStock, searchQuery, statusFilter]);


  return (
    <div className="w-full pb-2 flex flex-col gap-6 md:gap-8">
      {/* ACTIVE STOCK SECTION */}
      <div className="md:bg-white dark:md:bg-slate-900 md:border md:border-slate-200 dark:md:border-slate-800 md:rounded-xl md:shadow-sm overflow-hidden flex flex-col">
        {statusFilter !== 'SOLD' && (
          <div className="px-2 md:px-6 py-3 md:py-5 md:border-b border-slate-100 dark:border-slate-800 md:bg-slate-50/50 dark:md:bg-slate-900/60 flex items-center justify-between mb-2 md:mb-0">
            <div className="flex items-center gap-2">
              <CarFront size={18} className="text-indigo-600 dark:text-indigo-400" />
              <h2 className="m-0 text-slate-900 dark:text-slate-100 text-base md:text-lg font-bold">Showroom Stock</h2>
            </div>
            <span className="text-[10px] md:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-white dark:bg-slate-800 md:bg-transparent dark:md:bg-transparent border border-slate-200 dark:border-slate-700 md:border-none px-2 md:px-3 py-0.5 md:py-1 rounded-full shadow-sm md:shadow-none">{filteredStock.length} Cars</span>
          </div>
        )}

        <div className="p-0 md:p-6 flex flex-col gap-3 md:gap-4">
          {/* Search & Filters */}
          <div className="flex flex-col md:flex-row gap-2 md:gap-3 bg-white dark:bg-slate-900 p-2 md:p-3 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-2.5 md:pl-3 flex items-center pointer-events-none">
                <Search size={14} className="text-slate-400 md:w-4 md:h-4" />
              </div>
              <input
                type="text"
                placeholder="Search by Make, Model, or Reg (e.g. Swift, GJ-05)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 md:pl-9 pr-3 py-1.5 md:py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg text-xs md:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium"
              />
            </div>
            <div className="flex gap-0.5 md:gap-1.5 bg-slate-50 dark:bg-slate-800/60 p-0.5 md:p-1 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0 w-full md:w-auto overflow-x-auto">
              <button
                onClick={() => setStatusFilter('ALL')}
                className={`flex-1 md:flex-none px-2 md:px-3 py-1 md:py-1.5 text-[10px] md:text-xs font-bold uppercase tracking-wider rounded-md transition-colors text-center whitespace-nowrap ${statusFilter === 'ALL' ? 'bg-white dark:bg-slate-700 shadow-sm text-slate-800 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
              >
                All
              </button>
              <button
                onClick={() => setStatusFilter('AVAILABLE')}
                className={`flex-1 md:flex-none px-2 md:px-3 py-1 md:py-1.5 text-[10px] md:text-xs font-bold uppercase tracking-wider rounded-md transition-colors text-center whitespace-nowrap ${statusFilter === 'AVAILABLE' ? 'bg-white dark:bg-slate-700 shadow-sm text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
              >
                Available
              </button>
              <button
                onClick={() => setStatusFilter('BOOKED')}
                className={`flex-1 md:flex-none px-2 md:px-3 py-1 md:py-1.5 text-[10px] md:text-xs font-bold uppercase tracking-wider rounded-md transition-colors text-center whitespace-nowrap ${statusFilter === 'BOOKED' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
              >
                Booked
              </button>
              <button
                onClick={() => setStatusFilter('PENDING_ESIGN')}
                className={`flex-1 md:flex-none px-2 md:px-3 py-1 md:py-1.5 text-[10px] md:text-xs font-bold uppercase tracking-wider rounded-md transition-colors text-center whitespace-nowrap ${statusFilter === 'PENDING_ESIGN' ? 'bg-white dark:bg-slate-700 shadow-sm text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
              >
                Pending e-Sign
              </button>
              <button
                onClick={() => setStatusFilter('SOLD')}
                className={`flex-1 md:flex-none px-2 md:px-3 py-1 md:py-1.5 text-[10px] md:text-xs font-bold uppercase tracking-wider rounded-md transition-colors text-center whitespace-nowrap ${statusFilter === 'SOLD' ? 'bg-white dark:bg-slate-700 shadow-sm text-red-700 dark:text-red-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
              >
                Sold
              </button>
            </div>
          </div>

          {statusFilter === 'SOLD' ? (
            <SoldHistoryClientList sold={sold} accounts={accounts} />
          ) : filteredStock.length === 0 ? (
            <div className="text-center py-10 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 border-dashed">
              <p className="text-slate-500 dark:text-slate-400 font-medium">No vehicles found matching your criteria.</p>
            </div>
          ) : (
            <>
              {/* Mobile Card Layout */}
              <div className="flex flex-col gap-2.5 md:hidden">
                {filteredStock.map(car => {
                  const partnerPending = (car.partnerships || []).reduce((sum, p) => sum + (Number(p.investmentAmount) - Number(p.paidAmount || 0)), 0);
                  const hasFirmPending = Number(car.purchasePendingBalance) > 0;
                  const hasPartnerPending = partnerPending > 0;
                  const daysInStock = calculateDaysInStock(car.purchaseDate);
                  const isBooked = car.tokens?.some(t => t.status === 'ACTIVE');

                  // Cost breakdown math
                  const totalCost = car.totalCost || 1;
                  const purchPct = Math.round((car.purchasePrice / totalCost) * 100);
                  const repairPct = 100 - purchPct;

                  const partnerInvestment = (car.partnerships || []).reduce((sum, p) => sum + Number(p.investmentAmount || 0), 0);
                  const firmInvestment = Math.max(0, car.purchasePrice - partnerInvestment);

                  return (
                    <div
                      key={car.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 shadow-sm flex flex-col gap-1.5 interactive-card relative overflow-hidden"
                    >
                      <div className="flex justify-between items-start" onClick={() => setSelectedCar(car)}>
                        <div className="w-full">
                          <div className="flex items-start justify-between">
                            <h3 className="m-0 text-slate-900 dark:text-slate-100 font-bold text-[15px] tracking-tight flex items-center gap-1.5 flex-wrap leading-tight">
                              <span>{car.make} {car.model}</span>
                              {car.year ? (
                                <span className="text-indigo-600 dark:text-indigo-400 font-bold text-[12px] bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/60">
                                  ({car.year})
                                </span>
                              ) : (
                                <span 
                                  onClick={(e) => { e.stopPropagation(); setSelectedCar(car); }}
                                  className="text-[10px] font-semibold text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 bg-slate-100/70 dark:bg-slate-800/60 px-1.5 py-0.5 rounded border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer"
                                  title="Click to add model year"
                                >
                                  + Year
                                </span>
                              )}
                              {car.isLegacy && <span className="bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 px-1 py-0.5 rounded text-[8px] uppercase tracking-wider font-bold border border-amber-200 dark:border-amber-800">OLD</span>}
                              {isBooked && <span className="bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 px-1 py-0.5 rounded text-[8px] uppercase tracking-wider font-bold border border-blue-200 dark:border-blue-800">BOOKED</span>}
                              {(() => {
                                const agr = getAgreementStatusSummary(car);
                                const isBusy = openingAgreementCarId === car.id;
                                if (agr.isSigned) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={(e) => handleOpenVehicleAgreement(e, car)}
                                      className="inline-flex items-center gap-0.5 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded text-[8px] uppercase tracking-wider font-bold border border-emerald-200 dark:border-emerald-800"
                                    >
                                      <FileCheck2 size={9} /> Signed
                                    </button>
                                  );
                                }
                                if (agr.needsCustomerEsign) {
                                  return (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={(e) => handleOpenVehicleAgreement(e, car)}
                                      className="inline-flex items-center gap-0.5 bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded text-[8px] uppercase tracking-wider font-bold border border-amber-300 dark:border-amber-700"
                                    >
                                      {isBusy ? <Loader2 size={9} className="animate-spin" /> : <Fingerprint size={9} />} Pending e-Sign
                                    </button>
                                  );
                                }
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => handleOpenVehicleAgreement(e, car)}
                                    className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded text-[8px] uppercase tracking-wider font-bold border border-slate-200 dark:border-slate-700"
                                  >
                                    Dealer
                                  </button>
                                );
                              })()}
                            </h3>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-sm">
                              {car.registration || 'UNREG'}
                            </span>
                            {(() => {
                              const docs = Array.isArray(car.receivedDocs) ? car.receivedDocs : [];
                              const total = 7;
                              if (docs.length === 0) {
                                return <span className="text-[8px] bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900 px-1 py-0.5 rounded font-bold uppercase tracking-wider shadow-sm">0/7 Docs</span>;
                              }
                              if (docs.length === total) {
                                return <span className="text-[8px] bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 px-1 py-0.5 rounded font-bold uppercase tracking-wider shadow-sm">{total}/{total} Docs</span>;
                              }
                              return <span className="text-[8px] bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900 px-1 py-0.5 rounded font-bold uppercase tracking-wider shadow-sm">{docs.length}/{total} Docs</span>;
                            })()}
                            {car.partnerships && car.partnerships.length > 0 && <span className="text-[8px] uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-800 px-1 py-0.5 rounded font-bold">Partnered</span>}
                            {!car.isLegacy && daysInStock !== null && (
                              <div className={`flex items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider px-1 py-0.5 rounded ${daysInStock > 60 ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400' : daysInStock > 30 ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400' : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                }`}>
                                <Clock size={8} /> {daysInStock}D
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 mt-0.5" onClick={() => setSelectedCar(car)}>
                        <div className="col-span-2 bg-slate-50 dark:bg-slate-800/60 rounded-lg p-1.5 border border-slate-100 dark:border-slate-800">
                          <div className="flex justify-between items-end mb-1">
                            <span className="text-[9px] uppercase font-bold text-slate-500 dark:text-slate-400">Cost Breakdown</span>
                            <span className="font-black text-slate-900 dark:text-slate-100 text-[13px]">₹{car.totalCost.toLocaleString('en-IN')}</span>
                          </div>
                          <div className="w-full h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden flex">
                            <div className="h-full bg-slate-400 dark:bg-slate-500" style={{ width: `${purchPct}%` }}></div>
                            <div className="h-full bg-red-400" style={{ width: `${repairPct}%` }}></div>
                          </div>
                          <div className="flex flex-col gap-0.5 mt-1">
                            <div className="flex justify-between">
                              <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500">Purch: ₹{car.purchasePrice.toLocaleString('en-IN')}</span>
                              {car.totalExpenses > 0 && <span className="text-[8px] font-bold text-red-400">Repairs: +₹{car.totalExpenses.toLocaleString('en-IN')}</span>}
                            </div>
                            {partnerInvestment > 0 && (
                              <div className="flex justify-start gap-3 border-t border-slate-100 dark:border-slate-700/60 pt-0.5 mt-0.5">
                                <span className="text-[8px] font-medium text-slate-400 dark:text-slate-500">Firm: ₹{firmInvestment.toLocaleString('en-IN')}</span>
                                <span className="text-[8px] font-medium text-purple-500 dark:text-purple-400">Partner: ₹{partnerInvestment.toLocaleString('en-IN')}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {(hasFirmPending || hasPartnerPending) && (
                          <div>
                            <span className="text-[9px] uppercase font-bold text-slate-400 dark:text-slate-500 block mb-0.5">Pending</span>
                            {hasFirmPending && (
                              <div className="font-bold text-amber-600 dark:text-amber-400 text-[11px] flex items-center justify-start gap-1 leading-tight">
                                ₹{car.purchasePendingBalance.toLocaleString('en-IN')}
                                <span className="text-[8px] text-amber-600/70 dark:text-amber-400/70 uppercase">Firm</span>
                              </div>
                            )}
                            {hasPartnerPending && (
                              <div className="font-bold text-purple-600 dark:text-purple-400 text-[11px] flex items-center justify-start gap-1 leading-tight mt-0.5">
                                ₹{partnerPending.toLocaleString('en-IN')}
                                <span className="text-[8px] text-purple-600/70 dark:text-purple-400/70 uppercase">Ptr</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                    </div>
                  );
                })}
              </div>

              {/* Desktop Table Layout */}
              <div className="hidden md:block w-full overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">Vehicle Info</th>
                      <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Age</th>
                      <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Purchase Price</th>
                      <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Repairs</th>
                      <th className="py-4 px-6 text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider text-right">Pending Pay</th>
                      <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Document</th>
                      <th className="py-4 px-6 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right rounded-tr-lg">Total Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredStock.map(car => {
                      const hasTokens = car.tokens && car.tokens.some(t => t.status === 'ACTIVE');
                      const partnerPending = (car.partnerships || []).reduce((sum, p) => sum + (Number(p.investmentAmount) - Number(p.paidAmount || 0)), 0);
                      const hasFirmPending = Number(car.purchasePendingBalance) > 0;
                      const hasPartnerPending = partnerPending > 0;
                      const daysInStock = calculateDaysInStock(car.purchaseDate);
                      const isBooked = car.tokens?.some(t => t.status === 'ACTIVE');

                      const totalCost = car.totalCost || 1;
                      const purchPct = Math.round((car.purchasePrice / totalCost) * 100);
                      const repairPct = 100 - purchPct;

                      const partnerInvestment = (car.partnerships || []).reduce((sum, p) => sum + Number(p.investmentAmount || 0), 0);
                      const firmInvestment = Math.max(0, car.purchasePrice - partnerInvestment);

                      return (
                        <tr
                          key={car.id}
                          onClick={() => setSelectedCar(car)}
                          className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
                        >
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <h3 className="m-0 text-slate-900 dark:text-slate-100 font-bold text-base tracking-tight flex items-center gap-1.5">
                                <span>{car.make} {car.model}</span>
                                {car.year ? (
                                  <span className="text-indigo-600 dark:text-indigo-400 font-bold text-xs bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/60">
                                    ({car.year})
                                  </span>
                                ) : (
                                  <span 
                                    onClick={(e) => { e.stopPropagation(); setSelectedCar(car); }}
                                    className="text-[11px] font-semibold text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 bg-slate-100/70 dark:bg-slate-800/60 px-1.5 py-0.5 rounded border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer"
                                    title="Click to add model year"
                                  >
                                    + Year
                                  </span>
                                )}
                              </h3>
                              {car.isLegacy && <span className="bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold border border-amber-200 dark:border-amber-800">OLD</span>}
                              {isBooked && <span className="bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold border border-blue-200 dark:border-blue-800">BOOKED</span>}
                              {car.partnerships && car.partnerships.length > 0 && <span className="text-[9px] uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 px-1.5 py-0.5 rounded font-bold border border-purple-200 dark:border-purple-800">Partnered</span>}
                              {(() => {
                                const agr = getAgreementStatusSummary(car);
                                const isBusy = openingAgreementCarId === car.id;
                                if (agr.isSigned) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={(e) => handleOpenVehicleAgreement(e, car)}
                                      className="inline-flex items-center gap-1 bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold border border-emerald-200 dark:border-emerald-800 transition-colors cursor-pointer"
                                      title="Click to View / Print Signed Agreement"
                                    >
                                      <FileCheck2 size={11} /> Signed
                                    </button>
                                  );
                                }
                                if (agr.needsCustomerEsign) {
                                  return (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={(e) => handleOpenVehicleAgreement(e, car)}
                                      className="inline-flex items-center gap-1 bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold border border-amber-300 dark:border-amber-700 transition-colors cursor-pointer"
                                      title="Click to Open e-Sign / Agreement Modal"
                                    >
                                      {isBusy ? <Loader2 size={11} className="animate-spin" /> : <Fingerprint size={11} />} Pending e-Sign
                                    </button>
                                  );
                                }
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => handleOpenVehicleAgreement(e, car)}
                                    className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                                    title="Dealer Deal (Click for Purchase PDF)"
                                  >
                                    Dealer
                                  </button>
                                );
                              })()}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest shadow-sm">
                                {car.registration || 'UNREGISTERED'}
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-6">
                            {!car.isLegacy && daysInStock !== null ? (
                              <div className={`inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-md ${daysInStock > 60 ? 'bg-red-50 text-red-600 border border-red-100' : daysInStock > 30 ? 'bg-amber-50 text-amber-600 border border-amber-100' : 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                                }`}>
                                <Clock size={12} /> {daysInStock} {daysInStock === 1 ? 'Day' : 'Days'}
                                {daysInStock > 60 && <AlertTriangle size={12} className="ml-1" />}
                              </div>
                            ) : (
                              <span className="text-slate-400 font-bold">-</span>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <div className="font-medium text-slate-600">₹{car.purchasePrice.toLocaleString('en-IN')}</div>
                            {partnerInvestment > 0 && (
                              <div className="mt-1 flex flex-col gap-0.5 text-[10px]">
                                <div className="text-slate-400 flex justify-end gap-1">
                                  <span className="uppercase text-[9px] font-bold">Firm:</span>
                                  <span>₹{firmInvestment.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="text-purple-500 flex justify-end gap-1">
                                  <span className="uppercase text-[9px] font-bold">Ptr:</span>
                                  <span>₹{partnerInvestment.toLocaleString('en-IN')}</span>
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right font-medium text-red-500 whitespace-nowrap">
                            {car.totalExpenses > 0 ? `+ ₹${car.totalExpenses.toLocaleString('en-IN')}` : '-'}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            {hasFirmPending && (
                              <div className="font-bold text-amber-600 flex items-center justify-end gap-1">
                                ₹{car.purchasePendingBalance.toLocaleString('en-IN')}
                                <span className="text-[10px] text-amber-600/70 uppercase">Firm</span>
                              </div>
                            )}
                            {hasPartnerPending && (
                              <div className={`font-bold text-purple-600 flex items-center justify-end gap-1 ${hasFirmPending ? 'mt-0.5' : ''}`}>
                                ₹{partnerPending.toLocaleString('en-IN')}
                                <span className="text-[10px] text-purple-600/70 uppercase">Ptr</span>
                              </div>
                            )}
                            {!hasFirmPending && !hasPartnerPending && <span className="text-slate-400 font-bold">-</span>}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            {(() => {
                              const docs = Array.isArray(car.receivedDocs) ? car.receivedDocs : [];
                              const total = 7;
                              if (docs.length === 0) {
                                return <span className="text-[10px] bg-rose-50 text-rose-600 border border-rose-200 px-2 py-1 rounded font-bold shadow-sm">{docs.length} / {total} Received</span>;
                              }
                              if (docs.length === total) {
                                return <span className="text-[10px] bg-emerald-50 text-emerald-600 border border-emerald-200 px-2 py-1 rounded font-bold shadow-sm">{total} / {total} Received</span>;
                              }
                              return <span className="text-[10px] bg-amber-50 text-amber-600 border border-amber-200 px-2 py-1 rounded font-bold shadow-sm">{docs.length} / {total} Received</span>;
                            })()}
                          </td>
                          <td className="py-4 px-6 text-right font-black text-slate-900 text-base whitespace-nowrap">
                            ₹{car.totalCost.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* SOLD HISTORY SECTION (Rendered at bottom only on ALL filter) */}
      {statusFilter === 'ALL' && (
        <div className="md:bg-white md:dark:bg-slate-900 md:border md:border-slate-200 md:dark:border-slate-800 md:rounded-xl md:shadow-sm overflow-hidden flex flex-col mt-4 md:mt-0">
          <div className="px-2 md:px-6 py-3 md:py-5 md:border-b border-slate-100 md:dark:border-slate-800 md:bg-slate-50/50 md:dark:bg-slate-900/50 flex items-center gap-2 mb-2 md:mb-0">
            <History size={18} className="text-slate-600 dark:text-slate-400" />
            <h2 className="m-0 text-slate-900 dark:text-slate-100 text-base md:text-lg font-bold">Recent Sales</h2>
          </div>

          <div className="p-0">
            <SoldHistoryClientList sold={sold} accounts={accounts} />
          </div>
        </div>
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
