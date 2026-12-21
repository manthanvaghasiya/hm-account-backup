'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldCheck, CheckCircle2, KeyRound, Loader2, AlertCircle } from 'lucide-react';

export default function MockEsignClient({ agreementId }) {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [loading, setLoading] = useState(true);
  const [agreement, setAgreement] = useState(null);
  const [error, setError] = useState(null);

  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(
          `/api/esign/mock?agreementId=${encodeURIComponent(agreementId)}&token=${encodeURIComponent(token)}`
        );
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data?.success) {
          setError(data?.error || 'Invalid or expired signing session.');
        } else {
          setAgreement(data.agreement);
          if (data.agreement.status === 'COMPLETED') {
            setCompleted(true);
          }
        }
      } catch {
        if (active) setError('Could not load signing session.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [agreementId, token]);

  const handleRequestOtp = (e) => {
    e.preventDefault();
    const cleaned = aadhaarLast4.replace(/[^\d]/g, '');
    if (cleaned.length !== 4) {
      setError('Enter the last 4 digits of Aadhaar number.');
      return;
    }
    setError(null);
    setOtpSent(true);
  };

  const handleSubmitSign = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/esign/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agreementId,
          token,
          aadhaarLast4,
          otp,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to sign agreement.');
      } else {
        setCompleted(true);
        if (typeof window !== 'undefined' && window.parent !== window) {
          window.parent.postMessage(
            { type: 'HARIRAM_ESIGN_DONE', agreementId },
            window.location.origin
          );
        }
      }
    } catch {
      setError('Network error while completing e-Sign.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-600">
          <Loader2 size={18} className="animate-spin text-indigo-600" />
          Loading Secure Aadhaar e-Sign...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={20} className="text-emerald-400" />
            <div>
              <div className="text-sm font-black tracking-tight">In-App Aadhaar e-Sign</div>
              <div className="text-[11px] text-slate-300">Sandbox Preview · No Email Required</div>
            </div>
          </div>
          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
            Sandbox Mode
          </span>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {agreement && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-black text-slate-900 text-sm">
                Hariram Motors — {agreement.agreementType?.replace('_', ' ')}
              </div>
              <div className="text-slate-600">
                <strong>Vehicle:</strong> {agreement.vehicle?.make} {agreement.vehicle?.model}{' '}
                {agreement.vehicle?.registration ? `(${agreement.vehicle.registration})` : ''}
              </div>
              <div className="text-slate-600">
                <strong>Party:</strong> {agreement.signerName}{' '}
                {agreement.signerMobile ? `(${agreement.signerMobile})` : ''}
              </div>
              <div className="text-indigo-700 font-bold">
                Amount: ₹{Number(agreement.dealAmount || 0).toLocaleString('en-IN')}
              </div>
            </div>
          )}

          {completed ? (
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
              <CheckCircle2 size={38} className="text-emerald-600 mx-auto" />
              <div className="text-base font-black text-emerald-900">
                Aadhaar e-Sign Completed!
              </div>
              <p className="text-xs text-emerald-700">
                The signed agreement has been archived in cloud storage and is ready for 1-click printing.
              </p>
            </div>
          ) : agreement ? (
            !otpSent ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div>
                  <label className="text-[11px] uppercase font-bold text-slate-500 block mb-1.5">
                    Last 4 Digits of Aadhaar Number (Sandbox Demo)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={aadhaarLast4}
                    onChange={(e) => setAadhaarLast4(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="e.g. 4821"
                    required
                    className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-center text-lg font-black tracking-[0.35em] text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    In production (Leegality/Signzy), UIDAI sends a live OTP to the mobile number linked to this Aadhaar.
                  </p>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm transition-colors cursor-pointer"
                >
                  Send Aadhaar OTP
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmitSign} className="space-y-4">
                <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-800 font-semibold">
                  Demo OTP triggered for Aadhaar XXXX-XXXX-{aadhaarLast4}. Enter <strong>123456</strong> to verify.
                </div>

                <div>
                  <label className="text-[11px] uppercase font-bold text-slate-500 block mb-1.5">
                    Enter 6-Digit Aadhaar OTP
                  </label>
                  <div className="relative">
                    <KeyRound size={16} className="absolute left-3.5 top-3.5 text-slate-400" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="123456"
                      required
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-center text-lg font-black tracking-[0.3em] text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOtpSent(false)}
                    className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Signing PDF...
                      </>
                    ) : (
                      'Verify OTP & Sign PDF'
                    )}
                  </button>
                </div>
              </form>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
