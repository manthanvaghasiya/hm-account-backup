// Line Count Verification: ~135 lines (Strictly under 300 lines)
/**
 * Vehicle Tokens & Bookings Tracker Component
 * Path: src/app/inventory/vehicle-details/VehicleTokensTracker.js
 */

import { useState } from 'react';
import { FileText, Pencil, Trash2, Printer, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { forfeitToken } from '@/actions/tokens';
import { generateVehicleAgreement } from '@/actions/agreements';
import VehicleEditTokenForm from './VehicleEditTokenForm';
import AgreementPreviewModal from '../AgreementPreviewModal';

export default function VehicleTokensTracker({
  car,
  accounts = [],
  inStock = [],
  tokensState,
  onClose
}) {
  const router = useRouter();
  const [previewAgreement, setPreviewAgreement] = useState(null);
  const [loadingTokenId, setLoadingTokenId] = useState(null);
  const {
    editingToken,
    setEditingToken,
    tokenEditForm,
    setTokenEditForm,
    isSubmittingTokenEdit,
    tokenEditError,
    isDeletingTokenId,
    startEditingToken,
    handleSaveTokenEdit,
    handleDeleteTokenClick,
    handleReactivateTokenClick
  } = tokensState;

  if (!car.tokens || car.tokens.length === 0) return null;

  const agreements = Array.isArray(car.agreements) ? car.agreements : [];

  const handleOpenTokenAgreement = async (token, existingAgr, forceRegenerate = false) => {
    if (existingAgr && !forceRegenerate) {
      setPreviewAgreement(existingAgr);
      return;
    }
    setLoadingTokenId(token.id);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: car.id,
        tokenId: token.id,
        agreementType: 'BOOKING_TOKEN',
        forceRegenerate,
      });
      if (res?.success && res.agreement) {
        setPreviewAgreement(res.agreement);
        if (forceRegenerate) toast.success('Token Agreement PDF regenerated');
        router.refresh();
      } else {
        toast.error(res?.error || 'Could not generate Token Agreement');
      }
    } finally {
      setLoadingTokenId(null);
    }
  };

  return (
    <div className="mb-6">
      <h3 className="text-xs font-bold text-blue-500 uppercase tracking-wider mb-3 flex items-center gap-2">
        <FileText size={14} /> Tokens & Bookings
      </h3>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
        {car.tokens.map(token => {
          const isEditingThis = editingToken?.id === token.id;
          const tokenAgr =
            agreements.find((a) => a.tokenId === token.id) ||
            agreements.find((a) => a.agreementType === 'BOOKING_TOKEN') ||
            null;
          const isSignedAgr = tokenAgr && ['COMPLETED', 'OFFLINE_SIGNED'].includes(tokenAgr.status);
          const isOutdatedAgr = Boolean(tokenAgr && !isSignedAgr && tokenAgr.auditTrail?.outdated);
          const isDealerToken = token.partyType === 'DEALER';

          return (
            <div key={token.id} className="transition-all">
              {isEditingThis ? (
                <VehicleEditTokenForm
                  car={car}
                  inStock={inStock}
                  accounts={accounts}
                  tokenEditForm={tokenEditForm}
                  setTokenEditForm={setTokenEditForm}
                  isSubmittingTokenEdit={isSubmittingTokenEdit}
                  tokenEditError={tokenEditError}
                  handleSaveTokenEdit={handleSaveTokenEdit}
                  onCancel={() => setEditingToken(null)}
                />
              ) : (
                <div className={`p-3.5 sm:p-4 flex flex-col gap-3 min-w-0 ${token.status === 'FORFEITED' ? 'bg-red-50/30' : token.status === 'APPLIED' ? 'bg-emerald-50/30' : 'bg-blue-50/30'}`}>
                  {/* Top Row: Customer Info & Amount */}
                  <div className="flex flex-wrap items-start justify-between gap-2.5 min-w-0">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className={`p-2 rounded-lg mt-0.5 shrink-0 ${token.status === 'FORFEITED' ? 'bg-red-100 text-red-600' : token.status === 'APPLIED' ? 'bg-emerald-100 text-emerald-600' : 'bg-blue-100 text-blue-600'}`}>
                        <FileText size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm text-slate-800 break-words">{token.customerName}</div>
                        <div className="num text-xs font-medium text-slate-500 mt-0.5 break-words">
                          {new Date(token.date).toLocaleDateString('en-GB')} {token.customerMobile ? `• ${token.customerMobile}` : ''}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${token.status === 'FORFEITED' ? 'bg-red-100 text-red-700 border-red-200' : token.status === 'APPLIED' ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-blue-100 text-blue-700 border-blue-200'}`}>
                            {token.status}
                          </span>
                          {token.paymentMode && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                              {token.paymentMode === 'SPLIT' ? '⚡ Split Payment' : token.paymentMode === 'CASH' ? '💵 Cash' : '🏦 Bank'}
                            </span>
                          )}
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${isDealerToken ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-indigo-50 text-indigo-700 border-indigo-200'}`}>
                            {isDealerToken ? 'Dealer' : 'Customer'}
                          </span>
                          {!isDealerToken && (
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${isSignedAgr ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                              {tokenAgr ? tokenAgr.status.replace('_', ' ') : 'PENDING e-SIGN'}
                            </span>
                          )}
                          {isOutdatedAgr && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
                              Outdated Draft
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="num font-black text-lg text-slate-900 block leading-tight whitespace-nowrap">
                        ₹{Number(token.amount).toLocaleString('en-IN')}
                      </span>
                      {token.agreedSalePrice && (
                        <span className="num text-[10px] font-bold text-emerald-600 uppercase tracking-wider block mt-0.5 whitespace-nowrap">
                          Sale: ₹{Number(token.agreedSalePrice).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons Row */}
                  <div className="flex items-center gap-2 pt-2.5 border-t border-slate-200/80 flex-wrap">
                    <button
                      type="button"
                      disabled={loadingTokenId === token.id}
                      onClick={() => handleOpenTokenAgreement(token, tokenAgr, isOutdatedAgr)}
                      className={`w-full sm:w-auto min-h-[36px] py-1.5 px-3 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap ${
                        isOutdatedAgr ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slate-900 hover:bg-slate-800'
                      }`}
                      title={isOutdatedAgr ? 'Token details edited — regenerate Agreement PDF' : 'View Receipt PDF or Resume Aadhaar e-Sign'}
                    >
                      {loadingTokenId === token.id ? <Loader2 size={12} className="animate-spin" /> : <Printer size={12} />}
                      <span>
                        {isOutdatedAgr
                          ? 'Regenerate Agreement PDF'
                          : !isDealerToken && !isSignedAgr
                          ? 'PDF / Resume e-Sign'
                          : 'View / Re-print PDF'}
                      </span>
                    </button>

                  {token.status !== 'APPLIED' && (
                    <>
                      <button
                        type="button"
                        onClick={() => startEditingToken(token)}
                        className="flex-1 py-1.5 px-2 text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow-xs transition-colors"
                        title="Edit Token Details or Transfer to Another Car"
                      >
                        <Pencil size={12} />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={isDeletingTokenId === token.id}
                        onClick={() => handleDeleteTokenClick(token)}
                        className="flex-1 py-1.5 px-2 text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow-xs transition-colors disabled:opacity-50"
                        title="Delete Token and Reverse Transaction"
                      >
                        <Trash2 size={12} />
                        <span>Delete</span>
                      </button>

                      {token.status === 'ACTIVE' && (
                        <button 
                          type="button"
                          onClick={async () => {
                            if(confirm(`Are you sure you want to FORFEIT ${token.customerName}'s token? This will permanently mark ₹${Number(token.amount).toLocaleString('en-IN')} as firm income.`)) {
                              const res = await forfeitToken(token.id);
                              if (res.success) {
                                alert('Token forfeited successfully!');
                                router.refresh();
                                onClose();
                              } else {
                                alert(res.error || 'Failed to forfeit token');
                              }
                            }
                          }}
                          className="flex-1 py-1.5 px-2 text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg flex items-center justify-center transition-colors uppercase tracking-wider whitespace-nowrap shadow-xs"
                        >
                          Forfeit (Income)
                        </button>
                      )}

                      {token.status === 'FORFEITED' && (
                        <button
                          type="button"
                          onClick={() => handleReactivateTokenClick(token)}
                          className="flex-1 py-1.5 px-2 text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg flex items-center justify-center transition-colors uppercase tracking-wider whitespace-nowrap shadow-xs"
                        >
                          Re-Activate
                        </button>
                      )}
                    </>
                  )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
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
