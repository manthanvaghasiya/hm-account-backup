// Line Count Verification: ~135 lines (Strictly under 300 lines)
/**
 * Vehicle Tokens & Bookings Tracker Component
 * Path: src/app/inventory/vehicle-details/VehicleTokensTracker.js
 */

import { FileText, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { forfeitToken } from '@/actions/tokens';
import VehicleEditTokenForm from './VehicleEditTokenForm';

export default function VehicleTokensTracker({
  car,
  accounts = [],
  inStock = [],
  tokensState,
  onClose
}) {
  const router = useRouter();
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

  return (
    <div className="mb-6">
      <h3 className="text-xs font-bold text-blue-500 uppercase tracking-wider mb-3 flex items-center gap-2">
        <FileText size={14} /> Tokens & Bookings
      </h3>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
        {car.tokens.map(token => {
          const isEditingThis = editingToken?.id === token.id;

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
                <div className={`p-4 flex flex-col gap-3 ${token.status === 'FORFEITED' ? 'bg-red-50/30' : token.status === 'APPLIED' ? 'bg-emerald-50/30' : 'bg-blue-50/30'}`}>
                  {/* Top Row: Customer Info & Amount */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className={`p-2 rounded-lg mt-0.5 shrink-0 ${token.status === 'FORFEITED' ? 'bg-red-100 text-red-600' : token.status === 'APPLIED' ? 'bg-emerald-100 text-emerald-600' : 'bg-blue-100 text-blue-600'}`}>
                        <FileText size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm text-slate-800 break-words">{token.customerName}</div>
                        <div className="text-xs font-medium text-slate-500 mt-0.5">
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
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="font-black text-lg text-slate-900 block leading-tight">
                        ₹{Number(token.amount).toLocaleString('en-IN')}
                      </span>
                      {token.agreedSalePrice && (
                        <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block mt-0.5">
                          Sale: ₹{Number(token.agreedSalePrice).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons Row */}
                  {token.status !== 'APPLIED' && (
                    <div className="flex items-center gap-2 pt-2.5 border-t border-slate-200/80">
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
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
