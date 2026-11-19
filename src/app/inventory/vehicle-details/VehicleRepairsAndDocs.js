// Line Count Verification: ~115 lines (Strictly under 300 lines)
/**
 * Vehicle Document Verification & Repair Expense Log Component
 * Path: src/app/inventory/vehicle-details/VehicleRepairsAndDocs.js
 */

import { FolderCheck, CheckCircle2, Wrench, FileText } from 'lucide-react';
import { REQUIRED_DOCS } from './vehicleModalUtils';

export default function VehicleRepairsAndDocs({
  car,
  receivedDocs = [],
  toggleDocument,
  legacyRepairs = 0
}) {
  return (
    <div className="space-y-6">
      {/* Document Verification */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2 m-0">
            <FolderCheck size={14} /> Document Verification
          </h3>
          <div className="text-[10px] font-bold uppercase tracking-widest bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
            {receivedDocs.length} / {REQUIRED_DOCS.length} Received
          </div>
        </div>
        
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {REQUIRED_DOCS.map(doc => {
            const isReceived = receivedDocs.includes(doc);
            return (
              <button
                key={doc}
                type="button"
                onClick={() => toggleDocument(doc)}
                className={`flex items-center justify-between p-3 rounded-lg border transition-all text-left ${
                  isReceived 
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-inner' 
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                }`}
              >
                <span className="text-xs font-bold tracking-tight">{doc}</span>
                <div className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                  isReceived ? 'bg-emerald-500 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                }`}>
                  {isReceived && <CheckCircle2 size={10} strokeWidth={4} />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Repair Details */}
      <div>
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Wrench size={14} /> Repair & Expense Log
        </h3>
        
        {(!car.expenses || car.expenses.length === 0) && !car.isLegacy ? (
          <div className="bg-slate-50 border border-slate-200 border-dashed rounded-xl p-6 text-center text-sm font-medium text-slate-500">
            No repairs or expenses recorded yet.
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
            {car.isLegacy && legacyRepairs > 0 && (
              <div className="p-4 flex justify-between items-center bg-amber-50/30">
                <div className="flex items-center gap-3">
                  <div className="p-1.5 bg-amber-100 text-amber-600 rounded-md">
                    <FileText size={14} />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-700">Legacy Repairs</div>
                    <div className="text-xs text-slate-500">Imported total</div>
                  </div>
                </div>
                <div className="font-bold text-sm text-amber-600">
                  ₹{legacyRepairs.toLocaleString('en-IN')}
                </div>
              </div>
            )}
            
            {car.expenses?.map(exp => (
              <div key={exp.id} className="p-4 flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-1.5 bg-red-50 text-red-500 rounded-md">
                    <Wrench size={14} />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-700">{exp.description || 'Repair Expense'}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {new Date(exp.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                  </div>
                </div>
                <div className="font-bold text-sm text-red-500">
                  ₹{Number(exp.amount).toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
