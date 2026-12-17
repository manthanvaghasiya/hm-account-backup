import express from 'express';
import InsurancePolicy from '../models/InsurancePolicy.js';
import InsuranceLead from '../models/InsuranceLead.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';
import { cleanTenDigitMobile, sendInsuranceExpiryReminder } from '../services/messaging.js';

const router = express.Router();
router.use(protect, adminOnly);

function normalizePolicyType(val) {
  if (!val) return 'Comprehensive';
  const s = String(val).trim().toLowerCase();
  if (s.includes('zero')) return 'Zero-Dep';
  if (s.includes('third')) return 'Third-Party';
  return 'Comprehensive';
}

function getDaysUntilExpiry(expiryDate) {
  if (!expiryDate) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const exp = new Date(expiryDate);
  const expStart = new Date(exp.getFullYear(), exp.getMonth(), exp.getDate()).getTime();
  return Math.round((expStart - todayStart) / (1000 * 60 * 60 * 24));
}

function computeStatusFromExpiry(expiryDate, currentStatus) {
  const days = getDaysUntilExpiry(expiryDate);
  if (days === null) return currentStatus || 'ACTIVE';
  if (days < 0) return 'EXPIRED';
  if (days <= 30) return 'EXPIRING_SOON';
  return currentStatus === 'RENEWED' ? 'RENEWED' : 'ACTIVE';
}

// ── GET /api/insurance-policies — List with filter tabs + text search ──
router.get('/', async (req, res) => {
  try {
    const { status = 'all', search = '' } = req.query;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const in7Days = new Date(todayStart.getTime() + 7 * 24 * 60 * 60 * 1000 + 86399999);
    const in30Days = new Date(todayStart.getTime() + 30 * 24 * 60 * 60 * 1000 + 86399999);

    const filter = {};
    if (status === 'expiring_7') {
      filter.expiryDate = { $gte: todayStart, $lte: in7Days };
    } else if (status === 'expiring_30') {
      filter.expiryDate = { $gte: todayStart, $lte: in30Days };
    } else if (status === 'expired') {
      filter.expiryDate = { $lt: todayStart };
    } else if (status === 'active') {
      filter.expiryDate = { $gt: in30Days };
      filter.status = { $in: ['ACTIVE', 'RENEWED'] };
    } else if (status === 'renewed') {
      filter.status = 'RENEWED';
    }

    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      filter.$or = [
        { customerName: rx },
        { customerMobile: rx },
        { registrationNumber: rx },
        { carBrand: rx },
        { carModel: rx },
        { insurerName: rx },
        { policyNumber: rx },
      ];
    }

    const policies = await InsurancePolicy.find(filter)
      .sort({ expiryDate: 1, createdAt: -1 })
      .limit(250)
      .lean();

    const enriched = policies.map((p) => ({
      ...p,
      daysRemaining: getDaysUntilExpiry(p.expiryDate),
      effectiveStatus: computeStatusFromExpiry(p.expiryDate, p.status),
    }));

    res.json({ policies: enriched, total: enriched.length });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to fetch insurance policies.' });
  }
});

// ── GET /api/insurance-policies/urgent — Next 7 days OR expired within last 7 days ──
router.get('/urgent', async (_req, res) => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const minus7Days = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);
    const plus7Days = new Date(todayStart.getTime() + 7 * 24 * 60 * 60 * 1000 + 86399999);

    const policies = await InsurancePolicy.find({
      expiryDate: { $gte: minus7Days, $lte: plus7Days },
    })
      .sort({ expiryDate: 1 })
      .limit(12)
      .lean();

    const urgent = policies.map((p) => ({
      ...p,
      daysRemaining: getDaysUntilExpiry(p.expiryDate),
    }));

    res.json({ urgent, count: urgent.length });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to fetch urgent policies.' });
  }
});

