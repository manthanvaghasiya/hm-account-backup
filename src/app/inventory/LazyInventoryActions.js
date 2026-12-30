'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { PlusCircle, HandCoins, Loader2 } from 'lucide-react';

const LazyAddVehicleModal = dynamic(() => import('./AddVehicleModal'), {
  ssr: false,
  loading: () => (
    <button
      type="button"
      disabled
      className="flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 w-full px-2 py-2.5 md:px-4 bg-slate-900 text-white font-bold rounded-lg opacity-80 whitespace-nowrap text-xs md:text-sm"
    >
      <Loader2 size={18} className="animate-spin mb-0.5 md:mb-0" />
      <span>Opening...</span>
    </button>
  ),
});

const LazySellVehicleModal = dynamic(() => import('./SellVehicleModal'), {
  ssr: false,
  loading: () => (
    <button
      type="button"
      disabled
      className="flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 w-full px-2 py-2.5 md:px-4 bg-emerald-50 text-emerald-700 font-bold rounded-lg border border-emerald-200 opacity-80 whitespace-nowrap text-xs md:text-sm"
    >
      <Loader2 size={18} className="animate-spin mb-0.5 md:mb-0" />
      <span>Opening...</span>
    </button>
  ),
});

export function LazyAddVehicleButton({ accounts, vehicleModels, addVehicleAction }) {
  const [activated, setActivated] = useState(false);

  if (activated) {
    return (
      <LazyAddVehicleModal
        accounts={accounts}
        vehicleModels={vehicleModels}
        addVehicleAction={addVehicleAction}
        initialOpen={true}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setActivated(true)}
      onPointerEnter={() => { import('./AddVehicleModal').catch(() => {}); }}
      className="flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 w-full px-2 py-2.5 md:px-4 bg-slate-900 text-white font-bold rounded-lg hover:bg-slate-800 transition-all shadow-md whitespace-nowrap text-xs md:text-sm cursor-pointer active:scale-95"
    >
      <PlusCircle size={18} className="mb-0.5 md:mb-0 md:w-[18px] md:h-[18px]" />
      <span>Add</span>
    </button>
  );
}

export function LazySellVehicleButton({ inStock, accounts }) {
  const [activated, setActivated] = useState(false);

  if (activated) {
    return (
      <LazySellVehicleModal
        inStock={inStock}
        accounts={accounts}
        initialOpen={true}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setActivated(true)}
      onPointerEnter={() => { import('./SellVehicleModal').catch(() => {}); }}
      className="flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 w-full px-2 py-2.5 md:px-4 bg-emerald-50 text-emerald-700 font-bold rounded-lg hover:bg-emerald-100 transition-all border border-emerald-200 shadow-sm whitespace-nowrap text-xs md:text-sm cursor-pointer active:scale-95"
    >
      <HandCoins size={18} className="mb-0.5 md:mb-0 md:w-[18px] md:h-[18px]" />
      <span>Sell</span>
    </button>
  );
}
