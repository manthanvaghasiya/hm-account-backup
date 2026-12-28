import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { getToolsOverview } from '@/actions/tools';
import ToolsClient from './ToolsClient';

export default async function ToolsPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') redirect('/expenses');
  const res = await getToolsOverview();
  return <ToolsClient initialData={res?.success ? res : null} loadError={res?.success ? null : res?.error} />;
}
