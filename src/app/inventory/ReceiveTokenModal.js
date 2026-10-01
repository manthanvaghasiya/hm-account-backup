'use client'

import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, User, Phone, IndianRupee, CreditCard, CarFront } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { addToken } from '@/actions/tokens';
import { handleAmountFormat } from '@/lib/amountHelper';
import VehicleSearchSelect from '@/components/VehicleSearchSelect';

function getLocalDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function ReceiveTokenModal({ isOpen, onClose, vehicle, inStock = [], accounts }) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tokenPayMode, setTokenPayMode] = useState('BANK');
  const [error, setError] = useState(null);
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [amount, setAmount] = useState('');
  const [saleAmount, setSaleAmount] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [mounted, setMounted] = useState(false);
  const isSubmittingRef = useRef(false);
  const lastFormDataRef = useRef(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !mounted) return null;

  const activeVehicle = vehicle || inStock.find(v => v.id === selectedVehicleId);
  const activeVehicleId = activeVehicle?.id || '';
  const vehicleCost = activeVehicle ? (activeVehicle.totalCost || activeVehicle.purchasePrice || 0) : 0;
  const existingActiveToken = activeVehicle?.tokens?.find(t => t.status === 'ACTIVE');

  const executeSubmit = async (formData) => {
    setIsSubmitting(true);
    setError(null);
    setDuplicateWarning(null);

    const result = await addToken(formData);

    if (result.success) {
      router.refresh();
      onClose();
    } else if (result.isAlreadyBooked) {
      setDuplicateWarning(result.existingToken);
      setError(result.error);
    } else {
      setError(result.error || 'Failed to record token.');
    }

    isSubmittingRef.current = false;
    setIsSubmitting(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;

    const formData = new FormData(e.currentTarget);
    formData.append('vehicleId', activeVehicleId);
    formData.append('amount', (amount || '0').replace(/,/g, ''));
    if (saleAmount) {
      formData.append('agreedSalePrice', saleAmount.replace(/,/g, ''));
    }
    lastFormDataRef.current = formData;

    await executeSubmit(formData);
  };

  const handleConfirmAction = async (actionType) => {
    if (!lastFormDataRef.current || isSubmittingRef.current) return;
    isSubmittingRef.current = true;

    const formData = new FormData();
    for (const [key, value] of lastFormDataRef.current.entries()) {
      formData.append(key, value);
    }

    if (actionType === 'OVERRIDE') {
      formData.set('overrideExisting', 'true');
    } else if (actionType === 'CONFIRM_DUPLICATE') {
      formData.set('confirmDuplicate', 'true');
    }

    await executeSubmit(formData);
  };

  return createPortal(
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex justify-center items-center p-4">
      <div 
        className="bg-white w-full max-w-lg rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-slate-200 bg-white flex justify-between items-start shrink-0">
          <div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight m-0 mb-1">
              Receive Advance Token
            </h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-sm font-bold text-slate-500">
                {vehicle ? `${vehicle.make} ${vehicle.model} (${(vehicle.registration || 'UNREGISTERED').toUpperCase()}) - Total Cost: ₹${Number(vehicleCost).toLocaleString('en-IN')}` : 'Select a vehicle below'}
              </span>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {existingActiveToken && !duplicateWarning && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 mb-4 text-xs">
              <div className="font-bold text-amber-900 flex items-center gap-1.5 mb-1">
                <span>⚠️ Vehicle is Currently Booked</span>
              </div>
              <p className="text-amber-800 m-0">
                Active token from <strong>{existingActiveToken.customerName}</strong> for <strong>₹{Number(existingActiveToken.amount).toLocaleString('en-IN')}</strong>.
              </p>
            </div>
          )}

          {duplicateWarning && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 mb-6 shadow-sm animate-in fade-in">
              <div className="font-black text-amber-900 text-sm flex items-center gap-1.5 mb-2">
                <span>⚠️ Vehicle Already Has an Active Token!</span>
              </div>
              <p className="text-xs font-semibold text-amber-800 mb-3 leading-relaxed">
                This vehicle is currently booked by <strong>{duplicateWarning.customerName}</strong> for <strong>₹{Number(duplicateWarning.amount).toLocaleString('en-IN')}</strong>.
                How would you like to handle this token?
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleConfirmAction('OVERRIDE')}
                  className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-3 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
                >
                  Override & Replace Previous
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleConfirmAction('CONFIRM_DUPLICATE')}
                  className="flex-1 bg-slate-700 hover:bg-slate-800 text-white font-bold py-2.5 px-3 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
                >
                  Keep Both (Add 2nd Token)
                </button>
                <button
                  type="button"
                  onClick={() => { setDuplicateWarning(null); setError(null); }}
                  className="py-2.5 px-3 bg-white border border-slate-200 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {error && !duplicateWarning && (
            <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm font-bold border border-red-100 mb-6">
              {error}
            </div>
          )}

          <form id="token-form" onSubmit={handleSubmit} className="space-y-6">
            
            {!vehicle && (
              <div className="flex flex-col gap-2">
                <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Select Vehicle</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <CarFront size={16} />
                  </div>
                  <VehicleSearchSelect
                    vehicles={inStock}
                    value={selectedVehicleId}
                    onChange={setSelectedVehicleId}
                    placeholder="Choose a car in stock..."
                    required={true}
                    showCost={true}
                    className="w-full pl-10 pr-3.5 py-3.5 rounded-xl border-transparent bg-slate-100 shadow-inner text-sm font-bold text-slate-800 outline-none focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/15 transition-all"
                  />
                </div>
              </div>
            )}
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2">
                <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Customer Name</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <User size={16} />
                  </div>
                  <input type="text" name="customerName" required placeholder="e.g. Ramji" className="w-full pl-10 p-3.5 rounded-xl border border-transparent bg-slate-100 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/15 transition-all" />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Mobile Number</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Phone size={16} />
                  </div>
                  <input type="tel" name="customerMobile" placeholder="Optional" className="w-full pl-10 p-3.5 rounded-xl border border-transparent bg-slate-100 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/15 transition-all" />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[11px] uppercase font-bold text-blue-700 tracking-wider">Token Amount (₹)</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-blue-500">
                  <IndianRupee size={20} />
                </div>
                <input 
                  type="text" 
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(handleAmountFormat(e.target.value))}
                  placeholder="e.g. 20000" 
                  className="w-full pl-10 p-4 rounded-xl border border-transparent bg-blue-50/50 shadow-inner text-lg font-black text-blue-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/20 transition-all placeholder:text-blue-300" 
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Agreed Sale Amount (₹)</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <IndianRupee size={16} />
                </div>
                <input 
                  type="text" 
                  inputMode="decimal"
                  required
                  value={saleAmount}
                  onChange={(e) => setSaleAmount(handleAmountFormat(e.target.value))}
                  placeholder="e.g. 250000" 
                  className="w-full pl-10 p-3.5 rounded-xl border border-transparent bg-slate-100 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/15 transition-all" 
                />
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Payment Mode</label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setTokenPayMode('CASH')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${tokenPayMode === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>💵 Cash</button>
                  <button type="button" onClick={() => setTokenPayMode('BANK')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${tokenPayMode === 'BANK' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}>🏦 Bank</button>
                </div>
                <input type="hidden" name="paymentMode" value={tokenPayMode} />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Deposit Into</label>
                {tokenPayMode === 'CASH' ? (
                  <>
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-700 flex items-center gap-2">💵 Cash Account (Auto-selected)</div>
                    <input type="hidden" name="paymentAccountId" value={accounts?.find(a => a.type === 'CASH')?.id || ''} />
                  </>
                ) : (
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <CreditCard size={16} />
                    </div>
                    <select name="paymentAccountId" required className="w-full pl-10 p-3.5 rounded-xl border border-transparent bg-slate-100 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/15 transition-all appearance-none">
                      <option value="">Select Bank Account</option>
                      {accounts.filter(a => a.type === 'BANK').map(acc => (
                        <option key={acc.id} value={acc.id}>{acc.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">Date Received</label>
              <input type="date" name="date" required defaultValue={getLocalDateString()} className="w-full p-3.5 rounded-xl border border-transparent bg-slate-100 shadow-inner text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/15 transition-all" />
            </div>
            
          </form>
        </div>

        <div className="p-6 border-t border-slate-200 bg-slate-50 flex justify-end gap-3 shrink-0">
          <button type="button" onClick={onClose} className="px-6 py-3 rounded-xl font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-200/50 transition-colors">
            Cancel
          </button>
          <button 
            type="submit" 
            form="token-form"
            disabled={isSubmitting}
            className="px-6 py-3 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-600/20 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center gap-2"
          >
            {isSubmitting ? 'Saving...' : 'Save Token'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
