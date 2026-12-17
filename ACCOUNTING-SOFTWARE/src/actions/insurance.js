'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/authGuard';
import { revalidatePath } from 'next/cache';
import {
  sendDealNotification,
  buildInsuranceReminderMessage,
  cleanTenDigitMobile,
} from '@/lib/messaging';
import { runInsuranceReminderCycle } from '@/lib/insuranceReminders';

function serializePolicy(p) {
  return {
    ...p,
    premiumAmount: p.premiumAmount !== null && p.premiumAmount !== undefined ? Number(p.premiumAmount) : null,
    commissionAmount: p.commissionAmount !== null && p.commissionAmount !== undefined ? Number(p.commissionAmount) : null,
    expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
    renewedDate: p.renewedDate ? p.renewedDate.toISOString() : null,
    lastRemindedAt: p.lastRemindedAt ? p.lastRemindedAt.toISOString() : null,
    createdAt: p.createdAt ? p.createdAt.toISOString() : null,
    updatedAt: p.updatedAt ? p.updatedAt.toISOString() : null,
  };
}

export async function getInsuranceHubData(year, monthIndex) {
  try {
    await requireAdmin();

    const now = new Date();
    const targetYear = year !== undefined ? Number(year) : now.getFullYear();
    const targetMonth = monthIndex !== undefined ? Number(monthIndex) : now.getMonth();

    const monthStart = new Date(targetYear, targetMonth, 1);
    const monthEnd = new Date(targetYear, targetMonth + 1, 0, 23, 59, 59, 999);

    const [policiesRaw, accounts, insuranceTxsRaw] = await Promise.all([
      prisma.insurancePolicy.findMany({
        orderBy: [{ expiryDate: 'asc' }, { createdAt: 'desc' }],
        include: {
          vehicle: {
            select: { id: true, make: true, model: true, registration: true, status: true },
          },
          paymentAccount: {
            select: { id: true, name: true, type: true },
          },
        },
      }),
      prisma.account.findMany({
        where: { type: { in: ['CASH', 'BANK'] } },
        orderBy: { name: 'asc' },
      }),
      prisma.transaction.findMany({
        where: { category: 'INSURANCE_INCOME', type: 'CREDIT' },
        orderBy: { date: 'desc' },
        include: { account: { select: { id: true, name: true, type: true } } },
      }),
    ]);

    const policies = policiesRaw.map(serializePolicy);

    // Live bucket counts
    let expiredCount = 0;
    let expiringSoonCount = 0;
    let activeCount = 0;
    let leadsCount = 0;
    let renewedCount = 0;

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    for (const p of policies) {
      if (p.status === 'LEAD') {
        leadsCount += 1;
        continue;
      }
      if (p.status === 'RENEWED') renewedCount += 1;
      if (p.expiryDate) {
        const expMs = new Date(p.expiryDate).getTime();
        const days = Math.round((expMs - todayStart) / (1000 * 60 * 60 * 24));
        if (days < 0) expiredCount += 1;
        else if (days <= 30) expiringSoonCount += 1;
        else activeCount += 1;
      } else if (p.status === 'ACTIVE') {
        activeCount += 1;
      }
    }

    // Separate Insurance Income Metrics
    const renewedPolicies = policies.filter((p) => p.renewedDate || p.commissionAmount);
    const monthRenewals = renewedPolicies.filter((p) => {
      const dt = new Date(p.renewedDate || p.updatedAt);
      return dt >= monthStart && dt <= monthEnd;
    });

    const monthPoliciesRenewed = monthRenewals.length;
    const monthPremiumTotal = monthRenewals.reduce((s, p) => s + Number(p.premiumAmount || 0), 0);
    const monthCommissionFromPolicies = monthRenewals.reduce(
      (s, p) => s + Number(p.commissionAmount || 0),
      0
    );

    const monthTxIncome = insuranceTxsRaw
      .filter((t) => {
        const dt = new Date(t.date);
        return dt >= monthStart && dt <= monthEnd;
      })
      .reduce((s, t) => s + Number(t.amount || 0), 0);

    const monthCommissionIncome = Math.max(monthCommissionFromPolicies, monthTxIncome);
    const allTimeCommissionIncome = Math.max(
      renewedPolicies.reduce((s, p) => s + Number(p.commissionAmount || 0), 0),
      insuranceTxsRaw.reduce((s, t) => s + Number(t.amount || 0), 0)
    );
    const allTimePremiumTotal = renewedPolicies.reduce(
      (s, p) => s + Number(p.premiumAmount || 0),
      0
    );

    // Build 6-month trend ending at selected month
    const monthlyTrend = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(targetYear, targetMonth - offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const mStart = new Date(y, m, 1);
      const mEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);

      const mPolicies = renewedPolicies.filter((p) => {
        const dt = new Date(p.renewedDate || p.updatedAt);
        return dt >= mStart && dt <= mEnd;
      });
      const mTx = insuranceTxsRaw.filter((t) => {
        const dt = new Date(t.date);
        return dt >= mStart && dt <= mEnd;
      });

      const income = Math.max(
        mPolicies.reduce((s, p) => s + Number(p.commissionAmount || 0), 0),
        mTx.reduce((s, t) => s + Number(t.amount || 0), 0)
      );

      monthlyTrend.push({
        month: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        income,
        policies: mPolicies.length,
        premium: mPolicies.reduce((s, p) => s + Number(p.premiumAmount || 0), 0),
      });
    }

    const transactions = insuranceTxsRaw.map((t) => ({
      ...t,
      amount: Number(t.amount || 0),
      date: t.date.toISOString(),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));

    return {
      success: true,
      serverNowMs: now.getTime(),
      todayDateStr: now.toISOString().split('T')[0],
      policies,
      accounts: accounts.map((a) => ({
        ...a,
        openingBalance: Number(a.openingBalance || 0),
        profitShare: Number(a.profitShare || 0),
      })),
      transactions,
      summary: {
        totalCount: policies.length,
        expiredCount,
        expiringSoonCount,
        activeCount,
        leadsCount,
        renewedCount,
      },
      incomeDashboard: {
        monthPoliciesRenewed,
        monthPremiumTotal,
        monthCommissionIncome,
        allTimePoliciesRenewed: renewedPolicies.length,
        allTimePremiumTotal,
        allTimeCommissionIncome,
        monthlyTrend,
      },
    };
  } catch (error) {
    console.error('Failed to load insurance hub data:', error);
    return { success: false, error: error.message || 'Failed to load Insurance Hub.' };
  }
}