// ── GET /api/insurance-policies/dashboard — Insurance Income & Analytics KPIs ──
router.get('/dashboard', async (req, res) => {
  try {
    const now = new Date();
    const targetYear = req.query.year ? Number(req.query.year) : now.getFullYear();
    const targetMonth = req.query.month ? Number(req.query.month) - 1 : now.getMonth();

    const monthStart = new Date(targetYear, targetMonth, 1);
    const monthEnd = new Date(targetYear, targetMonth + 1, 0, 23, 59, 59, 999);
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const curMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const [allPolicies, totalLeads, convertedLeads] = await Promise.all([
      InsurancePolicy.find().lean(),
      InsuranceLead.countDocuments(),
      InsuranceLead.countDocuments({ status: 'converted' }),
    ]);

    // Flatten renewal events cleanly without double counting
    const renewalEvents = [];
    for (const p of allPolicies) {
      if (Array.isArray(p.renewalHistory) && p.renewalHistory.length > 0) {
        for (const h of p.renewalHistory) {
          renewalEvents.push({
            policyId: p._id,
            customerName: p.customerName,
            customerMobile: p.customerMobile,
            registrationNumber: p.registrationNumber,
            carLabel: [p.carBrand, p.carModel].filter(Boolean).join(' ').trim(),
            insurerName: h.insurerName || p.insurerName || '',
            policyNumber: h.policyNumber || p.policyNumber || '',
            premiumAmount: Number(h.premiumAmount || 0),
            commissionAmount: Number(h.commissionAmount || 0),
            renewedAt: h.renewedAt ? new Date(h.renewedAt) : new Date(p.updatedAt),
          });
        }
      } else if (p.renewedAt || Number(p.commissionAmount || 0) > 0) {
        renewalEvents.push({
          policyId: p._id,
          customerName: p.customerName,
          customerMobile: p.customerMobile,
          registrationNumber: p.registrationNumber,
          carLabel: [p.carBrand, p.carModel].filter(Boolean).join(' ').trim(),
          insurerName: p.insurerName || '',
          policyNumber: p.policyNumber || '',
          premiumAmount: Number(p.premiumAmount || 0),
          commissionAmount: Number(p.commissionAmount || 0),
          renewedAt: p.renewedAt ? new Date(p.renewedAt) : new Date(p.updatedAt),
        });
      }
    }

    const monthRenewals = renewalEvents.filter(
      (r) => r.renewedAt >= monthStart && r.renewedAt <= monthEnd
    );

    const monthlyCommission = monthRenewals.reduce((s, r) => s + r.commissionAmount, 0);
    const grossPremiumHandled = monthRenewals.reduce((s, r) => s + r.premiumAmount, 0);
    const allTimeCommission = renewalEvents.reduce((s, r) => s + r.commissionAmount, 0);
    const allTimePremium = renewalEvents.reduce((s, r) => s + r.premiumAmount, 0);

    let activePolicies = 0;
    let expiring7Count = 0;
    let expiring30Count = 0;
    let expiredCount = 0;
    let pendingRenewalsThisMonth = 0;

    for (const p of allPolicies) {
      const days = getDaysUntilExpiry(p.expiryDate);
      if (days === null) continue;
      if (days < 0) expiredCount += 1;
      else if (days <= 7) {
        expiring7Count += 1;
        expiring30Count += 1;
        activePolicies += 1;
      } else if (days <= 30) {
        expiring30Count += 1;
        activePolicies += 1;
      } else {
        activePolicies += 1;
      }
      const exp = new Date(p.expiryDate);
      if (exp >= todayStart && exp <= curMonthEnd) {
        pendingRenewalsThisMonth += 1;
      }
    }

    // Build 6-month trend ending at selected month
    const monthlyTrend = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(targetYear, targetMonth - offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const mStart = new Date(y, m, 1);
      const mEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);
      const inM = renewalEvents.filter((r) => r.renewedAt >= mStart && r.renewedAt <= mEnd);
      monthlyTrend.push({
        month: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        commission: inM.reduce((s, r) => s + r.commissionAmount, 0),
        premium: inM.reduce((s, r) => s + r.premiumAmount, 0),
        renewals: inM.length,
      });
    }

    const recentRenewals = [...renewalEvents]
      .sort((a, b) => b.renewedAt - a.renewedAt)
      .slice(0, 20);

    const leadConversionRate =
      totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;

    res.json({
      kpis: {
        monthlyCommission,
        totalPoliciesRenewed: monthRenewals.length,
        grossPremiumHandled,
        activePolicies,
        pendingRenewalsThisMonth,
        expiring7Count,
        expiring30Count,
        expiredCount,
        leadConversionRate,
        totalLeads,
        convertedLeads,
        allTimeCommission,
        allTimePremium,
        allTimeRenewals: renewalEvents.length,
      },
      monthlyTrend,
      recentRenewals,
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to compute insurance dashboard.' });
  }
});

// ── POST /api/insurance-policies — Create manual / car-sale policy ──
router.post('/', async (req, res) => {
  try {
    const customerName = String(req.body?.customerName || '').trim();
    const customerMobile = cleanTenDigitMobile(req.body?.customerMobile);
    const expiryDateRaw = req.body?.expiryDate;
    const expiryDate = expiryDateRaw ? new Date(expiryDateRaw) : null;

    if (!customerName || !customerMobile) {
      return res.status(400).json({ error: 'Valid customer name and 10-digit mobile are required.' });
    }
    if (!expiryDate || Number.isNaN(expiryDate.getTime())) {
      return res.status(400).json({ error: 'Valid expiry date is required.' });
    }

    const source = ['WEBSITE_LEAD', 'CAR_SALE', 'MANUAL'].includes(req.body?.source)
      ? req.body.source
      : 'MANUAL';

    const policy = await InsurancePolicy.create({
      source,
      customerName,
      customerMobile,
      registrationNumber: req.body?.registrationNumber
        ? String(req.body.registrationNumber).trim().toUpperCase()
        : undefined,
      carBrand: req.body?.carBrand ? String(req.body.carBrand).trim() : undefined,
      carModel: req.body?.carModel ? String(req.body.carModel).trim() : undefined,
      insurerName: req.body?.insurerName ? String(req.body.insurerName).trim() : undefined,
      policyType: normalizePolicyType(req.body?.policyType),
      policyNumber: req.body?.policyNumber ? String(req.body.policyNumber).trim() : undefined,
      expiryDate,
      premiumAmount: Number(req.body?.premiumAmount || 0) || 0,
      commissionAmount: Number(req.body?.commissionAmount || 0) || 0,
      status: computeStatusFromExpiry(expiryDate, 'ACTIVE'),
      notes: req.body?.notes ? String(req.body.notes).trim() : undefined,
    });

    res.status(201).json({ success: true, policy });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to create policy.' });
  }
});

// ── POST /api/insurance-policies/from-lead/:leadId — Convert Website Lead to Policy ──
router.post('/from-lead/:leadId', async (req, res) => {
  try {
    const lead = await InsuranceLead.findById(req.params.leadId);
    if (!lead) return res.status(404).json({ error: 'Insurance lead not found.' });

    const existing = await InsurancePolicy.findOne({ leadId: lead._id });
    if (existing) {
      if (lead.status !== 'converted') {
        lead.status = 'converted';
        await lead.save();
      }
      return res.json({ success: true, policy: existing, alreadyConverted: true });
    }

    const expiryRaw = req.body?.expiryDate || lead.expiryDate;
    const expiryDate = expiryRaw
      ? new Date(expiryRaw)
      : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(expiryDate.getTime())) {
      return res.status(400).json({ error: 'Valid expiry date is required.' });
    }

    const mobile10 = cleanTenDigitMobile(req.body?.customerMobile || lead.phone);
    if (!mobile10) {
      return res.status(400).json({ error: 'Valid 10-digit Indian mobile number required.' });
    }

    const premiumAmount = Number(req.body?.premiumAmount || 0) || 0;
    const commissionAmount = Number(req.body?.commissionAmount || 0) || 0;
    const isRenewedNow = Boolean(req.body?.markAsRenewed || commissionAmount > 0);
    const now = new Date();

    const policy = await InsurancePolicy.create({
      source: 'WEBSITE_LEAD',
      leadId: lead._id,
      customerName: String(req.body?.customerName || lead.ownerName).trim(),
      customerMobile: mobile10,
      registrationNumber: (req.body?.registrationNumber || lead.registrationNumber || '')
        .toString()
        .trim()
        .toUpperCase() || undefined,
      carBrand: req.body?.carBrand || lead.carBrand,
      carModel: req.body?.carModel || lead.carModel,
      insurerName: req.body?.insurerName ? String(req.body.insurerName).trim() : undefined,
      policyType: normalizePolicyType(req.body?.policyType || lead.policyType),
      policyNumber: req.body?.policyNumber ? String(req.body.policyNumber).trim() : undefined,
      expiryDate,
      premiumAmount,
      commissionAmount,
      status: isRenewedNow ? 'RENEWED' : computeStatusFromExpiry(expiryDate, 'ACTIVE'),
      renewedAt: isRenewedNow ? now : null,
      renewalHistory: isRenewedNow
        ? [
            {
              previousExpiryDate: lead.expiryDate || null,
              newExpiryDate: expiryDate,
              insurerName: req.body?.insurerName || undefined,
              policyNumber: req.body?.policyNumber || undefined,
              premiumAmount,
              commissionAmount,
              renewedAt: now,
            },
          ]
        : [],
      notes: req.body?.notes || lead.notes,
    });

    lead.status = 'converted';
    await lead.save();

    res.status(201).json({ success: true, policy });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to convert lead.' });
  }
});

