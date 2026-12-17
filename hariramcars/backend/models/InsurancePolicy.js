import mongoose from 'mongoose';

const reminderLogSchema = new mongoose.Schema(
  {
    milestone: { type: String, required: true },
    sentAt: { type: Date, default: Date.now },
    channel: { type: String, enum: ['WHATSAPP', 'SMS'], default: 'WHATSAPP' },
    success: { type: Boolean, default: true },
    provider: { type: String },
    error: { type: String },
  },
  { _id: false }
);

const renewalHistorySchema = new mongoose.Schema(
  {
    previousExpiryDate: { type: Date },
    newExpiryDate: { type: Date, required: true },
    insurerName: { type: String, trim: true },
    policyNumber: { type: String, trim: true },
    premiumAmount: { type: Number, default: 0 },
    commissionAmount: { type: Number, default: 0 },
    renewedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const insurancePolicySchema = new mongoose.Schema(
  {
    source: {
      type: String,
      enum: ['WEBSITE_LEAD', 'CAR_SALE', 'MANUAL'],
      default: 'MANUAL',
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InsuranceLead',
      default: null,
    },
    customerName: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
    },
    customerMobile: {
      type: String,
      required: [true, 'Customer mobile is required'],
      match: [/^[6-9]\d{9}$/, 'Must be a valid 10-digit Indian mobile number'],
      trim: true,
    },
    registrationNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    carBrand: { type: String, trim: true },
    carModel: { type: String, trim: true },
    insurerName: { type: String, trim: true },
    policyType: {
      type: String,
      enum: ['Comprehensive', 'Third-Party', 'Zero-Dep'],
      default: 'Comprehensive',
    },
    policyNumber: { type: String, trim: true },
    expiryDate: {
      type: Date,
      required: [true, 'Policy expiry date is required'],
    },
    premiumAmount: { type: Number, default: 0 },
    commissionAmount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'RENEWED'],
      default: 'ACTIVE',
    },
    notes: { type: String, trim: true },
    reminderLogs: { type: [reminderLogSchema], default: [] },
    lastRemindedAt: { type: Date, default: null },
    renewedAt: { type: Date, default: null },
    renewalHistory: { type: [renewalHistorySchema], default: [] },
  },
  { timestamps: true }
);

insurancePolicySchema.index({ expiryDate: 1 });
insurancePolicySchema.index({ status: 1 });
insurancePolicySchema.index({ customerMobile: 1 });
insurancePolicySchema.index({ registrationNumber: 1 });
insurancePolicySchema.index({ leadId: 1 });

const InsurancePolicy = mongoose.model('InsurancePolicy', insurancePolicySchema);
export default InsurancePolicy;
