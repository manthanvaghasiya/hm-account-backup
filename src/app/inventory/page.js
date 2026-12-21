import { getInventory, addVehicle } from '@/actions/inventory';
import { getAccounts } from '@/actions/rojmel';
import prisma from '@/lib/prisma';
import { CarFront, History, CheckCircle2 } from 'lucide-react';
import AddVehicleModal from './AddVehicleModal';
import SellVehicleModal from './SellVehicleModal';
import TopTokenButton from './TopTokenButton';
import InventoryClientList from './InventoryClientList';
import SoldHistoryClientList from './SoldHistoryClientList';

import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';
import ThemeToggle from '@/components/ThemeToggle';

export default async function InventoryPage({ searchParams }) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') redirect('/expenses');

  const awaitedParams = await searchParams;
  const requestedVehicleId = awaitedParams?.vehicleId ? String(awaitedParams.vehicleId).trim() : null;
  const requestedFilter = awaitedParams?.filter ? String(awaitedParams.filter).trim().toUpperCase() : 'ALL';

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);
  const meterStart = new Date(year, month, 1);
  const meterEnd = new Date(year, month + 1, 0, 23, 59, 59, 999);
  const unitCostInr = Math.max(1, Number(process.env.NEXT_PUBLIC_ESIGN_UNIT_COST || 25) || 25);

  const [{ inStock, sold, allCurrentStock }, { accounts }, vehicleModels, monthAgreements, dealerBuyCnt, dealerSellCnt, dealerTokCnt] = await Promise.all([
    getInventory(year, month),
    getAccounts(),
    prisma.vehicleModel.findMany({
      orderBy: [{ make: 'asc' }, { model: 'asc' }]
    }),
    prisma.vehicleAgreement.findMany({
      where: { createdAt: { gte: meterStart, lte: meterEnd } },
      select: { partyType: true, status: true, esignProvider: true },
    }),
    prisma.vehicle.count({
      where: { purchasePartyType: 'DEALER', purchaseDate: { gte: meterStart, lte: meterEnd } },
    }),
    prisma.vehicle.count({
      where: { status: 'SOLD', salePartyType: 'DEALER', saleDate: { gte: meterStart, lte: meterEnd } },
    }),
    prisma.vehicleToken.count({
      where: { partyType: 'DEALER', date: { gte: meterStart, lte: meterEnd } },
    }),
  ]);

  const customerEsignCount = monthAgreements.filter(
    (a) =>
      a.partyType === 'CUSTOMER' &&
      a.esignProvider !== 'OFFLINE' &&
      ['COMPLETED', 'PENDING_SIGN', 'CUSTOMER_SIGNED'].includes(a.status)
  ).length;
  const offlineSignedCount = monthAgreements.filter((a) => a.status === 'OFFLINE_SIGNED').length;
  const dealerBypassedCount = Math.max(
    monthAgreements.filter((a) => a.partyType === 'DEALER').length,
    dealerBuyCnt + dealerSellCnt + dealerTokCnt
  );
  const esignMeter = {
    unitCostInr,
    customerEsignCount,
    estimatedCostInr: customerEsignCount * unitCostInr,
    dealerBypassedCount,
    estimatedSavedInr: dealerBypassedCount * unitCostInr,
    offlineSignedCount,
  };

  let initialSelectedCar =
    allCurrentStock?.find((v) => v.id === requestedVehicleId) ||
    sold?.find((v) => v.id === requestedVehicleId) ||
    null;

  if (requestedVehicleId && !initialSelectedCar) {
    const rawTarget = await prisma.vehicle.findUnique({
      where: { id: requestedVehicleId },
      include: {
        expenses: true,
        partnerships: { include: { partnerAccount: true } },
        receivableAccount: true,
        payableAccount: true,
        tokens: true,
        agreements: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (rawTarget) {
      const targetAgrIds = (rawTarget.agreements || []).map((a) => a.id);
      const targetMsgRows =
        targetAgrIds.length > 0
          ? await prisma.messageLog.findMany({
              where: { referenceId: { in: targetAgrIds } },
              orderBy: { createdAt: 'desc' },
              select: { id: true, referenceId: true, channel: true, eventType: true, status: true, createdAt: true },
            })
          : [];
      const legacyExp = Number(rawTarget.legacyExpenses || 0);
      const totalExpenses = rawTarget.expenses.reduce((s, e) => s + Number(e.amount || 0), 0) + legacyExp;
      const purchasePrice = Number(rawTarget.purchasePrice || 0);
      initialSelectedCar = {
        ...rawTarget,
        legacyExpenses: legacyExp,
        purchasePrice,
        purchasePendingBalance: Number(rawTarget.purchasePendingBalance || 0),
        salePrice: rawTarget.salePrice ? Number(rawTarget.salePrice) : null,
        salePendingBalance: Number(rawTarget.salePendingBalance || 0),
        profit: rawTarget.profit ? Number(rawTarget.profit) : null,
        totalExpenses,
        totalCost: purchasePrice + totalExpenses,
        expenses: rawTarget.expenses.map((e) => ({ ...e, amount: Number(e.amount || 0) })),
        partnerships: rawTarget.partnerships.map((p) => ({
          ...p,
          investmentAmount: Number(p.investmentAmount || 0),
          profitSharePercentage: Number(p.profitSharePercentage || 0),
          paidAmount: Number(p.paidAmount || 0),
          partnerAccount: p.partnerAccount
            ? {
                ...p.partnerAccount,
                openingBalance: Number(p.partnerAccount.openingBalance || 0),
                profitShare: Number(p.partnerAccount.profitShare || 0),
              }
            : null,
        })),
        receivableAccount: rawTarget.receivableAccount
          ? {
              ...rawTarget.receivableAccount,
              openingBalance: Number(rawTarget.receivableAccount.openingBalance || 0),
              profitShare: Number(rawTarget.receivableAccount.profitShare || 0),
            }
          : null,
        payableAccount: rawTarget.payableAccount
          ? {
              ...rawTarget.payableAccount,
              openingBalance: Number(rawTarget.payableAccount.openingBalance || 0),
              profitShare: Number(rawTarget.payableAccount.profitShare || 0),
            }
          : null,
        tokens: (rawTarget.tokens || []).map((t) => ({
          ...t,
          amount: Number(t.amount || 0),
          agreedSalePrice: t.agreedSalePrice ? Number(t.agreedSalePrice) : null,
        })),
        agreements: (rawTarget.agreements || []).map((a) => ({
          ...a,
          dealAmount: Number(a.dealAmount || 0),
          signedAt: a.signedAt ? a.signedAt.toISOString() : null,
          createdAt: a.createdAt ? a.createdAt.toISOString() : null,
          updatedAt: a.updatedAt ? a.updatedAt.toISOString() : null,
          messageLogs: targetMsgRows
            .filter((m) => m.referenceId === a.id)
            .map((m) => ({ ...m, createdAt: m.createdAt ? m.createdAt.toISOString() : null })),
        })),
      };
    }
  }

  const firmStockValue = inStock?.reduce((acc, car) => {
    const partnerInvestment = (car.partnerships || []).reduce((sum, p) => sum + Number(p.investmentAmount || 0), 0);
    const firmPending = Number(car.purchasePendingBalance || 0);
    return acc + Math.max(0, Number(car.purchasePrice || 0) - partnerInvestment - firmPending);
  }, 0) || 0;

  const firmProfitMonth = sold?.reduce((acc, car) => {
    const net = (car.firmNetProfit !== undefined && car.firmNetProfit !== null)
      ? car.firmNetProfit
      : ((Number(car.salePrice || 0) - Number(car.purchasePrice || 0)) - (car.partnerProfitShare || 0));
    return acc + Math.max(0, net);
  }, 0) || 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 pt-1 md:p-8 flex flex-col gap-4 md:gap-4 text-slate-900 dark:text-slate-100 pb-24 md:pb-8">
      <div className="flex flex-col md:flex-row md:justify-between items-start md:items-end gap-3 md:gap-4 border-b border-slate-200 dark:border-slate-800 pb-3 md:pb-4 mb-1 md:mb-2 sticky top-0 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-xl z-30 pt-1 md:pt-0 -mx-4 px-4 md:mx-0 md:px-0">
        <div className="flex items-center justify-between w-full md:w-auto">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-8 h-8 md:w-10 md:h-10 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-lg flex items-center justify-center border border-indigo-100 dark:border-indigo-800">
              <CarFront size={18} className="md:w-5 md:h-5" />
            </div>
            <h1 className="text-xl md:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 m-0">Vehicle Khata</h1>
          </div>
          <div className="md:hidden">
            <ThemeToggle className="w-8 h-8 shrink-0" />
          </div>
          <p className="hidden md:block text-xs md:text-sm text-slate-500 dark:text-slate-400 m-0 font-medium ml-0 md:ml-13 mt-1.5 md:mt-0">Manage inventory, track repairs, and monitor sales</p>
        </div>
        <div className="grid grid-cols-3 gap-2 w-full md:flex md:items-center md:gap-2.5 md:w-auto pb-1 md:pb-0 shrink-0">
          <SellVehicleModal inStock={allCurrentStock} accounts={accounts || []} />
          <TopTokenButton inStock={inStock} accounts={accounts || []} />
          <AddVehicleModal accounts={accounts || []} vehicleModels={vehicleModels || []} addVehicleAction={addVehicle} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/60 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-indigo-600 dark:text-indigo-400">
            <CarFront size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">In Stock</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-indigo-900 dark:text-indigo-300">{inStock?.length || 0}</div>
        </div>
        
        <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-slate-500 dark:text-slate-400">
            <CheckCircle2 size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">Stock Value</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-slate-800 dark:text-slate-100">
            ₹{firmStockValue.toLocaleString('en-IN')}
          </div>
        </div>
        
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/60 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-emerald-600 dark:text-emerald-400">
            <History size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">Sold (Month)</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-emerald-900 dark:text-emerald-300">{sold?.length || 0}</div>
        </div>

        <div className="bg-purple-50 dark:bg-purple-950/40 border border-purple-100 dark:border-purple-800/60 rounded-xl p-3 md:p-4 flex flex-col justify-between interactive-card shadow-sm">
          <div className="flex items-center gap-1.5 md:gap-2 mb-1.5 md:mb-2 text-purple-600 dark:text-purple-400">
            <CheckCircle2 size={14} className="md:w-4 md:h-4" />
            <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">Profit (Month)</span>
          </div>
          <div className="text-xl md:text-2xl font-black text-purple-900 dark:text-purple-300">
            ₹{firmProfitMonth.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8">

        {/* INVENTORY LIST */}
        <div className="flex flex-col gap-6 md:gap-8">
          <InventoryClientList
            key={`${requestedFilter}:${requestedVehicleId || ''}`}
            inStock={inStock}
            sold={sold}
            accounts={accounts || []}
            initialSelectedCar={initialSelectedCar}
            initialFilter={requestedFilter}
            esignMeter={esignMeter}
          />
        </div>
      </div>
    </div>
  );
}
