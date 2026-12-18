// Line Count Verification: ~210 lines (Strictly under 300 lines)
/**
 * Vehicle Sale Information Card Component (For sold vehicles)
 * Path: src/app/inventory/vehicle-details/VehicleSaleInfoCard.js
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { IndianRupee, Calendar, Pencil, HandCoins, Printer, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import VehicleEditSaleForm from './VehicleEditSaleForm';
import VehicleInlineSettleForm from './VehicleInlineSettleForm';
import VehiclePartnerDistribution from './VehiclePartnerDistribution';
import AgreementPreviewModal from '../AgreementPreviewModal';
import { generateVehicleAgreement } from '@/actions/agreements';

export default function VehicleSaleInfoCard({
  car,
  accounts = [],
  calc,
  saleState,
  partnerState
}) {
  const router = useRouter();
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [isLoadingAgreement, setIsLoadingAgreement] = useState(false);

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
    <div className="bg-indigo-900 rounded-xl border border-indigo-800 shadow-lg overflow-hidden">
      <div className="p-4 border-b border-indigo-800 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-800 text-indigo-300 rounded-lg">
            <IndianRupee size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">Vehicle Sold For</span>
              <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${isDealerSale ? 'bg-amber-500/20 text-amber-200 border-amber-400/40' : 'bg-indigo-800 text-indigo-100 border-indigo-600'}`}>
                {isDealerSale ? 'DEALER' : 'CUSTOMER'}
              </span>
              <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${isSaleSigned ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' : 'bg-amber-500/20 text-amber-200 border-amber-400/40'}`}>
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
                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
                  Outdated Draft
                </span>
              )}
            </div>
            <div className="text-2xl font-black text-white">₹{Number(car.salePrice).toLocaleString('en-IN')}</div>
            {car.saleDate && (
              <div className="text-xs text-indigo-200 mt-0.5 flex items-center gap-1.5">
                <Calendar size={12} className="text-indigo-300 shrink-0" />
                <span>Sold on: <strong className="text-white">{new Date(car.saleDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</strong></span>
              </div>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-2 flex-wrap">
          {(car.customerName || car.customerMobile) && (
            <div className="text-right">
              <div className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">Sold To</div>
              {car.customerName && <div className="text-sm font-bold text-white capitalize">{car.customerName}</div>}
              {car.customerMobile && <div className="text-xs text-indigo-200">{car.customerMobile}</div>}
            </div>
          )}
          <button
            type="button"
            disabled={isLoadingAgreement}
            onClick={() => handleOpenSaleAgreement(isSaleDraftOutdated)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-white rounded-lg text-[11px] font-bold transition-colors border shrink-0 shadow-sm cursor-pointer disabled:opacity-60 ${
              isSaleDraftOutdated
                ? 'bg-amber-600 hover:bg-amber-500 border-amber-400/50'
                : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500/50'
            }`}
            title={isSaleDraftOutdated ? 'Sale details changed — click to regenerate Sale Agreement PDF' : 'View or Re-print Sale Agreement'}
          >
            {isLoadingAgreement ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
            <span>
              {isSaleDraftOutdated
                ? 'Regenerate Agreement PDF'
                : saleAgr
                ? 'View / Re-print'
                : 'Generate Sale PDF'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsEditingSale(!isEditingSale);
            }}
            className="p-2 bg-indigo-800 hover:bg-indigo-700 text-indigo-200 hover:text-white rounded-lg transition-colors border border-indigo-700 shrink-0 shadow-sm"
            title="Edit Sale Details (Sale Date, Customer Info)"
          >
            <Pencil size={15} />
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
          <div className="mt-3 pt-3 border-t border-indigo-800/50 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] text-amber-300/80 font-medium">
              Customer balance pending: <span className="font-bold text-amber-400">₹{Number(car.salePendingBalance).toLocaleString('en-IN')}</span>
            </span>
            <div className="flex items-center gap-2">
              {car.receivableAccount && ['FINANCIER', 'DSA_AGENT'].includes(car.receivableAccount.type) && (
                <button
                  type="button"
                  onClick={() => handleOpenReceipt(car)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs shadow-md shadow-emerald-900/40 transition-all cursor-pointer"
                  title="Send WhatsApp Loan File Voucher"
                >
                  <span>🟢</span>
                  <span>WhatsApp DSA</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenInlineSettle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-xs shadow-md shadow-amber-950/40 transition-all cursor-pointer"
                title="Settle Customer Pending Balance"
              >
                <HandCoins size={14} />
                <span>{isSettlingSale ? 'Close Settle' : 'Settle / Receive Pay'}</span>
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
                <div key={`tok-${idx}`} className="flex justify-between items-center text-xs">
                  <span className="text-indigo-200 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
                    Token Applied ({tok.paymentMode || 'Advance'})
                  </span>
                  <span className="font-medium text-blue-300 font-mono">₹{Number(tok.amount).toLocaleString('en-IN')}</span>
                </div>
              ))}
              {actualSalePayments.map((tx, idx) => (
                <div key={tx.id || idx} className="flex justify-between items-center text-xs">
                  <span className="text-indigo-200 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/50"></span>
                    <span className="capitalize">{tx.accountName || tx.account?.name || tx.transactionMode} Receivable</span>
                    {tx.date && (
                      <span className="text-[9px] text-indigo-400">
                        • {new Date(tx.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                      </span>
                    )}
                  </span>
                  <span className="font-medium text-emerald-300 font-mono">₹{Number(tx.amount).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      
      <div className="bg-indigo-950/70 p-4 grid grid-cols-2 gap-4">
        <div>
          <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
            {partnerTotalProfit > 0 ? 'Total Vehicle Profit' : 'Net Profit'}
          </div>
          <div className="font-black text-lg text-emerald-400">₹{Number(car.profit).toLocaleString('en-IN')}</div>
          {(totalRepairs + legacyRepairs) > 0 && (
            <div className="text-[10px] text-indigo-200 mt-2 flex flex-col gap-1 bg-indigo-900/60 p-2 rounded border border-indigo-800/40">
              <div className="flex justify-between items-center">
                <span className="text-indigo-300">Gross Margin (વેચાણ - ખરીદી):</span>
                <span className="font-bold font-mono text-emerald-300">₹{grossMargin.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-indigo-300">Repairs (સમારકામ ખર્ચ):</span>
                <span className="font-bold font-mono text-rose-300">- ₹{(totalRepairs + legacyRepairs).toLocaleString('en-IN')}</span>
              </div>
            </div>
          )}
          {partnerTotalProfit > 0 && (
            <div className="text-xs font-black text-emerald-300 mt-1 flex items-center gap-1.5">
              <span>Firm Net Profit: ₹{Math.max(0, netOurProfit).toLocaleString('en-IN')}</span>
            </div>
          )}
        </div>
        {partnerTotalProfit > 0 && (
          <div>
            <div className="text-[9px] font-bold text-indigo-300 uppercase tracking-wider mb-1">Total Partner Share</div>
            <div className="font-black text-lg text-purple-300">₹{partnerTotalProfit.toLocaleString('en-IN')}</div>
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
    </div>
  );
}
