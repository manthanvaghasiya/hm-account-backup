'use client';

function getLocalDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowDownRight, AlertCircle, User, Phone, IndianRupee, CarFront, CheckCircle2, Building2 } from 'lucide-react';
import { receiveAgentCarPayment } from '@/actions/upad';
import VehicleSearchSelect from '@/components/VehicleSearchSelect';
import TransactionReceiptModal from '@/components/TransactionReceiptModal';

const formatIndianNumber = (num) => {
  if (!num) return '';
  const numericString = num.toString().replace(/,/g, '').replace(/[^\d.-]/g, '');
  if (!numericString) return '';
  return Number(numericString).toLocaleString('en-IN');
};

export default function AgentPaymentModal({ agentAccounts = [], ledgerAccounts = [], vehicles = [] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  
  // Payment Source Mode: 'CUSTOMER' (Direct Car Customer) or 'ACCOUNT' (Loan Agent/Financier/Party Account)
  const [paymentSource, setPaymentSource] = useState('CUSTOMER');
  
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [depositMode, setDepositMode] = useState('CASH');
  const [bankAccountId, setBankAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const [receiptData, setReceiptData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isSubmittingRef = useRef(false);

  const handleAmountChange = (e) => setAmount(formatIndianNumber(e.target.value));

  const selectedVehicle = vehicles.find(v => v.id === selectedVehicleId);

  // When a vehicle is selected, auto-populate related fields
  const handleVehicleSelect = (vId) => {
    setSelectedVehicleId(vId);
    if (!vId) return;

    const v = vehicles.find(veh => veh.id === vId);
    if (v) {
      if (v.customerName && !customerName) {
        setCustomerName(v.customerName);
      }
      if (v.customerMobile && !customerMobile) {
        setCustomerMobile(v.customerMobile);
      }
      
      // If the vehicle was sold via a loan agent or specific receivable account
      if (v.receivableAccountId) {
        const matchedAcc = agentAccounts.find(a => a.id === v.receivableAccountId);
        if (matchedAcc && ['FINANCIER', 'DSA_AGENT'].includes(matchedAcc.type)) {
          setPaymentSource('ACCOUNT');
          setSelectedAgentId(matchedAcc.id);
        }
      }

      // If amount is empty and car has a pending balance, auto-fill it
      if (v.salePendingBalance > 0 && !amount) {
        setAmount(formatIndianNumber(v.salePendingBalance.toString()));
      }
    }
  };

  const handleResetForm = () => {
    setAmount('');
    setSelectedAgentId('');
    setSelectedVehicleId('');
    setCustomerName('');
    setCustomerMobile('');
    setDescription('');
    setError(null);
    setPaymentSource('CUSTOMER');
    setDepositMode('CASH');
    setBankAccountId('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const parsedAmount = parseFloat((amount || '').replace(/,/g, ''));
    if (!parsedAmount || parsedAmount <= 0) {
      setError('Please enter a valid amount.');
      return;
    }

    if (paymentSource === 'CUSTOMER' && !customerName.trim() && !selectedVehicleId) {
      setError('Please enter Customer Name or select a Vehicle.');
      return;
    }

    if (paymentSource === 'ACCOUNT' && (!selectedAgentId || selectedAgentId === 'DIRECT_CUSTOMER')) {
      setError('Please select a Loan Agent or Person Account.');
      return;
    }

    const cashAcc = ledgerAccounts.find(a => a.type === 'CASH');
    const finalLedgerAccountId = depositMode === 'CASH' ? (cashAcc?.id || '') : bankAccountId;
    if (!finalLedgerAccountId) {
      setError('Please select a destination Cash or Bank account.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    formData.set('vehicleId', selectedVehicleId || '');
    formData.set('isDirectCustomer', paymentSource === 'CUSTOMER' ? 'true' : 'false');
    formData.set('agentAccountId', paymentSource === 'CUSTOMER' ? 'DIRECT_CUSTOMER' : selectedAgentId);
    formData.set('customerName', customerName.trim());
    formData.set('customerMobile', customerMobile.trim());
    formData.set('ledgerAccountId', finalLedgerAccountId);
    formData.set('amount', parsedAmount.toString());

    try {
      const result = await receiveAgentCarPayment(formData);
      
      if (result && !result.success) {
        setError(result.error);
      } else {
        const destAcc = ledgerAccounts.find(a => a.id === finalLedgerAccountId);
        const agentAcc = agentAccounts.find(a => a.id === selectedAgentId);
        const isCustomer = paymentSource === 'CUSTOMER';
        const partyName = isCustomer 
          ? (customerName.trim() || selectedVehicle?.customerName || 'Direct Customer')
          : (agentAcc?.name || 'Party');
        const phone = customerMobile.trim() || (agentAcc?.phone || '');
        const vehText = selectedVehicle 
          ? `${selectedVehicle.make} ${selectedVehicle.model} (${selectedVehicle.registration || 'Unregistered'})` 
          : '';

        setReceiptData({
          accountId: isCustomer ? null : selectedAgentId,
          partyName,
          partyType: isCustomer ? 'Customer' : (agentAcc?.type ? formatAccountType(agentAcc.type) : 'Loan Agent'),
          phone,
          amount: parsedAmount,
          date: e.currentTarget.date?.value || new Date(),
          type: 'CREDIT', // Money received ("Udhar Laiye")
          transactionMode: depositMode,
          paymentAccountName: destAcc?.name || '',
          description: description.trim() || (isCustomer ? 'Vehicle Payment Received' : 'Agent Car Payment Settled'),
          vehicleInfo: vehText
        });
        setShowReceiptModal(true);

        setIsOpen(false);
        handleResetForm();
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const formatAccountType = (type) => {
    if (type === 'UGHRANI') return 'Customer / Market';
    if (type === 'UCHAK') return 'Uchak';
    if (type === 'STAFF') return 'Staff';
    if (type === 'PARTNER') return 'Partner';
    if (type === 'FINANCIER' || type === 'DSA_AGENT') return 'Loan Agent';
    return type;
  };

  return (
    <>
      <button 
        onClick={() => { setIsOpen(true); handleResetForm(); }}
        className="flex-shrink-0 flex items-center justify-center gap-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:from-purple-700 hover:to-indigo-700 py-2 md:py-2.5 px-3 md:px-4 rounded-lg font-bold shadow-sm transition-colors text-[13px] md:text-sm border border-purple-500/50 whitespace-nowrap"
      >
        <ArrowDownRight size={16} />
        Receive Payment
      </button>

      {mounted && isOpen && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col justify-end md:justify-center md:items-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="absolute inset-0" onClick={() => setIsOpen(false)}></div>
          <div className="bg-white dark:bg-[#101726] border-t md:border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full md:slide-in-from-bottom-4 duration-300 max-h-[92vh]">
            
            {/* Mobile Drag Handle */}
            <div className="md:hidden flex justify-center pt-3 pb-1 bg-slate-50 dark:bg-slate-900">
              <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
            </div>
            
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between sticky top-0 z-10">
              <div>
                <div className="flex items-center gap-2">
                  <ArrowDownRight size={18} className="text-purple-600 dark:text-purple-400" />
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white m-0">Receive Payment</h2>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0 mt-0.5">
                  Record car balance recovery or loan payments into Cash / Bank
                </p>
              </div>
              <button 
                type="button"
                onClick={() => { setIsOpen(false); handleResetForm(); }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent border-none cursor-pointer p-1.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            
            {/* Form */}
            <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 overflow-y-auto overflow-x-hidden min-w-0 w-full max-w-full max-h-[82vh]">
              {error && (
                <div className="bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 p-3 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Source Mode Toggle: Direct Customer vs Loan Agent/Party */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Payment Received From
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setPaymentSource('CUSTOMER')}
                    className={`py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      paymentSource === 'CUSTOMER'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <User size={14} />
                    <span>Direct Car Customer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentSource('ACCOUNT')}
                    className={`py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      paymentSource === 'ACCOUNT'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Building2 size={14} />
                    <span>Loan Agent / Party</span>
                  </button>
                </div>
              </div>

              {/* Vehicle Selection (Optional) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Select Sold Vehicle <span className="text-slate-400 dark:text-slate-500 font-normal lowercase">(optional reference)</span>
                  </label>
                  {selectedVehicleId && (
                    <button
                      type="button"
                      onClick={() => handleVehicleSelect('')}
                      className="text-[10px] text-slate-400 hover:text-red-600 font-bold underline"
                    >
                      Clear Car
                    </button>
                  )}
                </div>
                <VehicleSearchSelect 
                  vehicles={vehicles}
                  value={selectedVehicleId}
                  onChange={handleVehicleSelect}
                  placeholder="Search sold car (make, model, or number)..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold outline-none focus:ring-3 focus:ring-purple-500/15 focus:border-purple-500 transition-all"
                />

                {/* Selected Vehicle Info Card */}
                {selectedVehicle && (
                  <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 dark:from-purple-950/40 dark:via-indigo-950/40 dark:to-blue-950/40 border border-purple-200/90 dark:border-purple-800/60 rounded-xl p-3 flex flex-col gap-1.5 shadow-2xs animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <CarFront size={14} className="text-purple-600 dark:text-purple-400 shrink-0" />
                        <span className="text-xs font-black text-slate-900 dark:text-slate-100">
                          {selectedVehicle.make} {selectedVehicle.model}
                        </span>
                        <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 px-1.5 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                          {selectedVehicle.registration || 'UNREG'}
                        </span>
                      </div>
                      {selectedVehicle.salePendingBalance > 0 ? (
                        <span className="text-[10px] font-black text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-800/60">
                          Pending: ₹{selectedVehicle.salePendingBalance.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full">
                          Sold Car
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between mt-0.5">
                      <span>Buyer: <strong>{selectedVehicle.customerName || 'Direct Customer'}</strong></span>
                      {selectedVehicle.salePendingBalance > 0 && (
                        <button
                          type="button"
                          onClick={() => setAmount(formatIndianNumber(selectedVehicle.salePendingBalance.toString()))}
                          className="text-[10px] font-bold text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 underline"
                        >
                          Auto-fill Full Pending
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Conditional Inputs based on Source Mode */}
              {paymentSource === 'CUSTOMER' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-purple-50/40 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-100 dark:border-purple-900/50">
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-purple-900 dark:text-purple-300">
                      Customer Name *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-purple-400">
                        <User size={14} />
                      </div>
                      <input
                        type="text"
                        name="customerName"
                        required={paymentSource === 'CUSTOMER' && !selectedVehicleId}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Ramji"
                        className="w-full pl-9 p-2.5 rounded-lg border border-purple-200 dark:border-purple-800/60 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 capitalize"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Mobile Number
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <Phone size={14} />
                      </div>
                      <input
                        type="tel"
                        name="customerMobile"
                        value={customerMobile}
                        onChange={(e) => setCustomerMobile(e.target.value)}
                        placeholder="Optional"
                        className="w-full pl-9 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Select Person / Party Account *
                    </label>
                    <select 
                      name="agentAccountId" 
                      required={paymentSource === 'ACCOUNT'}
                      value={selectedAgentId}
                      onChange={(e) => {
                        const aId = e.target.value;
                        setSelectedAgentId(aId);
                        const matched = agentAccounts.find(a => a.id === aId);
                        if (matched && matched.phone) {
                          setCustomerMobile(matched.phone);
                        }
                      }}
                      className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-bold outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer"
                    >
                      <option value="">Select Account...</option>
                      {agentAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>{acc.name} ({formatAccountType(acc.type)})</option>
                      ))}
                    </select>
                  </div>

                  {selectedAgentId && (
                    <div className="flex flex-col gap-1 mt-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center justify-between">
                        <span>Mobile Number (for SMS / WhatsApp)</span>
                        <span className="text-[9px] text-purple-600 dark:text-purple-400 font-bold">Auto-fills Receipt</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Phone size={14} />
                        </div>
                        <input
                          type="tel"
                          name="customerMobile"
                          value={customerMobile}
                          onChange={(e) => setCustomerMobile(e.target.value)}
                          placeholder="Enter mobile for SMS receipt"
                          className="w-full pl-9 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Deposit Destination: Cash vs Bank */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Deposit Into</label>
                <div className="flex gap-2">
                  <button 
                    type="button" 
                    onClick={() => setDepositMode('CASH')} 
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                      depositMode === 'CASH' 
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    💵 Cash Drawer
                  </button>
                  <button 
                    type="button" 
                    onClick={() => setDepositMode('BANK')} 
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                      depositMode === 'BANK' 
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    🏦 Bank Account
                  </button>
                </div>

                {depositMode === 'CASH' ? (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 mt-1">
                    <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />
                    <span>Cash Drawer (Auto-selected)</span>
                  </div>
                ) : (
                  <select 
                    value={bankAccountId}
                    onChange={(e) => setBankAccountId(e.target.value)}
                    required={depositMode === 'BANK'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-bold outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 mt-1"
                  >
                    <option value="">Select Bank Account...</option>
                    {ledgerAccounts.filter(acc => acc.type === 'BANK').map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Amount and Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-purple-900 dark:text-purple-300">
                    Amount (₹) *
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-purple-600 dark:text-purple-400">
                      <IndianRupee size={15} />
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      placeholder="e.g. 75000"
                      value={amount}
                      onChange={handleAmountChange}
                      className="w-full pl-9 p-2.5 rounded-xl border border-purple-200 dark:border-purple-800/60 bg-purple-50/30 dark:bg-purple-950/30 text-slate-900 dark:text-slate-100 outline-none focus:border-purple-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-purple-500/20 font-black text-base"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    name="date"
                    required
                    defaultValue={getLocalDateString()}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-purple-500 focus:bg-white dark:focus:bg-slate-700 focus:ring-2 focus:ring-purple-500/20 font-semibold text-xs h-[42px]"
                  />
                </div>
              </div>

              {/* Description / Note */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Description / Note <span className="text-slate-400 dark:text-slate-500 font-normal lowercase">(optional)</span>
                </label>
                <input
                  type="text"
                  name="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Remaining car payment / settlement"
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:border-purple-500 focus:bg-white dark:focus:bg-slate-700 focus:ring-2 focus:ring-purple-500/20 font-medium text-xs"
                />
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-2 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-black py-3 rounded-xl shadow-md transition-all active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed text-xs sm:text-sm flex items-center justify-center gap-2"
              >
                {isSubmitting 
                  ? 'Recording...' 
                  : amount 
                    ? `Receive Payment (₹${amount})` 
                    : 'Receive Payment'}
              </button>
            </form>
          </div>
        </div>
      , document.body)}

      {receiptData && (
        <TransactionReceiptModal
          isOpen={showReceiptModal}
          onClose={() => {
            setShowReceiptModal(false);
            setReceiptData(null);
          }}
          receiptData={receiptData}
        />
      )}
    </>
  );
}
