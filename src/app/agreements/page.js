import { getAllAgreementsHub } from '@/actions/agreements';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import AgreementsClient from './AgreementsClient';

export const dynamic = 'force-dynamic';

export default async function AgreementsPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role !== 'ADMIN') redirect('/expenses');

  const res = await getAllAgreementsHub();
  const initialAgreements = res?.success ? res.agreements : [];
  const initialSummary = res?.success
    ? res.summary
    : {
        total: 0,
        signedCount: 0,
        pendingCount: 0,
        failedCount: 0,
        unitCostInr: 25,
        estimatedSpendInr: 0,
        dealerBypassCount: 0,
        estimatedSavedInr: 0,
      };

  return (
    <AgreementsClient
      initialAgreements={initialAgreements}
      initialSummary={initialSummary}
    />
  );
}
