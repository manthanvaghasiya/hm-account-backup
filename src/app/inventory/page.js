import { getInventory, addVehicle } from '@/actions/inventory';
import { getAccounts } from '@/actions/rojmel';
import prisma from '@/lib/prisma';
import { CarFront, History, CheckCircle2 } from 'lucide-react';
import AddVehicleModal from './AddVehicleModal';
import SellVehicleModal from './SellVehicleModal';
import TopTokenButton from './TopTokenButton';
import InventoryClientList from './InventoryClientList';

import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { getEffectiveGlobalMonth, getIstMonthBounds } from '@/lib/monthHelper';
import { PageHeader, KpiCard } from '@/components/ui';

function countAgingOver45(list) {
  const nowMs = Date.now();
  return (list || []).filter((car) => {
    if (car.isLegacy || !car.purchaseDate) return false;
    const days = Math.ceil(Math.max(0, nowMs - new Date(car.purchaseDate).getTime()) / 86400000);
    return days > 45;
  }).length;
}

export default async function InventoryPage({ searchParams }) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') redirect('/expenses');

  const awaitedParams = await searchParams;
  const requestedVehicleId = awaitedParams?.vehicleId ? String(awaitedParams.vehicleId).trim() : null;
  const requestedFilter = awaitedParams?.filter ? String(awaitedParams.filter).trim().toUpperCase() : 'ALL';

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);
  const { startDate: meterStart, endDate: meterEnd } = getIstMonthBounds(year, month);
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

  const monthLabel = new Date(year, month, 1).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });

  const agingOver45Count = countAgingOver45(inStock);

  // Lean projection for SellVehicleModal — avoids duplicating full agreements/expenses/messageLogs over 4G RSC payload
  const sellStock = (allCurrentStock || []).map((car) => ({
    id: car.id,
    make: car.make,
    model: car.model,
    year: car.year,
    registration: car.registration,
    purchasePrice: car.purchasePrice,
    totalCost: car.totalCost,
    status: car.status,
    tokens: (car.tokens || []).map((t) => ({
      id: t.id,
      amount: t.amount,
      agreedSalePrice: t.agreedSalePrice,
      customerName: t.customerName,
      customerMobile: t.customerMobile,
      partyType: t.partyType,
      status: t.status,
    })),
  }));

  return (
    <div className="w-full max-w-7xl mx-auto px-2.5 py-3 sm:p-6 lg:p-8 flex flex-col gap-3.5 sm:gap-6">
      {/* Header (single clean header — TopBar handles sticky nav & ThemeToggle) */}
      <PageHeader
        title="Vehicle Khata"
        subtitle={`Live stock, deals, documents & monthly sales for ${monthLabel}.`}
        icon={CarFront}
        actions={
          <div className="grid grid-cols-3 gap-2 w-full sm:flex sm:items-center sm:gap-2.5 sm:w-auto shrink-0">
            <SellVehicleModal inStock={sellStock} accounts={accounts || []} />
            <TopTokenButton inStock={inStock} accounts={accounts || []} />
            <AddVehicleModal accounts={accounts || []} vehicleModels={vehicleModels || []} addVehicleAction={addVehicle} />
          </div>
        }
      />

      {/* Executive KPI Strip (Flutter-grade compact Cr/L + exact ₹ on mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <KpiCard
          label="In Stock"
          value={String(inStock?.length || 0)}
          sublabel={agingOver45Count > 0 ? `${agingOver45Count} aging >45 days` : 'All stock moving well'}
          icon={CarFront}
          tone="accent"
        />
        <KpiCard
          label="Stock Value"
          value={`₹${firmStockValue.toLocaleString('en-IN')}`}
          sublabel="Firm capital locked in yard"
          icon={CheckCircle2}
          tone="neutral"
        />
        <KpiCard
          label="Sold (Month)"
          value={String(sold?.length || 0)}
          sublabel={`Closed in ${monthLabel}`}
          icon={History}
          tone="success"
        />
        <KpiCard
          label="Profit (Month)"
          value={`₹${firmProfitMonth.toLocaleString('en-IN')}`}
          sublabel="Firm net margin after partners"
          icon={CheckCircle2}
          tone={firmProfitMonth >= 0 ? 'success' : 'danger'}
        />
      </div>

      {/* Inventory & Sales Lists */}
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
  );
}