// ── PUT /api/insurance-policies/:id — Edit policy details ──
router.put('/:id', async (req, res) => {
  try {
    const policy = await InsurancePolicy.findById(req.params.id);
    if (!policy) return res.status(404).json({ error: 'Policy not found.' });

    if (req.body?.customerName !== undefined) {
      policy.customerName = String(req.body.customerName).trim();
    }
    if (req.body?.customerMobile !== undefined) {
      const m = cleanTenDigitMobile(req.body.customerMobile);
      if (!m) return res.status(400).json({ error: 'Invalid 10-digit mobile number.' });
      policy.customerMobile = m;
    }
    if (req.body?.registrationNumber !== undefined) {
      policy.registrationNumber = String(req.body.registrationNumber).trim().toUpperCase();
    }
    if (req.body?.carBrand !== undefined) policy.carBrand = String(req.body.carBrand).trim();
    if (req.body?.carModel !== undefined) policy.carModel = String(req.body.carModel).trim();
    if (req.body?.insurerName !== undefined) policy.insurerName = String(req.body.insurerName).trim();
    if (req.body?.policyType !== undefined) policy.policyType = normalizePolicyType(req.body.policyType);
    if (req.body?.policyNumber !== undefined) policy.policyNumber = String(req.body.policyNumber).trim();
    if (req.body?.notes !== undefined) policy.notes = String(req.body.notes).trim();
    if (req.body?.premiumAmount !== undefined) policy.premiumAmount = Number(req.body.premiumAmount || 0) || 0;
    if (req.body?.commissionAmount !== undefined) policy.commissionAmount = Number(req.body.commissionAmount || 0) || 0;

    if (req.body?.expiryDate) {
      const parsed = new Date(req.body.expiryDate);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: 'Invalid expiry date.' });
      }
      policy.expiryDate = parsed;
      policy.status = computeStatusFromExpiry(parsed, policy.status);
    }

    await policy.save();
    res.json({ success: true, policy });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to update policy.' });
  }
});

