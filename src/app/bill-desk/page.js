import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { getBillDeskData } from '@/actions/billDesk';
import BillDeskClient from './BillDeskClient';

export default async function BillDeskPage() {
  const session = await getSession();
  if (!session || !session.userId) {
    redirect('/login');
  }

  const data = await getBillDeskData();
  return (
    <BillDeskClient
      inStockCars={data.inStockCars}
      vehicleModels={data.vehicleModels}
      initialRecentBills={data.recentBills}
      initialPendingApprovals={data.pendingApprovals || []}
      currentUser={data.currentUser}
    />
  );
}
