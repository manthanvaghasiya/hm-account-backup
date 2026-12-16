import HealthDashboard from './HealthDashboard';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';

export const metadata = {
  title: 'System & Cloud Health | Hariram Accounting',
  description: 'Live Cloud Infrastructure, Database Storage, Cloudflare R2 Backups, and Billing Health Monitoring',
};

export default async function HealthPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/expenses');
  }

  return <HealthDashboard />;
}
