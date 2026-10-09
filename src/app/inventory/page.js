import { getInventory, addVehicle } from '@/actions/inventory';
import { getAccounts } from '@/actions/rojmel';
import prisma from '@/lib/prisma';
import { CarFront, History, CheckCircle2, HandCoins } from 'lucide-react';
import Link from 'next/link';
import AddVehicleModal from './AddVehicleModal';
import SellVehicleModal from './SellVehicleModal';
import TopTokenButton from './TopTokenButton';
import InventoryClientList from './InventoryClientList';
import SoldHistoryClientList from './SoldHistoryClientList';

import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';

export default async function InventoryPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') redirect('/expenses');

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);

  const { inStock, sold, allCurrentStock } = await getInventory(year, month);
  const { accounts } = await getAccounts();
  const vehicleModels = await prisma.vehicleModel.findMany({
    orderBy: [{ make: 'asc' }, { model: 'asc' }]
  });

  const firmStockValue = inStock?.reduce((acc, car) => {
    const partnerInvestment = (car.partnerships || []).reduce((sum, p) => sum + Number(p.investmentAmount || 0), 0);
    const firmPending = Number(car.purchasePendingBalance || 0);
    return acc + Math.max(0, Number(car.purchasePrice || 0) - partnerInvestment - firmPending);
  }, 0) || 0;

  const firmProfitMonth = sold?.reduce((acc, car) => {
    const partnerProfitShare = (car.partnerships || []).reduce((sum, p) => sum + (Math.round((Number(car.profit || 0) * (Number(p.profitSharePercentage) / 100)) * 100) / 100), 0);
    return acc + Math.max(0, (car.profit || 0) - partnerProfitShare);
  }, 0) || 0;

  const pendingSaleCars = sold?.filter(car => Number(car.salePendingBalance || 0) > 0) || [];
  const totalMarketPendingMonth = pendingSaleCars.reduce((sum, car) => sum + Number(car.salePendingBalance || 0), 0);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 pt-1 md:p-8 flex flex-col gap-4 md:gap-4 text-slate-900 pb-24 md:pb-8">
      <div className="flex flex-col md:flex-row md:justify-between items-start md:items-end gap-3 md:gap-4 border-b border-slate-200 pb-3 md:pb-4 mb-1 md:mb-2 sticky top-0 bg-slate-50/90 backdrop-blur-xl z-30 pt-1 md:pt-0 -mx-4 px-4 md:mx-0 md:px-0">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-8 h-8 md:w-10 md:h-10 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center border border-indigo-100">
              <CarFront size={18} className="md:w-5 md:h-5" />
            </div>
            <h1 className="text-xl md:text-3xl font-semibold tracking-tight text-slate-900 m-0">Vehicle Khata</h1>
          </div>
          <p className="hidden md:block text-xs md:text-sm text-slate-500 m-0 font-medium ml-0 md:ml-13 mt-1.5 md:mt-0">Manage inventory, track repairs, and monitor sales</p>
        </div>
        <div className="grid grid-cols-3 gap-2 w-full md:flex md:items-center md:gap-2.5 md:w-auto pb-1 md:pb-0 shrink-0">
          <SellVehicleModal inStock={allCurrentStock} accounts={accounts || []} />
          <TopTokenButton inStock={inStock} accounts={accounts || []} />
          <AddVehicleModal accounts={accounts || []} vehicleModels={vehicleModels || []} addVehicleAction={addVehicle} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-indigo-600">
            <CarFront size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">In Stock</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-indigo-900">{inStock?.length || 0}</div>
        </div>
        
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-slate-500">
            <CheckCircle2 size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">Stock Value</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-slate-800">
            ₹{firmStockValue.toLocaleString('en-IN')}
          </div>
        </div>
        
        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-emerald-600">
            <History size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">Sold (Month)</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-emerald-900">{sold?.length || 0}</div>
        </div>

        <div className="bg-purple-50 border border-purple-100 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-purple-600">
            <CheckCircle2 size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">Profit (Month)</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-purple-900">
            ₹{firmProfitMonth.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Pending Market Receivables Alert Banner */}
      {pendingSaleCars.length > 0 && (
        <Link 
          href="/receivables"
          className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-purple-500/10 to-indigo-500/15 border-2 border-amber-300/80 hover:border-amber-400 flex items-center justify-between gap-3 text-slate-800 transition-all hover:shadow-md group"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black shadow-md shadow-amber-500/30 shrink-0">
              <HandCoins size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-black text-amber-950">
                  ⚡ Market Pending Receivables: ₹{totalMarketPendingMonth.toLocaleString('en-IN')} (બાકી ઉઘરાણી)
                </span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 uppercase">
                  {pendingSaleCars.length} Cars
                </span>
              </div>
              <p className="text-[11px] font-semibold text-slate-500 m-0 mt-0.5">
                Customers have pending car balances. Click to inspect market ughrani & receive payments directly →
              </p>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 text-xs font-black text-indigo-600 group-hover:translate-x-1 transition-transform">
            View Receivables →
          </span>
        </Link>
      )}

      <div className="grid grid-cols-1 gap-8">

        {/* INVENTORY LIST */}
        <div className="flex flex-col gap-6 md:gap-8">
          <InventoryClientList inStock={inStock} sold={sold} accounts={accounts || []} />
        </div>
      </div>
    </div>
  );
}
