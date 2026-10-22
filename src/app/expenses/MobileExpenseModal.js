'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X } from 'lucide-react';
import ExpenseForm from './ExpenseForm';

export default function MobileExpenseModal({ 
  vehicles, 
  accounts, 
  addExpenseAction, 
  addTransferAction, 
  sellVehicleAction, 
  isAdmin,
  staffWallet,
  popularDescriptions
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className="flex lg:hidden items-center justify-center gap-1.5 bg-indigo-600 text-white rounded-lg px-4 py-2 font-bold shadow-sm hover:bg-indigo-700 transition-colors"
      >
        <Plus size={18} />
        <span className="text-sm tracking-wide">New</span>
      </button>

      {mounted && isOpen && createPortal(
        <div 
          className="fixed inset-0 z-[100] flex flex-col justify-end bg-slate-900/60 backdrop-blur-md p-0 lg:hidden transition-all mobile-sheet-wrapper"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 28px)' }}
        >
          <div className="absolute inset-0" onClick={() => setIsOpen(false)}></div>
          
          <div 
            className="bg-slate-50 dark:bg-slate-900 rounded-t-[1.75rem] shadow-[0_20px_60px_-15px_rgba(0,0,0,0.3)] w-full overflow-hidden flex flex-col relative z-10 animate-in slide-in-from-bottom-full duration-500 ease-out border-t border-slate-200 dark:border-slate-800"
            style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top, 44px) - 28px)' }}
          >
            
            {/* Mobile Drag Indicator */}
            <div className="flex justify-center pt-3 pb-1 bg-white dark:bg-slate-900 shrink-0">
              <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
            </div>

            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between sticky top-0 z-20 shrink-0">
              <h2 className="text-xl font-black text-slate-900 dark:text-slate-100 m-0 tracking-tight">New Transaction</h2>
              <button 
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border-none cursor-pointer p-2 rounded-full transition-colors"
              >
                <X size={20} strokeWidth={2.5} />
              </button>
            </div>
            
            {/* Content (Expense Form) */}
            <div className="flex-1 overflow-y-auto min-h-0 p-4 bg-slate-50 dark:bg-slate-950 pb-20" style={{ scrollbarWidth: 'thin' }}>
              <ExpenseForm 
                vehicles={vehicles} 
                accounts={accounts} 
                addExpenseAction={addExpenseAction} 
                addTransferAction={addTransferAction} 
                sellVehicleAction={sellVehicleAction} 
                isAdmin={isAdmin}
                staffWallet={staffWallet}
                popularDescriptions={popularDescriptions}
                onSuccess={() => setIsOpen(false)} 
              />
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
