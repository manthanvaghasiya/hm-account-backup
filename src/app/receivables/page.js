import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { getPendingCarReceivables } from '@/actions/receivables';
import ReceivablesDashboardClient from './ReceivablesDashboardClient';

export const metadata = {
  title: 'Car Receivables & Market Collections | Hariram Motors',
  description: 'Manage market collections, pending customer car balances, and payment settlements'
};

export default async function ReceivablesPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/expenses');
  }

  const { vehicles = [], accounts = [] } = await getPendingCarReceivables();

  return (
    <ReceivablesDashboardClient 
      initialVehicles={vehicles} 
      accounts={accounts} 
    />
  );
}
