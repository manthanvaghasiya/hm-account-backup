'use client';

import { useState } from 'react';
import { Car } from 'lucide-react';
import VehicleDetailsModal from '@/app/inventory/VehicleDetailsModal';

export default function VehiclesSoldTable({ vehicles, accounts }) {
  const [selectedCar, setSelectedCar] = useState(null);

  return (
    <>
      <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-900/80 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-lg"><Car size={18} /></div>
            <h2 className="m-0 text-slate-900 dark:text-slate-100 text-lg font-bold tracking-tight">Vehicles Sold</h2>
          </div>
          <div className="text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 rounded-full text-slate-500 dark:text-slate-400 shadow-sm">{vehicles.length} cars</div>
        </div>
        
        {vehicles.length === 0 ? (
          <div className="p-12 text-center text-slate-500 dark:text-slate-400 font-medium text-sm flex flex-col items-center gap-2">
            <Car size={32} className="text-slate-300 dark:text-slate-600" />
            No cars sold this month.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <th className="px-6 py-4 text-left text-[11px] font-bold text-slate-400 uppercase tracking-widest">Vehicle Details</th>
                  <th className="px-6 py-4 text-right text-[11px] font-bold text-slate-400 uppercase tracking-widest">Firm Net Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
                {vehicles.map(v => {
                  const hasPartner = v.partnerShare > 0 || (v.partnerships && v.partnerships.length > 0 && v.partnerShare > 0);
                  const firmShare = v.netOurProfit !== undefined ? v.netOurProfit : (v.profit - (v.partnerShare || 0));

                  return (
                    <tr 
                      key={v.id} 
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
                      onClick={() => setSelectedCar(v)}
                    >
                      <td className="px-6 py-4">
                        <div className="font-bold text-slate-900 dark:text-slate-100 text-[15px] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                          {v.make} {v.model}{v.year ? ` (${v.year})` : ''}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1 inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                          {v.registration || 'Unregistered'}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {hasPartner ? (
                          <div className="flex flex-col items-end">
                            <span className="font-bold text-emerald-600 dark:text-emerald-400 text-lg">₹{firmShare.toLocaleString('en-IN')}</span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                              Total: ₹{v.profit.toLocaleString('en-IN')} <span className="text-amber-500 font-semibold">(Partner: -₹{Number(v.partnerShare).toLocaleString('en-IN')})</span>
                            </span>
                          </div>
                        ) : (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 text-lg">₹{v.profit.toLocaleString('en-IN')}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <VehicleDetailsModal 
        car={selectedCar}
        isOpen={!!selectedCar}
        onClose={() => setSelectedCar(null)}
        accounts={accounts}
      />
    </>
  );
}
