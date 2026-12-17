'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminInsuranceLeadsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/admin/insurance?tab=leads');
  }, [router]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full" />
    </div>
  );
}
