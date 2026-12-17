import mongoose from 'mongoose';

const insuranceLeadSchema = new mongoose.Schema(
  {
    ownerName: {
      type: String,
      required: [true, 'Owner name is required'],
      trim: true,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
    },
    registrationNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    carBrand: { type: String, trim: true },
    carModel: { type: String, trim: true },
    policyType: {
      type: String,
      enum: ['Comprehensive', 'Zero Dep', 'Third-Party'],
      default: 'Comprehensive',
    },
    expiryDate: { type: Date },
    notes: { type: String, trim: true },
    status: {
      type: String,
      enum: ['new', 'contacted', 'renewed', 'closed'],
      default: 'new',
    },
    syncedToAccounting: { type: Boolean, default: false },
    accountingPolicyId: { type: String, trim: true },
  },
  { timestamps: true }
);

insuranceLeadSchema.index({ status: 1 });
insuranceLeadSchema.index({ createdAt: -1 });

const InsuranceLead = mongoose.model('InsuranceLead', insuranceLeadSchema);
export default InsuranceLead;
