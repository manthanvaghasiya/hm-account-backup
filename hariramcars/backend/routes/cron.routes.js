import express from 'express';
import crypto from 'crypto';
import InsurancePolicy from '../models/InsurancePolicy.js';
import { sendInsuranceExpiryReminder } from '../services/messaging.js';

const router = express.Router();

const MILESTONE_DAYS = [
  { key: '30d', days: 30 },
  { key: '7d', days: 7 },
  { key: '1d', days: 1 },
  { key: '0d', days: 0 },
  { key: 'overdue_7d', days: -7 },
];

function verifyCronSecret(req) {
  const configured = process.env.CRON_SECRET;
  if (!configured) {
    return { ok: false, status: 503, error: 'CRON_SECRET is not configured on server.' };
  }
  const provided =
    req.headers['x-cron-secret'] ||
    (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!provided) {
    return { ok: false, status: 401, error: 'Missing cron authorization secret.' };
  }
  const a = crypto.createHash('sha256').update(configured, 'utf8').digest();
  const b = crypto.createHash('sha256').update(String(provided), 'utf8').digest();
  if (!crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: 'Invalid cron authorization secret.' };
  }
  return { ok: true };
}

function getCalendarDaysRemaining(expiryDate) {
  const istNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const todayStart = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate()).getTime();
  const expIst = new Date(new Date(expiryDate).toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const expStart = new Date(expIst.getFullYear(), expIst.getMonth(), expIst.getDate()).getTime();
  return Math.round((expStart - todayStart) / (1000 * 60 * 60 * 24));
}

async function handleInsuranceReminderCron(req, res) {
  const auth = verifyCronSecret(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  try {
    const policies = await InsurancePolicy.find({
      expiryDate: { $exists: true, $ne: null },
    });

    let checked = 0;
    let sent = 0;
    let skipped = 0;
    const errors = [];

    for (const policy of policies) {
      checked += 1;
      const daysLeft = getCalendarDaysRemaining(policy.expiryDate);

      // Keep lifecycle status synchronized daily
      let desiredStatus = policy.status;
      if (daysLeft < 0) desiredStatus = 'EXPIRED';
      else if (daysLeft <= 30) desiredStatus = 'EXPIRING_SOON';
      else if (policy.status === 'EXPIRED' || policy.status === 'EXPIRING_SOON') {
        desiredStatus = 'ACTIVE';
      }

      let modified = false;
      if (desiredStatus !== policy.status) {
        policy.status = desiredStatus;
        modified = true;
      }

      const milestone = MILESTONE_DAYS.find((m) => m.days === daysLeft);
      if (!milestone) {
        if (modified) await policy.save();
        skipped += 1;
        continue;
      }

      const alreadySent = Array.isArray(policy.reminderLogs)
        ? policy.reminderLogs.some((l) => l.milestone === milestone.key && l.success)
        : false;

      if (alreadySent) {
        if (modified) await policy.save();
        skipped += 1;
        continue;
      }

      const dispatch = await sendInsuranceExpiryReminder({ policy, channel: 'WHATSAPP' });
      policy.reminderLogs.push({
        milestone: milestone.key,
        sentAt: new Date(),
        channel: dispatch.channel || 'WHATSAPP',
        success: Boolean(dispatch.success),
        provider: dispatch.provider,
        error: dispatch.error || undefined,
      });
      if (dispatch.success) {
        policy.lastRemindedAt = new Date();
        sent += 1;
      } else {
        errors.push({ policyId: policy._id, milestone: milestone.key, error: dispatch.error });
      }
      await policy.save();
    }

    res.json({
      success: true,
      checked,
      sent,
      skipped,
      errors,
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Cron execution failed.' });
  }
}

// ── POST & GET /api/cron/insurance-reminders ──
router.post('/insurance-reminders', handleInsuranceReminderCron);
router.get('/insurance-reminders', handleInsuranceReminderCron);

export default router;
