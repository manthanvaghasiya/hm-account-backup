import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import MockEsignClient from './MockEsignClient';

export const dynamic = 'force-dynamic';

export default async function MockEsignPage({ params }) {
  // Fail closed with genuine HTTP 404 whenever mock e-Sign is disabled
  if (process.env.ESIGN_PROVIDER !== 'MOCK') {
    notFound();
  }

  const session = await getSession();
  if (!session) {
    redirect('/login');
  }
  if (session.role !== 'ADMIN') {
    redirect('/expenses');
  }

  const { id } = await params;
  if (!id || typeof id !== 'string' || id.length > 80) {
    notFound();
  }

  return <MockEsignClient agreementId={id} />;
}
