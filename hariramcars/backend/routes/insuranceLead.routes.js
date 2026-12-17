import express from 'express';
import axios from 'axios';
import InsuranceLead from '../models/InsuranceLead.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';

const router = express.Router();

// Best-effort sync to ACCOUNTING-SOFTWARE Insurance Hub
async function syncLeadToAccounting(lead) {
  const baseUrl = process.env.ACCOUNTING_SYNC_URL;
  if (!baseUrl) return null;

  const targetUrl = `${baseUrl.replace(/\/$/, '')}/api/insurance/leads-sync`;
  const res = await axios.post(
    targetUrl,
    {
      externalLeadId: String(lead._id),
      ownerName: lead.ownerName,
      phone: lead.phone,
      registrationNumber: lead.registrationNumber || null,
      carBrand: lead.carBrand || null,
      carModel: lead.carModel || null,
      policyType: lead.policyType || 'Comprehensive',
      expiryDate: lead.expiryDate ? lead.expiryDate.toISOString() : null,
      notes: lead.notes || null,
    },
    {
      timeout: 6000,
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.INTERNAL_SYNC_SECRET
          ? { 'x-sync-secret': process.env.INTERNAL_SYNC_SECRET }
          : {}),
      },
    }
  );
  return res.data;
}

// ── POST /api/insurance-leads — Public quote/renewal form submission ──
router.post('/', async (req, res) => {
  try {
    const ownerName = String(req.body?.ownerName || '').trim();
    const rawPhone = String(req.body?.phone || '').replace(/\s+/g, '');
    const registrationNumber = req.body?.registrationNumber
      ? String(req.body.registrationNumber).trim().toUpperCase()
      : undefined;
    const carBrand = req.body?.carBrand ? String(req.body.carBrand).trim() : undefined;
    const carModel = req.body?.carModel ? String(req.body.carModel).trim() : undefined;
    const policyType = ['Comprehensive', 'Zero Dep', 'Third-Party'].includes(req.body?.policyType)
      ? req.body.policyType
      : 'Comprehensive';
    const notes = req.body?.notes ? String(req.body.notes).trim() : undefined;

    let expiryDate;
    if (req.body?.expiryDate) {
      const parsed = new Date(req.body.expiryDate);
      if (!Number.isNaN(parsed.getTime())) expiryDate = parsed;
    }

    if (!ownerName || !/^[6-9]\d{9}$/.test(rawPhone)) {
      return res.status(400).json({
        error: 'Valid owner name and 10-digit Indian phone number are required.',
      });
    }

    const lead = await InsuranceLead.create({
      ownerName,
      phone: rawPhone,
      registrationNumber,
      carBrand,
      carModel,
      policyType,
      expiryDate,
      notes,
    });

    try {
      const syncData = await syncLeadToAccounting(lead);
      if (syncData?.success && syncData?.policyId) {
        lead.syncedToAccounting = true;
        lead.accountingPolicyId = syncData.policyId;
        await lead.save();
      }
    } catch (syncErr) {
      console.warn('Accounting insurance sync skipped/failed:', syncErr.message);
    }

    res.status(201).json({
      success: true,
      message: 'Insurance quote request submitted! Our team will reach out shortly.',
      lead,
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to submit insurance request.' });
  }
});

// ── GET /api/insurance-leads — Admin list ──
router.get('/', protect, adminOnly, async (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const filter = {};
    if (status && status !== 'all') filter.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [leads, total] = await Promise.all([
      InsuranceLead.find(filter).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).lean(),
      InsuranceLead.countDocuments(filter),
    ]);

    res.json({
      leads,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ── PUT /api/insurance-leads/:id — Admin status update ──
router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const allowed = ['new', 'contacted', 'renewed', 'closed'];
    const status = allowed.includes(req.body?.status) ? req.body.status : undefined;
    if (!status) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }
    const lead = await InsuranceLead.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });
    res.json(lead);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ── DELETE /api/insurance-leads/:id — Admin delete ──
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    const lead = await InsuranceLead.findByIdAndDelete(req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
