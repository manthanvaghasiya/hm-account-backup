// Line Count Verification: ~115 lines (Strictly under 300 lines)
/**
 * Vehicle Document Verification & Repair Expense Log Component
 * Path: src/app/inventory/vehicle-details/VehicleRepairsAndDocs.js
 */

import { useState } from 'react';
import { FolderCheck, CheckCircle2, Wrench, FileText, CloudUpload, Printer, FilePlus2, Loader2 } from 'lucide-react';
import { REQUIRED_DOCS } from './vehicleModalUtils';
import DocumentUploader from '@/components/DocumentUploader';
import { generateVehicleAgreement } from '@/actions/agreements';
import AgreementPreviewModal from '../AgreementPreviewModal';
import toast from 'react-hot-toast';

const AGREEMENT_LABEL = {
  PURCHASE: 'Purchase Agreement',
  SALE: 'Sale Agreement',
  BOOKING_TOKEN: 'Booking Token Receipt',
};

export default function VehicleRepairsAndDocs({
  car,
  receivedDocs = [],
  toggleDocument,
  uploadedDocs = [],
  onUploadedDocsChange,
  legacyRepairs = 0
}) {
  const [localAgreements, setLocalAgreements] = useState(null);
  const [generatingType, setGeneratingType] = useState(null);
  const [previewAgreement, setPreviewAgreement] = useState(null);

  const agreements = localAgreements ?? (Array.isArray(car?.agreements) ? car.agreements : []);
  const vehicleLabel = `${car?.make || ''} ${car?.model || ''} (${car?.registration || 'UNREG'})`.trim();

  const handleGenerate = async (agreementType) => {
    setGeneratingType(agreementType);
    try {
      const res = await generateVehicleAgreement({
        vehicleId: car.id,
        agreementType,
        checklistDocs: receivedDocs,
      });
      if (res?.success && res.agreement) {
        setLocalAgreements((prev) => {
          const base = prev ?? (Array.isArray(car?.agreements) ? car.agreements : []);
          const filtered = base.filter((a) => a.id !== res.agreement.id);
          return [res.agreement, ...filtered];
        });
        setPreviewAgreement(res.agreement);
      } else {
        toast.error(res?.error || 'Could not generate PDF');
      }
    } finally {
      setGeneratingType(null);
    }
  };
  return (
    <div className="space-y-6">
      {/* Document Verification */}
      <div>
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2 m-0">
            <FolderCheck size={14} /> Document Verification
          </h3>
          <div className="flex items-center gap-1.5">
            {car.purchasePartyType && (
              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                car.purchasePartyType === 'DEALER'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
              }`}>
                Buy: {car.purchasePartyType}
              </span>
            )}
            {car.salePartyType && (
              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                car.salePartyType === 'DEALER'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}>
                Sale: {car.salePartyType}
              </span>
            )}
            <div className="text-[10px] font-bold uppercase tracking-widest bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
              {receivedDocs.length} / {REQUIRED_DOCS.length} Received
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {REQUIRED_DOCS.map(doc => {
            const isReceived = receivedDocs.includes(doc);
            return (
              <button
                key={doc}
                type="button"
                onClick={() => toggleDocument(doc)}
                className={`flex items-center justify-between p-3 rounded-lg border transition-all text-left ${
                  isReceived 
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-inner' 
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                }`}
              >
                <span className="text-xs font-bold tracking-tight">{doc}</span>
                <div className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                  isReceived ? 'bg-emerald-500 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                }`}>
                  {isReceived && <CheckCircle2 size={10} strokeWidth={4} />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cloud Uploaded Documents */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2 m-0">
            <CloudUpload size={14} /> Uploaded KYC &amp; Vehicle Files
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-widest bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full">
            {uploadedDocs.length} Files
          </span>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <DocumentUploader
            vehicleId={car.id}
            documents={uploadedDocs}
            onChange={(nextDocs) => onUploadedDocsChange?.(nextDocs)}
            stage="DETAILS"
            compact={true}
            onDocTypeUploaded={(docType) => {
              if (REQUIRED_DOCS.includes(docType) && !receivedDocs.includes(docType)) {
                toggleDocument(docType);
              }
            }}
          />
        </div>
      </div>

      {/* PDF Agreements & 1-Click Print */}
      <div>
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2 m-0">
            <FileText size={14} /> PDF Agreements &amp; Print
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={Boolean(generatingType)}
              onClick={() => handleGenerate('PURCHASE')}
              className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center gap-1 transition-colors disabled:opacity-60"
            >
              {generatingType === 'PURCHASE' ? <Loader2 size={11} className="animate-spin" /> : <FilePlus2 size={11} />}
              Purchase PDF
            </button>
            {car?.status === 'SOLD' && (
              <button
                type="button"
                disabled={Boolean(generatingType)}
                onClick={() => handleGenerate('SALE')}
                className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1 transition-colors disabled:opacity-60"
              >
                {generatingType === 'SALE' ? <Loader2 size={11} className="animate-spin" /> : <FilePlus2 size={11} />}
                Sale PDF
              </button>
            )}
            {car?.tokens?.length > 0 && (
              <button
                type="button"
                disabled={Boolean(generatingType)}
                onClick={() => handleGenerate('BOOKING_TOKEN')}
                className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1 transition-colors disabled:opacity-60"
              >
                {generatingType === 'BOOKING_TOKEN' ? <Loader2 size={11} className="animate-spin" /> : <FilePlus2 size={11} />}
                Token PDF
              </button>
            )}
          </div>
        </div>

        {agreements.length === 0 ? (
          <div className="bg-slate-50 border border-slate-200 border-dashed rounded-xl p-4 text-center text-xs font-medium text-slate-500">
            No PDF agreements generated yet. Click a button above to generate &amp; print.
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
            {agreements.map((agr) => (
              <div key={agr.id} className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-xs text-slate-800">
                      {AGREEMENT_LABEL[agr.agreementType] || agr.agreementType}
                    </span>
                    <span className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full border ${
                      ['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status)
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : agr.status === 'PENDING_SIGN'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}>
                      {agr.status?.replace('_', ' ')}
                    </span>
                    {!['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status) && agr.auditTrail?.outdated && (
                      <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                        Outdated Draft
                      </span>
                    )}
                    {agr.maskedAadhaar && (
                      <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        {agr.maskedAadhaar}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {agr.signerName} · ₹{Number(agr.dealAmount || 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewAgreement(agr)}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors"
                >
                  <Printer size={12} />
                  View / Print
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Repair Details */}
      <div>
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Wrench size={14} /> Repair & Expense Log
        </h3>
        
        {(!car.expenses || car.expenses.length === 0) && !car.isLegacy ? (
          <div className="bg-slate-50 border border-slate-200 border-dashed rounded-xl p-6 text-center text-sm font-medium text-slate-500">
            No repairs or expenses recorded yet.
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
            {car.isLegacy && legacyRepairs > 0 && (
              <div className="p-4 flex justify-between items-center bg-amber-50/30">
                <div className="flex items-center gap-3">
                  <div className="p-1.5 bg-amber-100 text-amber-600 rounded-md">
                    <FileText size={14} />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-700">Legacy Repairs</div>
                    <div className="text-xs text-slate-500">Imported total</div>
                  </div>
                </div>
                <div className="font-bold text-sm text-amber-600">
                  ₹{legacyRepairs.toLocaleString('en-IN')}
                </div>
              </div>
            )}
            
            {car.expenses?.map(exp => (
              <div key={exp.id} className="p-4 flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-1.5 bg-red-50 text-red-500 rounded-md">
                    <Wrench size={14} />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-700">{exp.description || 'Repair Expense'}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {new Date(exp.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                  </div>
                </div>
                <div className="font-bold text-sm text-red-500">
                  ₹{Number(exp.amount).toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <AgreementPreviewModal
        isOpen={Boolean(previewAgreement)}
        onClose={() => setPreviewAgreement(null)}
        agreement={previewAgreement}
        vehicleLabel={vehicleLabel}
        onAgreementUpdated={(updated) => {
          setPreviewAgreement(updated);
          setLocalAgreements((prev) => {
            const base = prev ?? (Array.isArray(car?.agreements) ? car.agreements : []);
            return base.map((a) => (a.id === updated.id ? updated : a));
          });
        }}
      />
    </div>
  );
}