export async function addManualInsurancePolicy(formData) {
  try {
    await requireAdmin();

    const customerName = formData.get('customerName')?.toString().trim();
    const customerMobile = cleanTenDigitMobile(formData.get('customerMobile'));
    const registration = formData.get('registration')?.toString().trim().toUpperCase() || null;
    const makeModel = formData.get('makeModel')?.toString().trim() || null;
    const insurerName = formData.get('insurerName')?.toString().trim() || null;
    const policyType = formData.get('policyType')?.toString().trim() || 'Comprehensive';
    const policyNumber = formData.get('policyNumber')?.toString().trim() || null;
    const expiryDateRaw = formData.get('expiryDate')?.toString().trim();
    const notes = formData.get('notes')?.toString().trim() || null;

    if (!customerName || !customerMobile) {
      return { success: false, error: 'Customer name and valid 10-digit mobile are required.' };
    }

    let expiryDate = null;
    let status = 'ACTIVE';
    if (expiryDateRaw) {
      expiryDate = new Date(expiryDateRaw);
      const days = Math.round((expiryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      status = days < 0 ? 'EXPIRED' : days <= 30 ? 'EXPIRING_SOON' : 'ACTIVE';
    }

    const policy = await prisma.insurancePolicy.create({
      data: {
        source: 'MANUAL',
        customerName,
        customerMobile,
        registration,
        makeModel,
        insurerName,
        policyType,
        policyNumber,
        expiryDate,
        status,
        notes,
      },
    });

    revalidatePath('/insurance');
    return { success: true, policy: serializePolicy(policy) };
  } catch (error) {
    console.error('Failed to add insurance policy:', error);
    return { success: false, error: error.message || 'Failed to save policy.' };
  }
}

export async function recordInsuranceRenewal(formData) {
  try {
    await requireAdmin();

    const policyId = formData.get('policyId')?.toString().trim();
    const insurerName = formData.get('insurerName')?.toString().trim() || null;
    const policyType = formData.get('policyType')?.toString().trim() || 'Comprehensive';
    const policyNumber = formData.get('policyNumber')?.toString().trim() || null;
    const newExpiryRaw = formData.get('newExpiryDate')?.toString().trim();
    const renewedDateRaw = formData.get('renewedDate')?.toString().trim();
    const premiumAmount = parseFloat((formData.get('premiumAmount') || '0').toString().replace(/,/g, '')) || 0;
    const commissionAmount = parseFloat((formData.get('commissionAmount') || '0').toString().replace(/,/g, '')) || 0;
    const paymentAccountId = formData.get('paymentAccountId')?.toString().trim() || null;
    const paymentMode = formData.get('paymentMode')?.toString().trim() || 'BANK';

    if (!policyId || !newExpiryRaw) {
      return { success: false, error: 'Policy and new expiry date are required.' };
    }
    if (commissionAmount > 0 && !paymentAccountId) {
      return { success: false, error: 'Select Cash/Bank account to deposit commission income.' };
    }

    const newExpiryDate = new Date(newExpiryRaw);
    const renewedDate = renewedDateRaw ? new Date(renewedDateRaw) : new Date();

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.insurancePolicy.findUnique({ where: { id: policyId } });
      if (!existing) throw new Error('Insurance record not found.');

      const policy = await tx.insurancePolicy.update({
        where: { id: policyId },
        data: {
          insurerName: insurerName || existing.insurerName,
          policyType,
          policyNumber: policyNumber || existing.policyNumber,
          expiryDate: newExpiryDate,
          renewedDate,
          premiumAmount,
          commissionAmount,
          paymentAccountId: commissionAmount > 0 ? paymentAccountId : null,
          status: 'RENEWED',
          reminderLogs: {},
        },
      });

      if (commissionAmount > 0 && paymentAccountId) {
        await tx.transaction.create({
          data: {
            date: renewedDate,
            transactionMode: paymentMode === 'CASH' ? 'CASH' : 'BANK',
            type: 'CREDIT',
            amount: commissionAmount,
            accountId: paymentAccountId,
            category: 'INSURANCE_INCOME',
            referenceId: policy.id,
            description: `Insurance Income: ${existing.customerName} (${existing.registration || existing.makeModel || 'Policy Renewal'})`,
          },
        });
      }

      return policy;
    });

    revalidatePath('/insurance');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    return { success: true, policy: serializePolicy(updated) };
  } catch (error) {
    console.error('Failed to record insurance renewal:', error);
    return { success: false, error: error.message || 'Failed to record renewal.' };
  }
}

