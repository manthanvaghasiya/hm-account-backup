'use client';

function getLocalDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

import { useState, useEffect, useRef, useMemo } from 'react';
import { AlertTriangle, ArrowLeftRight, Building2, Car, PlusCircle, Sparkles, Trash2 } from 'lucide-react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import VehicleSearchSelect from '@/components/VehicleSearchSelect';
import { checkDuplicateExpense } from '@/actions/tools';
import { writePreferences, hapticTap } from '@/lib/usePreferences';

const EXPENSE_DRAFT_KEY = 'hm_expense_draft_v1';

function ExpenseSubmitButton({ txType, expenseSubType }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`mt-2 w-full p-3 rounded-lg font-bold border-none cursor-pointer text-white text-sm transition-all shadow-sm flex items-center justify-center gap-2 focus:ring-4 ${
      pending ? 'bg-slate-400 cursor-not-allowed opacity-70' :
      txType === 'INCOME' ? 'bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500/20' :
      expenseSubType === 'OFFICE_EXPENSE' ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500/20' : 'bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-500/20'
    }`}>
      {pending ? 'Processing...' : `Add ${txType === 'INCOME' ? 'Income' : expenseSubType === 'OFFICE_EXPENSE' ? 'Office Expense' : 'Car Expense'}`}
    </button>
  );
}

function TransferSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`mt-2 w-full p-3 rounded-lg font-bold border-none cursor-pointer text-white text-sm transition-all shadow-sm flex items-center justify-center gap-2 focus:ring-4 ${
      pending ? 'bg-slate-400 cursor-not-allowed opacity-70' : 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-500/20'
    }`}>
      <ArrowLeftRight size={18} /> {pending ? 'Processing...' : 'Make Transfer'}
    </button>
  );
}

const DEFAULT_SUGGESTIONS = {
  INCOME: [
    { text: 'Commission', count: 10 },
    { text: 'Brokerage', count: 9 },
    { text: 'Bonus', count: 8 },
    { text: 'Scrap Sale', count: 7 },
    { text: 'Consultation Fee', count: 6 },
    { text: 'Incentive', count: 5 },
    { text: 'Documentation Charge', count: 4 },
    { text: 'Finance Commission', count: 3 },
    { text: 'Insurance Commission', count: 2 },
    { text: 'Other Income', count: 1 }
  ],
  OFFICE_EXPENSE: [
    { text: 'Electricity Bill', count: 10 },
    { text: 'Office Rent', count: 9 },
    { text: 'Tea & Snacks', count: 8 },
    { text: 'Office Supplies', count: 7 },
    { text: 'Staff Refreshment', count: 6 },
    { text: 'Internet / WiFi', count: 5 },
    { text: 'Cleaning & Maintenance', count: 4 },
    { text: 'Stationery', count: 3 },
    { text: 'Mobile Recharge', count: 2 },
    { text: 'Misc Office Expense', count: 1 }
  ],
  CAR_EXPENSE: [
    { text: 'Painter', count: 10 },
    { text: 'Spare Parts', count: 9 },
    { text: 'Mechanic Work', count: 8 },
    { text: 'Polishing & Washing', count: 7 },
    { text: 'RTO Work', count: 6 },
    { text: 'Denting Work', count: 5 },
    { text: 'Car Wash', count: 4 },
    { text: 'Battery Replacement', count: 3 },
    { text: 'Fuel / Petrol', count: 2 },
    { text: 'Tyre & Puncture', count: 1 }
  ]
};