// ── POST /api/insurance-policies/:id/renew — Mark Renewed & Log Commission ──
router.post('/:id/renew', async (req, res) => {
  try {
    const policy = await InsurancePolicy.findById(req.params.id);
    if (!policy) return res.status(404).json({ error: 'Policy not found.' });

    const newExpiryDate = req.body?.newExpiryDate ? new Date(req.body.newExpiryDate) : null;
    if (!newExpiryDate || Number.isNaN(newExpiryDate.getTime())) {
      return res.status(400).json({ error: 'Valid new expiry date is required.' });
    }

    const now = req.body?.renewedAt ? new Date(req.body.renewedAt) : new Date();
    const insurerName = req.body?.insurerName ? String(req.body.insurerName).trim() : policy.insurerName;
    const policyNumber = req.body?.policyNumber ? String(req.body.policyNumber).trim() : policy.policyNumber;
    const premiumAmount = Number(req.body?.premiumAmount || 0) || 0;
    const commissionAmount = Number(req.body?.commissionAmount || 0) || 0;

    policy.renewalHistory.push({
      previousExpiryDate: policy.expiryDate,
      newExpiryDate,
      insurerName,
      policyNumber,
      premiumAmount,
      commissionAmount,
      renewedAt: now,
    });

    policy.expiryDate = newExpiryDate;
    policy.insurerName = insurerName;
    policy.policyNumber = policyNumber;
    if (req.body?.policyType) policy.policyType = normalizePolicyType(req.body.policyType);
    policy.premiumAmount = premiumAmount;
    policy.commissionAmount = commissionAmount;
    policy.status = 'RENEWED';
    policy.renewedAt = now;
    policy.reminderLogs = []; // Reset reminder cycle for the new annual term

    await policy.save();
    res.json({ success: true, policy });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to renew policy.' });
  }
});

// ── POST /api/insurance-policies/:id/remind — Manual WhatsApp/SMS Reminder ──
router.post('/:id/remind', async (req, res) => {
  try {
    const policy = await InsurancePolicy.findById(req.params.id);
    if (!policy) return res.status(404).json({ error: 'Policy not found.' });

    const channel = req.body?.channel === 'SMS' ? 'SMS' : 'WHATSAPP';
    const result = await sendInsuranceExpiryReminder({ policy, channel });

    policy.reminderLogs.push({
      milestone: 'MANUAL',
      sentAt: new Date(),
      channel,
      success: Boolean(result.success),
      provider: result.provider,
      error: result.error || undefined,
    });
    policy.lastRemindedAt = new Date();
    await policy.save();

    res.json({ ...result, policy });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to send reminder.' });
  }
});

// ── DELETE /api/insurance-policies/:id — Delete Policy ──
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await InsurancePolicy.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Policy not found.' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to delete policy.' });
  }
});

export default router;
