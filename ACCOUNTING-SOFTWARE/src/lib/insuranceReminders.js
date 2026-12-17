import prisma from '@/lib/prisma';
import {
  sendDealNotification,
  buildInsuranceReminderMessage,
} from '@/lib/messaging';

function getDaysUntil(expiryDate, now = new Date()) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const exp = new Date(expiryDate);
  const startOfExp = new Date(exp.getFullYear(), exp.getMonth(), exp.getDate());
  return Math.round((startOfExp.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));
}

function getReminderWindowKey(daysLeft) {
  if (daysLeft >= 15 && daysLeft <= 30) return '30d';
  if (daysLeft >= 2 && daysLeft <= 7) return '7d';
  if (daysLeft === 1) return '1d';
  if (daysLeft === 0) return '0d';
  if (daysLeft >= -7 && daysLeft <= -1) return 'overdue7d';
  return null;
}

/**
 * Evaluates all trackable insurance policies, refreshes statuses (EXPIRING_SOON / EXPIRED),
 * and sends automated WhatsApp/SMS reminders once per milestone window.
 */
export async function runInsuranceReminderCycle({
  channel = process.env.INSURANCE_REMINDER_CHANNEL || 'WHATSAPP',
  dryRun = false,
} = {}) {
  const now = new Date();
  const policies = await prisma.insurancePolicy.findMany({
    where: {
      expiryDate: { not: null },
      status: { in: ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'RENEWED'] },
    },
    orderBy: { expiryDate: 'asc' },
  });

  let updatedStatusCount = 0;
  let remindersSent = 0;
  let skippedCount = 0;
  const details = [];

  for (const policy of policies) {
    if (!policy.expiryDate) continue;
    const daysLeft = getDaysUntil(policy.expiryDate, now);

    let nextStatus = policy.status;
    if (daysLeft < 0) {
      nextStatus = 'EXPIRED';
    } else if (daysLeft <= 30) {
      nextStatus = 'EXPIRING_SOON';
    } else if (policy.status === 'EXPIRING_SOON' || policy.status === 'EXPIRED') {
      nextStatus = 'ACTIVE';
    }

    const existingLogs =
      policy.reminderLogs && typeof policy.reminderLogs === 'object'
        ? { ...policy.reminderLogs }
        : {};
    const windowKey = getReminderWindowKey(daysLeft);
    const shouldRemind = Boolean(windowKey && !existingLogs[windowKey] && policy.customerMobile);

    if (!dryRun) {
      if (shouldRemind) {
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

        if (dispatch.success) {
          existingLogs[windowKey] = new Date().toISOString();
          remindersSent += 1;
        }

        await prisma.insurancePolicy.update({
          where: { id: policy.id },
          data: {
            status: nextStatus,
            reminderLogs: existingLogs,
            ...(dispatch.success ? { lastRemindedAt: new Date() } : {}),
          },
        });
        if (nextStatus !== policy.status) updatedStatusCount += 1;
        details.push({
          id: policy.id,
          customerName: policy.customerName,
          daysLeft,
          windowKey,
          sent: dispatch.success,
        });
      } else {
        if (nextStatus !== policy.status) {
          await prisma.insurancePolicy.update({
            where: { id: policy.id },
            data: { status: nextStatus },
          });
          updatedStatusCount += 1;
        }
        skippedCount += 1;
      }
    } else {
      if (shouldRemind) {
        remindersSent += 1;
        details.push({
          id: policy.id,
          customerName: policy.customerName,
          daysLeft,
          windowKey,
          dryRun: true,
        });
      } else {
        skippedCount += 1;
      }
    }
  }

  return {
    checked: policies.length,
    updatedStatusCount,
    remindersSent,
    skippedCount,
    details,
  };
}