export default function ExpenseForm({ 
  vehicles, 
  accounts, 
  addExpenseAction, 
  addTransferAction, 
  sellVehicleAction, 
  isAdmin, 
  staffWallet, 
  onSuccess,
  popularDescriptions = []
}) {
  const router = useRouter();
  const [txType, setTxType] = useState('EXPENSE'); // INCOME, EXPENSE, or TRANSFER
  const [expenseSubType, setExpenseSubType] = useState('OFFICE_EXPENSE'); // OFFICE_EXPENSE or CAR_EXPENSE
  const [description, setDescription] = useState('');
  const [entryDate, setEntryDate] = useState(getLocalDateString);
  const [duplicateMatches, setDuplicateMatches] = useState([]);
  const [draftRestored, setDraftRestored] = useState(false);
  const draftLoadedRef = useRef(false);
  const dupCheckSeqRef = useRef(0);
  const [usageStats, setUsageStats] = useState(() => {
    const merged = {
      INCOME: {},
      OFFICE_EXPENSE: {},
      CAR_EXPENSE: {},
    };
    Object.entries(DEFAULT_SUGGESTIONS).forEach(([type, items]) => {
      items.forEach(({ text, count }) => {
        merged[type][text] = count;
      });
    });
    if (Array.isArray(popularDescriptions)) {
      popularDescriptions.forEach(({ expenseType, description: desc, count }) => {
        if (merged[expenseType] && desc && desc.length <= 40) {
          const key = desc.trim();
          merged[expenseType][key] = (merged[expenseType][key] || 0) + (count || 1);
        }
      });
    }
    return merged;
  });

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      const merged = {
        INCOME: {},
        OFFICE_EXPENSE: {},
        CAR_EXPENSE: {},
      };

      // 1. Initial base defaults
      Object.entries(DEFAULT_SUGGESTIONS).forEach(([type, items]) => {
        items.forEach(({ text, count }) => {
          merged[type][text] = count;
        });
      });

      // 2. Overlay DB popular descriptions
      if (Array.isArray(popularDescriptions)) {
        popularDescriptions.forEach(({ expenseType, description: desc, count }) => {
          if (merged[expenseType] && desc && desc.length <= 40) {
            const key = desc.trim();
            merged[expenseType][key] = (merged[expenseType][key] || 0) + (count || 1);
          }
        });
      }

      // 3. Overlay local client-side learned frequencies from localStorage
      try {
        const stored = localStorage.getItem('hariram_expense_desc_freq');
        if (stored) {
          const parsed = JSON.parse(stored);
          Object.entries(parsed).forEach(([type, dict]) => {
            if (merged[type] && typeof dict === 'object' && dict !== null) {
              Object.entries(dict).forEach(([text, count]) => {
                if (text && typeof count === 'number') {
                  merged[type][text] = (merged[type][text] || 0) + count;
                }
              });
            }
          });
        }
      } catch (e) {
        console.error('Error reading desc frequencies:', e);
      }

      setUsageStats(merged);
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [popularDescriptions]);

  const trackWordUsage = (type, word) => {
    if (!word || typeof word !== 'string') return;
    const cleaned = word.trim();
    if (cleaned.length < 2 || cleaned.length > 40) return;
    if (cleaned.startsWith('Auto-Entry:') || cleaned.startsWith('Token Received:')) return;

    setUsageStats(prev => {
      const currentCat = prev[type] ? { ...prev[type] } : {};
      currentCat[cleaned] = (currentCat[cleaned] || 0) + 1;
      const updated = { ...prev, [type]: currentCat };

      try {
        const stored = localStorage.getItem('hariram_expense_desc_freq');
        const localDict = stored ? JSON.parse(stored) : {};
        if (!localDict[type]) localDict[type] = {};
        localDict[type][cleaned] = (localDict[type][cleaned] || 0) + 1;
        localStorage.setItem('hariram_expense_desc_freq', JSON.stringify(localDict));
      } catch (e) {
        console.error('Failed to save to localStorage:', e);
      }

      return updated;
    });
  };

  const handleTxTypeChange = (type) => {
    setTxType(type);
    setDescription('');
    setDuplicateMatches([]);
  };

  const handleExpenseSubTypeChange = (subType) => {
    setExpenseSubType(subType);
    setDescription('');
    setDuplicateMatches([]);
  };

  const activeCategory = txType === 'INCOME' ? 'INCOME' : expenseSubType;

  // Rank suggestions by usage frequency (most used first!)
  const sortedSuggestions = useMemo(() => {
    const currentCategoryStats = usageStats[activeCategory] || {};
    const list = Object.entries(currentCategoryStats)
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count);

    const inputLower = description.trim().toLowerCase();
    
    // When typing, filter matching items while maintaining frequency ranking
    if (inputLower.length > 0) {
      const filtered = list.filter(item => 
        item.text.toLowerCase().includes(inputLower)
      );
      return filtered.slice(0, 10).map(i => i.text);
    }

    // Default: Top 10 most frequently used words
    return list.slice(0, 10).map(i => i.text);
  }, [usageStats, activeCategory, description]);
  


  // Expenses State
  const [mode, setMode] = useState('');

  // Income State (Mirrors Sell Vehicle)
  const [amount, setAmount] = useState('');

  // Restore saved Expense draft once on client mount (non-blocking deferred timer)
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(EXPENSE_DRAFT_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          if (d && (d.amount || d.description)) {
            if (d.txType === 'INCOME' || d.txType === 'EXPENSE') setTxType(d.txType);
            if (d.expenseSubType === 'OFFICE_EXPENSE' || d.expenseSubType === 'CAR_EXPENSE') {
              setExpenseSubType(d.expenseSubType);
            }
            if (typeof d.description === 'string') setDescription(d.description);
            if (typeof d.amount === 'string') setAmount(d.amount);
            if (typeof d.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.entryDate)) {
              setEntryDate(d.entryDate);
            }
            setDraftRestored(true);
          }
        }
      } catch {}
      draftLoadedRef.current = true;
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // Auto-save draft on edit (debounced 400ms; excludes sensitive IDs/photos)
  useEffect(() => {
    if (!draftLoadedRef.current || txType === 'TRANSFER') return;
    const t = setTimeout(() => {
      try {
        if (!amount && !description.trim()) {
          localStorage.removeItem(EXPENSE_DRAFT_KEY);
          return;
        }
        localStorage.setItem(
          EXPENSE_DRAFT_KEY,
          JSON.stringify({ txType, expenseSubType, description, amount, entryDate, savedAt: Date.now() })
        );
      } catch {}
    }, 400);
    return () => clearTimeout(t);
  }, [txType, expenseSubType, description, amount, entryDate]);
  const handleAmountFormat = (val) => {
    if (!val) return '';
    let lowerVal = val.toString().toLowerCase();
    let multiplier = 1;
    if (lowerVal.endsWith('k')) {
      multiplier = 1000;
      lowerVal = lowerVal.slice(0, -1);
    } else if (lowerVal.endsWith('l')) {
      multiplier = 100000;
      lowerVal = lowerVal.slice(0, -1);
    }

    const rawValue = lowerVal.replace(/[^0-9.]/g, '');
    if (!rawValue) return '';
    
    let num = parseFloat(rawValue);
    if (isNaN(num)) return '';
    
    num = num * multiplier;
    
    if (multiplier > 1) {
       const parts = num.toString().split('.');
       parts[0] = Number(parts[0]).toLocaleString('en-IN');
       return parts.join('.');
    } else {
       const parts = rawValue.split('.');
       parts[0] = Number(parts[0]).toLocaleString('en-IN');
       return parts.join('.');
    }
  };

  const [payments, setPayments] = useState(() => [{ id: 1, mode: '', accountId: '', amount: '' }]);

  const { pendingBalance, overpaidAmount } = useMemo(() => {
    if (txType !== 'INCOME' && txType !== 'EXPENSE') {
      return { pendingBalance: 0, overpaidAmount: 0 };
    }
    const total = parseFloat((amount || '').toString().replace(/,/g, '')) || 0;
    const totalPaid = payments.reduce((sum, p) => sum + (parseFloat((p.amount || '').toString().replace(/,/g, '')) || 0), 0);
    const pending = Math.round((total - totalPaid) * 100) / 100;
    return {
      pendingBalance: Math.max(0, pending),
      overpaidAmount: pending < 0 ? Math.abs(pending) : 0,
    };
  }, [amount, payments, txType]);

  // Live duplicate-entry warning (Admin only — avoids RBAC noise for staff)
  useEffect(() => {
    if (!isAdmin || txType === 'TRANSFER') {
      const clearTimer = setTimeout(() => setDuplicateMatches([]), 0);
      return () => clearTimeout(clearTimer);
    }
    const numericAmount = parseFloat((amount || '').toString().replace(/,/g, '')) || 0;
    const trimmedDesc = description.trim();
    if (numericAmount <= 0 || trimmedDesc.length < 3 || !entryDate) {
      const clearTimer = setTimeout(() => setDuplicateMatches([]), 0);
      return () => clearTimeout(clearTimer);
    }
    const seq = ++dupCheckSeqRef.current;
    const timer = setTimeout(async () => {
      try {
        const res = await checkDuplicateExpense({
          amount: numericAmount,
          date: entryDate,
          description: trimmedDesc,
        });
        if (seq !== dupCheckSeqRef.current) return;
        setDuplicateMatches(res?.success && Array.isArray(res.duplicates) ? res.duplicates : []);
      } catch {
        if (seq === dupCheckSeqRef.current) setDuplicateMatches([]);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [isAdmin, txType, amount, description, entryDate]);

  const addPayment = () => {
    setPayments([...payments, { id: Date.now(), mode: '', accountId: '', amount: '' }]);
  };

  const removePayment = (id) => {
    if (payments.length > 1) {
      setPayments(payments.filter(p => p.id !== id));
    }
  };

  const cashAccount = accounts?.find(a => a.type === 'CASH');

  const updatePayment = (id, field, value) => {
    setPayments(payments.map(p => {
      if (p.id !== id) return p;
      const updated = { ...p, [field]: value };
      // Auto-select CASH account when mode changes to CASH
      if (field === 'mode' && value === 'CASH') {
        updated.accountId = cashAccount?.id || '';
        writePreferences({ lastPaymentMode: 'CASH', lastPaymentAccountId: updated.accountId });
      } else if (field === 'mode' && value !== 'CASH') {
        updated.accountId = ''; // Reset so user picks bank account
        writePreferences({ lastPaymentMode: value === 'BANK' ? 'BANK' : '', lastPaymentAccountId: '' });
      } else if (field === 'accountId' && value) {
        writePreferences({ lastPaymentAccountId: value });
      }
      return updated;
    }));
  };

  const isSubmittingRef = useRef(false);

  const finalExpenseType = txType === 'INCOME' ? 'INCOME' : expenseSubType;
  const handleExpenseSubmit = async (formData) => {
    // 1. Validation: Amount must be > 0
    const rawAmount = formData.get('amount') || '0';
    const numAmount = parseFloat(rawAmount.toString().replace(/,/g, ''));
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error('Amount must be greater than 0.');
      return;
    }

    // 2. Validation: Description minimum 3 chars
    const description = (formData.get('description') || '').toString().trim();
    if (description.length < 3) {
      toast.error('Please provide a clear description (min 3 characters).');
      return;
    }

    // 3. Validation: No future dates
    const inputDate = new Date(formData.get('date') || Date.now());
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (inputDate > today) {
      toast.error('You cannot add transactions for future dates.');
      return;
    }

    if (overpaidAmount > 0) {
      toast.error('Payment amounts cannot exceed the total amount.');
      return;
    }

    // 4. Validation: Account Selection Guard
    if (txType === 'INCOME') {
      if (pendingBalance > 0 && !formData.get('receivableAccountId')) {
        toast.error('Please select an agent account for the pending balance.');
        return;
      }
    } else {
      if (pendingBalance > 0) {
        toast.error(`For expenses, your payments must exactly match the total amount. You have a difference of ₹${pendingBalance.toLocaleString('en-IN')}`);
        return;
      }
    }

    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    try {
      if (finalExpenseType === 'INCOME' && formData.get('vehicleId')) {
        // Map form fields to match sellVehicle backend action
        formData.set('salePrice', formData.get('amount'));
        formData.set('saleDate', formData.get('date'));
        
        const result = await sellVehicleAction(formData);
        if (result && !result.success) {
          toast.error(`Error: ${result.error}`);
        } else {
          toast.success('Income added successfully!');
          trackWordUsage(finalExpenseType, description);
          hapticTap(10);
          try { localStorage.removeItem(EXPENSE_DRAFT_KEY); } catch {}
          setDraftRestored(false);
          setAmount('');
          setDescription('');
          setMode('');
          setEntryDate(getLocalDateString());
          setDuplicateMatches([]);
          setPayments([{ id: Date.now(), mode: '', accountId: '', amount: '' }]);
          document.getElementById('expense-form').reset();
          router.refresh();
          if (onSuccess) onSuccess();
        }
      } else {
        const result = await addExpenseAction(formData);
        if (result && !result.success) {
          toast.error(`Error: ${result.error}`);
        } else {
          toast.success('Added successfully!');
          trackWordUsage(finalExpenseType, description);
          hapticTap(10);
          try { localStorage.removeItem(EXPENSE_DRAFT_KEY); } catch {}
          setDraftRestored(false);
          setAmount('');
          setDescription('');
          setMode('');
          setEntryDate(getLocalDateString());
          setDuplicateMatches([]);
          setPayments([{ id: Date.now(), mode: '', accountId: '', amount: '' }]);
          document.getElementById('expense-form').reset();
          router.refresh();
          if (onSuccess) onSuccess();
        }
      }
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleTransferSubmit = async (formData) => {
    // 1. Validation: Amount > 0
    const rawAmount = formData.get('amount') || '0';
    const numAmount = parseFloat(rawAmount.toString().replace(/,/g, ''));
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error('Transfer amount must be greater than 0.');
      return;
    }

    // 2. Validation: Description length
    const description = (formData.get('description') || '').toString().trim();
    if (description.length < 3) {
      toast.error('Please provide a transfer description (min 3 characters).');
      return;
    }

    // 3. Validation: No future dates
    const inputDate = new Date(formData.get('date') || Date.now());
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (inputDate > today) {
      toast.error('You cannot schedule future transfers here.');
      return;
    }

    // 5. Transfer Loop Validation
    const fromAccountId = formData.get('fromAccountId');
    const toAccountId = formData.get('toAccountId');
    if (fromAccountId === toAccountId) {
      toast.error('Cannot transfer money to the same account.');
      return;
    }

    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    
    try {
      const result = await addTransferAction(formData);
      if (result && !result.success) {
        toast.error(`Error: ${result.error}`);
      } else {
        toast.success('Transfer complete!');
        document.getElementById('transfer-form').reset();
        router.refresh();
        if (onSuccess) onSuccess();
      }
    } finally {
      isSubmittingRef.current = false;
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-6 shadow-sm">
      {isAdmin && (
        <div className="flex gap-3 mb-4 bg-slate-50 p-1.5 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => handleTxTypeChange('INCOME')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-md font-semibold text-sm transition-all ${txType === 'INCOME' ? 'bg-emerald-500 text-white shadow-sm border border-emerald-600' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100/50'
              }`}
          >
            Income
          </button>
          <button
            type="button"
            onClick={() => handleTxTypeChange('EXPENSE')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-md font-semibold text-sm transition-all ${txType === 'EXPENSE' ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100/50'
              }`}
          >
            Expense
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleTxTypeChange('TRANSFER')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-md font-semibold text-sm transition-all ${txType === 'TRANSFER' ? 'bg-blue-500 text-white shadow-sm border border-blue-600' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100/50'
                }`}
            >
              Transfer
            </button>
          )}
        </div>
      )}

      {txType === 'EXPENSE' && (
        <div className="flex gap-3 mb-6">
          <button
            type="button"
            onClick={() => handleExpenseSubTypeChange('OFFICE_EXPENSE')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-md font-semibold text-xs border transition-all ${expenseSubType === 'OFFICE_EXPENSE' ? 'bg-red-50 text-red-600 border-red-200' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
              }`}
          >
            <Building2 size={14} className={expenseSubType === 'OFFICE_EXPENSE' ? 'text-red-500' : ''} />
            Office
          </button>
          <button
            type="button"
            onClick={() => handleExpenseSubTypeChange('CAR_EXPENSE')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-md font-semibold text-xs border transition-all ${expenseSubType === 'CAR_EXPENSE' ? 'bg-indigo-50 text-indigo-600 border-indigo-200' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
              }`}
          >
            <Car size={14} className={expenseSubType === 'CAR_EXPENSE' ? 'text-indigo-500' : ''} />
            Car
          </button>
        </div>
      )}

      {txType !== 'TRANSFER' && (
        <form id="expense-form" action={handleExpenseSubmit} className="flex flex-col gap-4">
          <input type="hidden" name="expenseType" value={finalExpenseType} />
          {draftRestored && (
            <div className="rounded-xl px-3 py-2 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
              <span className="font-semibold">Draft restored — pick up where you left off</span>
              <button
                type="button"
                onClick={() => {
                  try { localStorage.removeItem(EXPENSE_DRAFT_KEY); } catch {}
                  setDraftRestored(false);
                  setAmount('');
                  setDescription('');
                  setEntryDate(getLocalDateString());
                  setDuplicateMatches([]);
                }}
                className="font-bold underline hover:opacity-80 cursor-pointer shrink-0"
              >
                Clear
              </button>
            </div>
          )}

          {finalExpenseType === 'CAR_EXPENSE' && (
            <div className="bg-indigo-50/50 p-4 rounded-lg border border-indigo-100 flex flex-col gap-2">
              <label className="text-indigo-700 font-bold text-[11px] uppercase tracking-wider">Link to Specific Car</label>
              <VehicleSearchSelect 
                vehicles={vehicles}
                name="vehicleId"
                required={true}
                placeholder="Select a Car..."
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {txType === 'INCOME' ? 'Income Description / Source' : 'Description'}
            </label>
            <input 
              type="text" 
              name="description" 
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required 
              placeholder={
                txType === 'INCOME' 
                  ? 'e.g. Commission, Brokerage, Bonus, Scrap Sale' 
                  : expenseSubType === 'OFFICE_EXPENSE' 
                    ? 'e.g. Electricity Bill, Office Rent, Tea/Snacks, Supplies' 
                    : 'e.g. Painter, Spare Parts, Mechanic, Polishing'
              } 
              className={`p-2.5 rounded-lg border bg-white text-slate-900 outline-none transition-all text-sm font-medium ${
                txType === 'INCOME'
                  ? 'border-slate-200 focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500'
                  : expenseSubType === 'OFFICE_EXPENSE'
                    ? 'border-slate-200 focus:ring-4 focus:ring-red-500/10 focus:border-red-500'
                    : 'border-slate-200 focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500'
              }`} 
            />
            {/* Quick Suggestion Chips (Ranked by Frequency of Use) */}
            {sortedSuggestions.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-1">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="flex items-center gap-1">
                    <Sparkles size={11} className={txType === 'INCOME' ? 'text-emerald-500' : expenseSubType === 'OFFICE_EXPENSE' ? 'text-red-500' : 'text-indigo-500'} />
                    Frequent Suggestions
                  </span>
                  {description && (
                    <span className="text-[9px] text-slate-400 font-normal lowercase">click to select</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sortedSuggestions.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setDescription(tag)}
                      className={`text-[10px] font-semibold px-2.5 py-1 rounded-md border transition-all cursor-pointer ${
                        description === tag
                          ? txType === 'INCOME'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : expenseSubType === 'OFFICE_EXPENSE'
                              ? 'bg-red-600 text-white border-red-600 shadow-xs'
                              : 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Amount (₹)</label>
              <input
                type="text"
                inputMode="decimal"
                name="amount"
                required
                placeholder="0"
                value={amount ?? ''}
                onChange={(e) => setAmount(handleAmountFormat(e.target.value))}
                className="p-2.5 rounded-lg border border-slate-200 bg-white text-slate-900 outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all text-sm font-semibold"
              />
            </div>
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Date</label>
              <input
                type="date"
                name="date"
                required
                max={getLocalDateString()}
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="p-2.5 rounded-lg border border-slate-200 bg-white text-slate-900 outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all text-sm font-medium"
              />
            </div>
          </div>

          <div className={`p-4 rounded-lg border flex flex-col md:flex-row md:items-center gap-4 ${overpaidAmount > 0 ? 'bg-red-50 border-red-200 shadow-sm' : pendingBalance !== 0 ? 'bg-amber-50 border-amber-200 shadow-sm' : 'bg-slate-50 border-slate-200'}`}>
            <div className="flex-1">
              <div className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${overpaidAmount > 0 ? 'text-red-700' : pendingBalance !== 0 ? 'text-amber-700' : 'text-slate-500'}`}>
                {overpaidAmount > 0 ? (txType === 'INCOME' ? 'Received exceeds total income' : 'Payment exceeds total amount') : pendingBalance !== 0 ? (txType === 'INCOME' ? 'Pending Balance (Baki)' : 'Difference / Unallocated') : 'Fully Allocated'}
              </div>
              {overpaidAmount > 0 ? (
                <div className="font-black text-lg text-red-600 bg-red-100 px-2 py-0.5 rounded border border-red-300 w-max">
                  Exceeds by ₹{overpaidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              ) : (
                <div className={`font-black text-lg ${pendingBalance !== 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                  ₹{pendingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              )}
            </div>

            {txType === 'INCOME' && pendingBalance !== 0 && overpaidAmount === 0 && (
              <div className="flex-1">
                <label className="text-[10px] uppercase font-bold text-amber-700 mb-1 block tracking-wider">Select Agent Account (For Pending Baki/Advance)</label>
                <select name="receivableAccountId" required className="w-full p-2.5 rounded-md border border-amber-300 bg-white text-sm font-medium outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500">
                  <option value="">Select Account</option>
                  {accounts?.filter(a => a.type === 'DSA_AGENT').map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2.5 mt-2">
            <div className="flex items-center justify-between border-b border-indigo-200/50 pb-2">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                {txType === 'INCOME' ? 'Received Into (Payment Modes)' : 'Payment Sources'}
              </div>
              <button
                type="button"
                onClick={addPayment}
                className={`text-[10px] uppercase font-bold px-2 py-1 rounded-md flex items-center gap-1 transition-colors border shadow-sm ${
                  txType === 'INCOME'
                    ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                    : 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border-indigo-200'
                }`}
              >
                <PlusCircle size={12} /> {txType === 'INCOME' ? 'Add Deposit Mode' : 'Add Payment Source'}
              </button>
            </div>

            {payments.map((p, index) => (
              <div key={p.id} className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 flex flex-col md:flex-row md:items-end gap-2.5 shadow-sm">
                <div className="flex-1">
                  <label className="text-[10px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                    {txType === 'INCOME' ? 'Received Mode' : 'Mode'}
                  </label>
                  <select
                    name="paymentModes"
                    value={p.mode ?? ''}
                    onChange={(e) => updatePayment(p.id, 'mode', e.target.value)}
                    required
                    className="w-full p-2 rounded-md border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="">None</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK">Bank</option>
                    {txType === 'EXPENSE' && <option value="UGHRANI">Market Place / Vendor</option>}
                  </select>
                </div>
                <div className="flex-[1.5]">
                  <label className="text-[10px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                    {txType === 'INCOME' ? 'Deposit Account' : 'Account'}
                  </label>
                  {(!isAdmin && (p.mode === 'CASH' || p.mode === 'BANK')) ? (
                    <>
                      <div className={`p-2 rounded-md border text-xs font-bold flex items-center gap-1.5 ${p.mode === 'CASH' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-sky-50 border-sky-200 text-sky-700'}`}>
                        {p.mode === 'CASH' ? '💵 Cash' : '🏦 Bank'} (Auto-selected)
                      </div>
                      <input type="hidden" name="paymentAccountIds" value="staff_auto" />
                    </>
                  ) : p.mode === 'CASH' ? (
                    <>
                      <div className="p-2 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                        💵 Cash (Auto-selected)
                      </div>
                      <input type="hidden" name="paymentAccountIds" value={cashAccount?.id || ''} />
                    </>
                  ) : (
                    <select
                      name="paymentAccountIds"
                      value={p.accountId ?? ''}
                      onChange={(e) => updatePayment(p.id, 'accountId', e.target.value)}
                      required
                      className="w-full p-2 rounded-md border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="">Select Account</option>
                      {accounts?.filter(acc => p.mode === 'BANK' ? acc.type === 'BANK' : (p.mode === '' ? true : acc.type === p.mode)).map(acc => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                    </select>
                  )}
                </div>
                <div className="flex-[1.5]">
                  <label className="text-[10px] uppercase font-bold text-slate-500 mb-1 block tracking-wider">
                    {txType === 'INCOME' ? 'Received Amount (₹)' : 'Amount (₹)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    name="paymentAmounts"
                    placeholder="Amt"
                    required
                    value={p.amount ?? ''}
                    onChange={(e) => updatePayment(p.id, 'amount', e.target.value.replace(/,/g, ''))}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white text-xs font-bold outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
                {payments.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removePayment(p.id)}
                    className="p-2 mb-[1px] text-red-600 hover:bg-red-50 hover:text-red-700 rounded-md transition-colors border border-transparent hover:border-red-200"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {duplicateMatches.length > 0 && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-900"
            >
              <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="font-bold">
                  Possible duplicate ({duplicateMatches.length} matching entr{duplicateMatches.length === 1 ? 'y' : 'ies'} on {entryDate})
                </div>
                <div className="mt-1 space-y-0.5 text-[11px] text-amber-800">
                  {duplicateMatches.slice(0, 3).map((d) => (
                    <div key={d.id} className="num truncate">
                      ₹{Number(d.amount || 0).toLocaleString('en-IN')} · {d.description} ({d.status})
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-[10px] text-amber-700 font-medium">
                  Double-check before saving so you don&apos;t record the same entry twice.
                </div>
              </div>
            </div>
          )}

          <ExpenseSubmitButton txType={txType} expenseSubType={expenseSubType} />
        </form>
      )}

      {txType === 'TRANSFER' && (
        <form id="transfer-form" action={handleTransferSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Description / Note</label>
            <input type="text" name="description" required placeholder="e.g. Cash deposited to HDFC Bank" className="p-2.5 rounded-lg border border-blue-200 bg-white text-slate-900 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all text-sm font-medium shadow-sm" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Transfer From (Money Out)</label>
              <select name="fromAccountId" required className="p-2.5 rounded-lg border border-blue-200 bg-white text-slate-900 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all text-sm font-medium shadow-sm">
                <option value="">Select Account...</option>
                {accounts.filter(a => a.type === 'CASH' || a.type === 'BANK').map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name} ({acc.type})</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Transfer To (Money In)</label>
              <select name="toAccountId" required className="p-2.5 rounded-lg border border-blue-200 bg-white text-slate-900 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all text-sm font-medium shadow-sm">
                <option value="">Select Account...</option>
                {accounts.filter(a => a.type === 'CASH' || a.type === 'BANK').map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name} ({acc.type})</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Amount (₹)</label>
              <input
                type="number"
                name="amount"
                required
                step="0.01"
                placeholder="0.00"
                className="p-2.5 rounded-lg border border-blue-200 bg-white text-slate-900 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all text-sm font-semibold shadow-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Date</label>
              <input type="date" name="date" required max={getLocalDateString()} defaultValue={getLocalDateString()} className="p-2.5 rounded-lg border border-blue-200 bg-white text-slate-900 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all text-sm font-medium shadow-sm" />
            </div>
          </div>

          <TransferSubmitButton />
        </form>
      )}
    </div>
  );
}
