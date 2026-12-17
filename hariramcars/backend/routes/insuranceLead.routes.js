import express from 'express';
import InsuranceLead from '../models/InsuranceLead.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';
import { notifyAdminPush } from '../services/pushHelper.js';

const router = express.Router();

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

    await notifyAdminPush({
      title: 'New Insurance Quote Lead!',
      body: `${ownerName} (${rawPhone})${registrationNumber ? ` · ${registrationNumber}` : ''} requested ${policyType} quote.`,
      url: '/admin/insurance?tab=leads',
    });

    res.status(201).json({
      success: true,
      message: 'Insurance quote request submitted! Our Surat insurance desk will call you shortly.',
      lead,
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to submit insurance request.' });
  }
});

// ── GET /api/insurance-leads — Admin list ──
router.get('/', protect, adminOnly, async (req, res) => {
  try {
    const { status, search = '', page = 1, limit = 100 } = req.query;
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      filter.$or = [
        { ownerName: rx },
        { phone: rx },
        { registrationNumber: rx },
        { carBrand: rx },
        { carModel: rx },
      ];
    }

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
    const allowed = ['new', 'contacted', 'quoted', 'converted', 'closed'];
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
