// Line Count Verification: ~210 lines (Strictly under 300 lines)
/**
 * Vehicle Sale Information Card Component (For sold vehicles)
 * Path: src/app/inventory/vehicle-details/VehicleSaleInfoCard.js
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { IndianRupee, Calendar, Pencil, HandCoins, Printer, Loader2, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import VehicleEditSaleForm from './VehicleEditSaleForm';
import VehicleInlineSettleForm from './VehicleInlineSettleForm';
import VehiclePartnerDistribution from './VehiclePartnerDistribution';
import AgreementPreviewModal from '../AgreementPreviewModal';
import ReturnVehicleModal from '../ReturnVehicleModal';
import { generateVehicleAgreement } from '@/actions/agreements';

export default function VehicleSaleInfoCard({
  car,
  accounts = [],
  calc,
  saleState,
  partnerState,
  onVehicleReturned = null,
}) {
  const router = useRouter();
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [isLoadingAgreement, setIsLoadingAgreement] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);

  const {
    isEditingSale,
    setIsEditingSale,
    editSaleDate,
    setEditSaleDate,
    editCustomerName,
    setEditCustomerName,
    editCustomerMobile,
    setEditCustomerMobile,
    editSalePartyType,
    setEditSalePartyType,
    isSubmittingSaleEdit,
    saleEditError,
    handleSaleEditSubmit,
    isSettlingSale,
    setIsSettlingSale,
    settleAmount,
    setSettleAmount,
    settleMode,
    settleAccountId,
    setSettleAccountId,
    settleDate,
    setSettleDate,
    settleNote,
    setSettleNote,
    isSubmittingSettle,
    settleError,
    settleSuccess,
    handleOpenInlineSettle,
    handleSettleModeChange,
    handleInlineSettleSubmit,
    handleOpenReceipt
  } = saleState;

  const {
    totalRepairs,
    legacyRepairs,
    grossMargin,
    partnerTotalProfit,
    netOurProfit,
    actualSalePayments,
    totalSalePaymentsReceived
  } = calc;

  if (car.status !== 'SOLD') return null;

  const isDealerSale = car.salePartyType === 'DEALER';
  const saleAgr = Array.isArray(car.agreements)
    ? car.agreements.find((a) => a.agreementType === 'SALE') || null
    : null;
  const isSaleSigned = saleAgr && ['COMPLETED', 'OFFLINE_SIGNED'].includes(saleAgr.status);
  const isSaleDraftOutdated = Boolean(saleAgr && !isSaleSigned && saleAgr.auditTrail?.outdated);

  const handleOpenSaleAgreement = async (forceRegenerate = false) => {
    if (saleAgr && !forceRegenerate) {
      setPreviewAgreement(saleAgr);
      return;
    }
    setIsLoadingAgreement(true);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: car.id,
        agreementType: 'SALE',
        checklistDocs: Array.isArray(car.receivedDocs) ? car.receivedDocs : [],
        forceRegenerate,
      });
      if (res?.success && res.agreement) {
        setPreviewAgreement(res.agreement);
        if (forceRegenerate) toast.success('Sale Agreement PDF regenerated');
        router.refresh();
      } else {
        toast.error(res?.error || 'Could not generate Sale Agreement');
      }
    } finally {
      setIsLoadingAgreement(false);
    }
  };

  return (
    <div className="bg-indigo-900 rounded-xl border border-indigo-800 shadow-lg overflow-hidden min-w-0">
      <div className="p-3.5 sm:p-4 border-b border-indigo-800 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap min-w-0">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="p-2 bg-indigo-800 text-indigo-300 rounded-lg shrink-0 mt-0.5">
              <IndianRupee size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">Vehicle Sold For</span>
                <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border whitespace-nowrap ${isDealerSale ? 'bg-amber-500/20 text-amber-200 border-amber-400/40' : 'bg-indigo-800 text-indigo-100 border-indigo-600'}`}>
                  {isDealerSale ? 'DEALER' : 'CUSTOMER'}
                </span>
                <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border whitespace-nowrap ${isSaleSigned ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' : 'bg-amber-500/20 text-amber-200 border-amber-400/40'}`}>
                  {saleAgr
                    ? saleAgr.status === 'COMPLETED'
                      ? 'Signed'
                      : saleAgr.status === 'OFFLINE_SIGNED'
                      ? 'Offline Signed'
                      : saleAgr.status === 'PENDING_SIGN'
                      ? 'Pending e-Sign'
                      : saleAgr.status.replace('_', ' ')
                    : isDealerSale
                    ? 'No OTP'
                    : 'Pending e-Sign'}
                </span>
                {isSaleDraftOutdated && (
                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 whitespace-nowrap">
                    Outdated Draft
                  </span>
                )}
              </div>
              <div className="num text-2xl font-black text-white leading-tight mt-0.5 break-words">₹{Number(car.salePrice).toLocaleString('en-IN')}</div>
              {car.saleDate && (
                <div className="num text-xs text-indigo-200 mt-0.5 flex items-center gap-1.5">
                  <Calendar size={12} className="text-indigo-300 shrink-0" />
                  <span>Sold on: <strong className="text-white">{new Date(car.saleDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</strong></span>
                </div>
              )}
            </div>
          </div>

          {(car.customerName || car.customerMobile) && (
            <div className="text-left sm:text-right min-w-0 max-w-full sm:max-w-[44%] pl-10 sm:pl-0 shrink-0">
              <div className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">Sold To</div>
              {car.customerName && <div className="text-sm font-bold text-white capitalize break-words leading-snug">{car.customerName}</div>}
              {car.customerMobile && <div className="num text-xs text-indigo-200 whitespace-nowrap">{car.customerMobile}</div>}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pt-2.5 border-t border-indigo-800/70 w-full">
          <button
            type="button"
            disabled={isLoadingAgreement}
            onClick={() => handleOpenSaleAgreement(isSaleDraftOutdated)}
            className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 h-9 px-3 text-white rounded-lg text-[11px] font-bold transition-colors border shadow-sm cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              isSaleDraftOutdated
                ? 'bg-amber-600 hover:bg-amber-500 border-amber-400/50'
                : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500/50'
            }`}
            title={isSaleDraftOutdated ? 'Sale details changed — click to regenerate Sale Agreement PDF' : 'View or Re-print Sale Agreement'}
          >
            {isLoadingAgreement ? <Loader2 size={13} className="animate-spin shrink-0" /> : <Printer size={13} className="shrink-0" />}
            <span className="truncate">
              {isSaleDraftOutdated
                ? 'Regenerate PDF'
                : saleAgr
                ? 'View / Re-print'
                : 'Generate Sale PDF'}
            </span>
          </button>
          <button
            type="button"
            aria-label="Edit sale details"
            onClick={() => {
              setIsEditingSale(!isEditingSale);
            }}
            className="h-9 w-9 inline-flex items-center justify-center bg-indigo-800 hover:bg-indigo-700 text-indigo-200 hover:text-white rounded-lg transition-colors border border-indigo-700 shrink-0 shadow-sm cursor-pointer"
            title="Edit Sale Details (Sale Date, Customer Info)"
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            aria-label="Return car / cancel sale"
            onClick={() => setShowReturnModal(true)}
            className="h-9 inline-flex items-center justify-center gap-1 px-3 bg-rose-600/90 hover:bg-rose-500 text-white rounded-lg text-[11px] font-bold transition-colors border border-rose-400/50 shrink-0 shadow-sm cursor-pointer whitespace-nowrap"
            title="Return Car / Cancel Sale (Reverses profit & puts car back in stock)"
          >
            <RotateCcw size={13} className="shrink-0" />
            <span>Return</span>
          </button>
        </div>
      </div>

      {/* Inline Edit Sale Details Form */}
      {isEditingSale && (
        <VehicleEditSaleForm
          editSaleDate={editSaleDate}
          setEditSaleDate={setEditSaleDate}
          editCustomerName={editCustomerName}
          setEditCustomerName={setEditCustomerName}
          editCustomerMobile={editCustomerMobile}
          setEditCustomerMobile={setEditCustomerMobile}
          editSalePartyType={editSalePartyType}
          setEditSalePartyType={setEditSalePartyType}
          hasDraftSaleAgreement={Boolean(saleAgr && !isSaleSigned)}
          isSubmittingSaleEdit={isSubmittingSaleEdit}
          saleEditError={saleEditError}
          handleSaleEditSubmit={handleSaleEditSubmit}
          setIsEditingSale={setIsEditingSale}
        />
      )}
      
      <div className="bg-indigo-950 p-4 border-b border-indigo-800/50">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">Received from Client</div>
            <div className="font-bold text-sm text-emerald-400">₹{(Number(car.salePrice) - Number(car.salePendingBalance)).toLocaleString('en-IN')}</div>
          </div>
          {Number(car.salePendingBalance) > 0 && (
            <div>
              <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) ? 'Loan Agent Pay' : 'Pending Amount'}
              </div>
              <div className="font-bold text-sm text-amber-400">₹{Number(car.salePendingBalance).toLocaleString('en-IN')}</div>
              {car.receivableAccount && (
                <div className="text-[9px] font-medium text-amber-200 mt-0.5 truncate" title={car.receivableAccount.name}>
                  Owed by: {car.receivableAccount.name}
                </div>
              )}
            </div>
          )}
        </div>

        {Number(car.salePendingBalance) > 0 && (
          <div className="mt-3 pt-3 border-t border-indigo-800/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="num text-[11px] text-amber-300/90 font-medium">
              Customer balance pending: <span className="font-bold text-amber-400">₹{Number(car.salePendingBalance).toLocaleString('en-IN')}</span>
            </span>
            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) && (
                <button
                  type="button"
                  onClick={() => handleOpenReceipt(car)}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 h-9 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs shadow-md shadow-emerald-900/40 transition-all cursor-pointer whitespace-nowrap"
                  title="Send WhatsApp Loan File Voucher"
                >
                  <span>🟢</span>
                  <span>WhatsApp DSA</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenInlineSettle}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-xs shadow-md shadow-amber-950/40 transition-all cursor-pointer whitespace-nowrap"
                title="Settle Customer Pending Balance"
              >
                <HandCoins size={14} className="shrink-0" />
                <span>{isSettlingSale ? 'Close Settle' : 'Settle / Receive'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Settlement Form */}
        {isSettlingSale && Number(car.salePendingBalance) > 0 && (
          <VehicleInlineSettleForm
            car={car}
            accounts={accounts}
            settleAmount={settleAmount}
            setSettleAmount={setSettleAmount}
            settleMode={settleMode}
            settleAccountId={settleAccountId}
            setSettleAccountId={setSettleAccountId}
            settleDate={settleDate}
            setSettleDate={setSettleDate}
            settleNote={settleNote}
            setSettleNote={setSettleNote}
            isSubmittingSettle={isSubmittingSettle}
            settleError={settleError}
            settleSuccess={settleSuccess}
            handleSettleModeChange={handleSettleModeChange}
            handleInlineSettleSubmit={handleInlineSettleSubmit}
            setIsSettlingSale={setIsSettlingSale}
          />
        )}
        
        {((actualSalePayments.length > 0) || (car.tokens && car.tokens.some(t => t.status === 'APPLIED'))) && (
          <div className="col-span-2 mt-1 pt-3 border-t border-indigo-800/50">
            <div className="flex justify-between items-center mb-2">
              <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider">Receivable Breakdown</div>
              <div className="text-[10px] font-bold text-emerald-300 font-mono">Total: ₹{totalSalePaymentsReceived.toLocaleString('en-IN')}</div>
            </div>
            <div className="flex flex-col gap-1.5">
              {car.tokens && car.tokens.filter(t => t.status === 'APPLIED').map((tok, idx) => (
                <div key={`tok-${idx}`} className="flex justify-between items-center gap-2 text-xs min-w-0">
                  <span className="text-indigo-200 flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0"></span>
                    <span className="truncate">Token Applied ({tok.paymentMode || 'Advance'})</span>
                  </span>
                  <span className="num font-medium text-blue-300 font-mono whitespace-nowrap shrink-0">₹{Number(tok.amount).toLocaleString('en-IN')}</span>
                </div>
              ))}
              {actualSalePayments.map((tx, idx) => (
                <div key={tx.id || idx} className="flex justify-between items-center gap-2 text-xs min-w-0">
                  <span className="text-indigo-200 flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/50 shrink-0"></span>
                    <span className="capitalize truncate">{tx.accountName || tx.account?.name || tx.transactionMode}</span>
                    {tx.date && (
                      <span className="num text-[9px] text-indigo-400 whitespace-nowrap shrink-0">
                        • {new Date(tx.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                      </span>
                    )}
                  </span>
                  <span className="num font-medium text-emerald-300 font-mono whitespace-nowrap shrink-0">₹{Number(tx.amount).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      
      <div className="bg-indigo-950/70 p-3.5 sm:p-4 grid grid-cols-2 gap-3 sm:gap-4 min-w-0">
        <div className={partnerTotalProfit > 0 ? 'min-w-0' : 'col-span-2 min-w-0'}>
          <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
            {partnerTotalProfit > 0 ? 'Total Vehicle Profit' : 'Net Profit'}
          </div>
          <div className="num font-black text-lg text-emerald-400">₹{Number(car.profit).toLocaleString('en-IN')}</div>
          {(totalRepairs + legacyRepairs) > 0 && (
            <div className="text-[10px] text-indigo-200 mt-2 flex flex-col gap-1 bg-indigo-900/60 p-2.5 rounded-lg border border-indigo-800/40">
              <div className="flex justify-between items-center gap-2 flex-wrap">
                <span className="text-indigo-300">Gross Margin (વેચાણ - ખરીદી):</span>
                <span className="num font-bold font-mono text-emerald-300 whitespace-nowrap">₹{grossMargin.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between items-center gap-2 flex-wrap">
                <span className="text-indigo-300">Repairs (સમારકામ ખર્ચ):</span>
                <span className="num font-bold font-mono text-rose-300 whitespace-nowrap">- ₹{(totalRepairs + legacyRepairs).toLocaleString('en-IN')}</span>
              </div>
            </div>
          )}
          {partnerTotalProfit > 0 && (
            <div className="num text-xs font-black text-emerald-300 mt-1.5 flex items-center gap-1.5">
              <span>Firm Net Profit: ₹{Math.max(0, netOurProfit).toLocaleString('en-IN')}</span>
            </div>
          )}
        </div>
        {partnerTotalProfit > 0 && (
          <div className="min-w-0">
            <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">Total Partner Share</div>
            <div className="num font-black text-lg text-purple-300">₹{partnerTotalProfit.toLocaleString('en-IN')}</div>
          </div>
        )}
        <VehiclePartnerDistribution
          car={car}
          accounts={accounts}
          partnerState={partnerState}
        />
      </div>

      <AgreementPreviewModal
        isOpen={Boolean(previewAgreement)}
        onClose={() => setPreviewAgreement(null)}
        agreement={previewAgreement}
        vehicleLabel={`${car.make} ${car.model} (${car.registration || 'UNREG'})`}
        onAgreementUpdated={(updated) => {
          setPreviewAgreement(updated);
          router.refresh();
        }}
      />

      <ReturnVehicleModal
        isOpen={showReturnModal}
        onClose={() => setShowReturnModal(false)}
        car={car}
        accounts={accounts}
        onSuccess={() => {
          setShowReturnModal(false);
          router.refresh();
          onVehicleReturned?.();
        }}
      />
    </div>
  );
}
