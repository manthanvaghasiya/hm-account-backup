'use client';

import { useState } from 'react';
import { Receipt, Building2, Car, Wallet, Clock, ChevronRight, MessageSquare, Share2 } from 'lucide-react';
import TransactionActions from './TransactionActions';
import TransactionDetailModal from '@/components/TransactionDetailModal';
import { openWhatsAppQuery } from '@/lib/shareHelper';

export default function DailyExpenseList({
  expenses = [],
  accounts = [],
  vehicles = [],
  isAdmin = false,
  deleteExpenseAction,
  updateExpenseAction
}) {
  const [selectedTx, setSelectedTx] = useState(null);
  const [editingTx, setEditingTx] = useState(null);
  const [deletingTx, setDeletingTx] = useState(null);

  const renderPaymentSource = (source) => {
    if (!source) return null;
    try {
      if (typeof source === 'string' && source.startsWith('{') && source.includes('"payments"')) {
        const parsed = JSON.parse(source);
        if (parsed.payments && Array.isArray(parsed.payments)) {
          return (
            <span className="font-semibold text-slate-500">
              {parsed.payments.map((p, i) => {
                const accName = accounts?.find(a => a.id === p.accountId)?.name || p.mode;
                const displayName = accName === 'UGHRANI' ? 'MARKET PLACE' : accName;
                return `${displayName}${i < parsed.payments.length - 1 ? ', ' : ''}`;
              }).join('')}
            </span>
          );
        }
      }
    } catch(e) {
      console.error('Error parsing payment source:', e);
    }
    
    const displayName = source === 'UGHRANI' ? 'MARKET PLACE' : source;
    return <span className="font-semibold text-slate-500">{displayName}</span>;
  };

  if (!expenses || expenses.length === 0) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-center">
        <Receipt size={32} className="text-slate-300 mb-3" />
        <h3 className="text-slate-600 font-bold m-0 mb-1">No expenses recorded</h3>
        <p className="text-slate-500 text-sm m-0">Add a new expense using the form to get started.</p>
      </div>
    );
  }

  const grouped = expenses.reduce((acc, exp) => {
    const dateStr = new Date(exp.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    if (!acc[dateStr]) acc[dateStr] = [];
    acc[dateStr].push(exp);
    return acc;
  }, {});

  return (
    <>
      {Object.entries(grouped).map(([dateStr, exps]) => (
        <div key={dateStr} className="mb-4 md:mb-6">
          <h3 className="text-[10px] md:text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 ml-1 px-1 md:px-0">
            {dateStr}
          </h3>

          {/* High-density Mobile Cards (Flutter-style) */}
          <div className="flex flex-col gap-2.5 md:hidden">
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200/80 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
              {exps.map(exp => {
                const timeStr = exp.createdAt 
                  ? new Date(exp.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) 
                  : null;

                return (
                  <div
                    key={exp.id}
                    onClick={() => setSelectedTx(exp)}
                    className="p-3 active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors flex items-center justify-between gap-3 cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        exp.expenseType === 'INCOME' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800' :
                        exp.expenseType === 'ADVANCE' ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800' :
                        exp.expenseType === 'OFFICE_EXPENSE' ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-800' : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800'
                      }`}>
                        {exp.expenseType === 'INCOME' ? <Wallet size={14} /> :
                         exp.expenseType === 'ADVANCE' ? <Wallet size={14} /> :
                         exp.expenseType === 'OFFICE_EXPENSE' ? <Building2 size={14} /> : <Car size={14} />}
                      </div>
                      
                      <div className="flex flex-col flex-1 min-w-0">
                        <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate block">
                          {exp.description}
                        </span>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 font-semibold truncate mt-0.5">
                          {exp.vehicle ? (
                            <span className="truncate max-w-[130px] text-slate-600 dark:text-slate-300 font-bold">
                              {exp.vehicle.make} {exp.vehicle.model}
                            </span>
                          ) : (
                            <span className="truncate max-w-[130px] text-slate-600 dark:text-slate-300">
                              {renderPaymentSource(exp.paymentSource)}
                            </span>
                          )}
                          {exp.recipient && (
                            <>
                              <span>•</span>
                              <span className="text-slate-600 dark:text-slate-300 font-bold capitalize truncate">{exp.recipient}</span>
                            </>
                          )}
                          {timeStr && (
                            <>
                              <span>•</span>
                              <span className="text-slate-400 dark:text-slate-500 flex items-center gap-0.5 shrink-0">
                                <Clock size={8} /> {timeStr}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openWhatsAppQuery(exp, accounts);
                        }}
                        className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 active:scale-90 transition-all cursor-pointer"
                        title="Share on WhatsApp"
                      >
                        <MessageSquare size={15} />
                      </button>
                      <div className="flex flex-col items-end gap-0.5">
                        <span className={`text-[13px] sm:text-[14px] font-black tracking-tight ${
                          exp.expenseType === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' :
                          exp.expenseType === 'OFFICE_EXPENSE' ? 'text-red-600 dark:text-red-400' : 'text-indigo-600 dark:text-indigo-400'
                        }`}>
                          {exp.expenseType === 'INCOME' ? '+' : '-'}₹{Number(exp.amount).toLocaleString('en-IN')}
                        </span>
                        {exp.status && exp.status !== 'APPROVED' && (
                          <span className={`text-[8px] font-black uppercase px-1.5 py-0.2 rounded ${
                            exp.status === 'PENDING' ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800' : 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800'
                          }`}>
                            {exp.status}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block w-full overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
            <table className="w-full text-left border-collapse">
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {exps.map(exp => (
                  <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-4">
                        <div className={`p-2 rounded-lg border ${
                          exp.expenseType === 'INCOME' ? 'bg-emerald-50 text-emerald-500 border-emerald-100' :
                          exp.expenseType === 'ADVANCE' ? 'bg-blue-50 text-blue-500 border-blue-100' :
                          exp.expenseType === 'OFFICE_EXPENSE' ? 'bg-red-50 text-red-500 border-red-100' : 'bg-indigo-50 text-indigo-500 border-indigo-100'
                        }`}>
                          {exp.expenseType === 'INCOME' ? <Wallet size={18} /> :
                           exp.expenseType === 'ADVANCE' ? <Wallet size={18} /> :
                           exp.expenseType === 'OFFICE_EXPENSE' ? <Building2 size={18} /> : <Car size={18} />}
                        </div>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="text-[15px] font-bold text-slate-900">{exp.description}</span>
                            {exp.createdAt && (
                              <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                                <Clock size={11} className="text-slate-400" />
                                {new Date(exp.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })}
                              </span>
                            )}
                          </div>
                          {exp.vehicle && (
                            <span className="text-[12px] font-medium text-slate-500">
                              Linked to: <span className="font-bold text-slate-700">{exp.vehicle.make} {exp.vehicle.model} ({exp.vehicle.registration ? exp.vehicle.registration.toUpperCase() : 'UNREGISTERED'})</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-5 hidden lg:table-cell">
                      {exp.status && (
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex flex-col gap-1">
                          <div>
                            Status: <span className={
                              exp.status === 'APPROVED' ? 'text-emerald-600' :
                              exp.status === 'PENDING' ? 'text-amber-500' : 'text-red-500'
                            }>{exp.status}</span>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-5 hidden sm:table-cell">
                      {exp.paymentSource && (
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 uppercase tracking-wider">
                          <Wallet size={14} className="text-slate-400" />
                          {renderPaymentSource(exp.paymentSource)}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-5 text-right w-40">
                      <div className={`font-black text-lg whitespace-nowrap ${
                        exp.expenseType === 'INCOME' ? 'text-emerald-600' :
                        exp.expenseType === 'OFFICE_EXPENSE' ? 'text-red-600' : 'text-indigo-600'
                      }`}>
                        {exp.expenseType === 'INCOME' ? '+' : '-'}₹{Number(exp.amount).toLocaleString('en-IN')}
                      </div>
                    </td>
                    <td className="py-4 px-5 text-right w-32">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openWhatsAppQuery(exp, accounts);
                          }}
                          className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                          title="Share on WhatsApp"
                        >
                          <MessageSquare size={16} />
                        </button>
                        {isAdmin && (
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                            <TransactionActions
                              expense={exp}
                              deleteExpenseAction={deleteExpenseAction}
                              updateExpenseAction={updateExpenseAction}
                              isRawTx={exp.isRawTx}
                              accounts={accounts || []}
                              vehicles={vehicles || []}
                            />
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* Transaction Detail Bottom Sheet */}
      <TransactionDetailModal
        transaction={selectedTx}
        isOpen={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        onEdit={isAdmin ? (tx) => {
          setSelectedTx(null);
          setEditingTx(tx);
        } : undefined}
        onDelete={isAdmin ? (tx) => {
          setSelectedTx(null);
          setDeletingTx(tx);
        } : undefined}
        accounts={accounts}
      />

      {/* Trigger Edit Action from Modal */}
      {editingTx && (
        <TransactionActions
          expense={editingTx}
          deleteExpenseAction={deleteExpenseAction}
          updateExpenseAction={updateExpenseAction}
          isRawTx={editingTx.isRawTx}
          accounts={accounts}
          vehicles={vehicles}
          initialEdit={true}
          onCloseEdit={() => setEditingTx(null)}
        />
      )}

      {/* Trigger Delete Action from Modal */}
      {deletingTx && (
        <TransactionActions
          expense={deletingTx}
          deleteExpenseAction={deleteExpenseAction}
          updateExpenseAction={updateExpenseAction}
          isRawTx={deletingTx.isRawTx}
          accounts={accounts}
          vehicles={vehicles}
          initialDelete={true}
          onCloseDelete={() => setDeletingTx(null)}
        />
      )}
    </>
  );
}