export async function sendManualInsuranceReminder({ policyId, channel = 'WHATSAPP' }) {
  try {
    await requireAdmin();

    const policy = await prisma.insurancePolicy.findUnique({ where: { id: policyId } });
    if (!policy) return { success: false, error: 'Policy not found.' };

    const message = buildInsuranceReminderMessage({
      customerName: policy.customerName,
      vehicleLabel: policy.makeModel,
      registration: policy.registration,
      expiryDate: policy.expiryDate,
    });

    const dispatch = await sendDealNotification({
      channel,
      eventType: 'INSURANCE_REMINDER',
      mobile: policy.customerMobile,
      message,
      referenceId: policy.id,
    });

    const logs =
      policy.reminderLogs && typeof policy.reminderLogs === 'object'
        ? { ...policy.reminderLogs }
        : {};
    logs[`manual_${Date.now()}`] = new Date().toISOString();

    await prisma.insurancePolicy.update({
      where: { id: policy.id },
      data: {
        reminderLogs: logs,
        lastRemindedAt: new Date(),
      },
    });

    revalidatePath('/insurance');
    return dispatch;
  } catch (error) {
    console.error('Failed to send insurance reminder:', error);
    return { success: false, error: error.message || 'Failed to send reminder.' };
  }
}

export async function triggerInsuranceReminderBatch() {
  try {
    await requireAdmin();
    const res = await runInsuranceReminderCycle();
    revalidatePath('/insurance');
    return { success: true, ...res };
  } catch (error) {
    console.error('Failed to run insurance reminder cycle:', error);
    return { success: false, error: error.message || 'Reminder check failed.' };
  }
}
