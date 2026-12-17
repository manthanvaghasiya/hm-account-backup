import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { getEffectiveGlobalMonth } from '@/lib/monthHelper';
import { getInsuranceHubData } from '@/actions/insurance';
import InsuranceHubClient from './InsuranceHubClient';

export default async function InsuranceHubPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') redirect('/expenses');

  const cookieStore = await cookies();
  const { year, month } = getEffectiveGlobalMonth(cookieStore);
  const res = await getInsuranceHubData(year, month);

  return (
    <InsuranceHubClient
      initialData={
        res?.success
          ? res
          : {
              serverNowMs: 0,
              todayDateStr: '',
              policies: [],
              accounts: [],
              transactions: [],
              summary: {
                totalCount: 0,
                expiredCount: 0,
                expiringSoonCount: 0,
                activeCount: 0,
                leadsCount: 0,
                renewedCount: 0,
              },
              incomeDashboard: {
                monthPoliciesRenewed: 0,
                monthPremiumTotal: 0,
                monthCommissionIncome: 0,
                allTimePoliciesRenewed: 0,
                allTimePremiumTotal: 0,
                allTimeCommissionIncome: 0,
                monthlyTrend: [],
              },
            }
      }
    />
  );
}
