'use client';

import { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, ShieldCheck, AlertTriangle, Loader2 } from 'lucide-react';

const TERMS_BY_TYPE = {
  PURCHASE: [
    'I am the lawful owner / authorised seller and have full right to sell this vehicle.',
    'The vehicle is free from undisclosed loan, hypothecation, court case, theft record, challan or dispute.',
    'I have handed over the RC Book and all ticked supporting documents honestly.',
    'I agree to cooperate fully in RTO ownership transfer (Form 29 / Form 30 / TTO) when required.',
    'After sale completion, I will not claim ownership and Hariram Motors may resell this vehicle.',
    'I agree to complete Aadhaar OTP / digital e-Sign on the final purchase agreement.',
  ],
  SALE: [
    'I have inspected the vehicle, documents, and condition to my full satisfaction.',
    'All deal amounts, token adjustments, and balance payment timelines are understood and agreed.',
    'I accept responsibility for the vehicle, insurance, traffic challans, and usage from handover date & time.',
    'I will cooperate to complete RTO ownership transfer within the agreed timeline.',
    'I agree to complete Aadhaar OTP / digital e-Sign on the final sale agreement.',
  ],
  BOOKING_TOKEN: [
    'I am paying the booking token voluntarily to reserve this vehicle at the agreed price.',
    'I understand the balance payment and handover timeline agreed with Hariram Motors.',
    'This booking receipt is issued digitally for my record and transparency.',
  ],
};

const TITLE_BY_TYPE = {
  PURCHASE: 'Vehicle Purchase Agreement Terms',
  SALE: 'Vehicle Sale Agreement Terms',
  BOOKING_TOKEN: 'Booking Token Terms & Conditions',
};

function AgreeContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState(token ? '' : 'Missing consent link token. Please open the link sent by Hariram Motors.');
  const [summary, setSummary] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [agreedAt, setAgreedAt] = useState(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetch(`/api/agree?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data.ok) {
          setError(data.error || 'This link is invalid or expired.');
          setLoading(false);
          return;
        }
        setSummary(data.summary);
        if (data.summary?.agreed) {
          setAgreedAt(data.summary.agreedAt || new Date().toISOString());
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Could not connect. Please check your internet and try again.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleAgree = async () => {
    if (!token || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/agree', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not confirm agreement. Please try again.');
        return;
      }
      setAgreedAt(data.agreedAt || new Date().toISOString());
      setSummary((prev) => (prev ? { ...prev, agreed: true, agreedAt: data.agreedAt } : prev));
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const terms = TERMS_BY_TYPE[summary?.agreementType] || TERMS_BY_TYPE.PURCHASE;
  const heading = TITLE_BY_TYPE[summary?.agreementType] || 'Vehicle Agreement Terms';
  const formattedTime = agreedAt
    ? new Date(agreedAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      })
    : '';

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,#2e1065,#050510_62%)] text-white flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg rounded-3xl bg-[#0f1024]/95 border border-violet-500/40 shadow-[0_24px_60px_rgba(124,58,237,0.32)] p-6 sm:p-8 flex flex-col gap-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center gap-2">
          <Image
            src="/icon-192.png"
            alt="Hariram Motors"
            width={56}
            height={56}
            priority
            className="w-14 h-14 rounded-2xl border border-violet-400/40 bg-white/95 p-1 object-contain"
          />
          <div>
            <div className="text-lg font-black tracking-wide text-white">HARIRAM MOTORS</div>
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300">
              Drive Your Own Dreams • Surat
            </div>
          </div>
        </div>

        {loading && (
          <div className="py-10 flex flex-col items-center gap-3 text-violet-200">
            <Loader2 className="w-8 h-8 animate-spin" />
            <p className="text-sm font-semibold m-0">Verifying agreement link...</p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl bg-rose-950/60 border border-rose-500/40 p-5 text-center flex flex-col items-center gap-3">
            <AlertTriangle className="w-9 h-9 text-rose-400" />
            <p className="text-sm font-semibold text-rose-100 m-0 leading-relaxed">{error}</p>
          </div>
        )}

        {!loading && !error && summary && !agreedAt && (
          <>
            <div className="text-center">
              <h1 className="text-xl font-black text-white m-0">{heading}</h1>
              <p className="text-xs text-slate-300 mt-1.5 m-0">
                Please review the details and confirm your consent below.
              </p>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">Customer</div>
                <div className="font-bold text-white mt-0.5 truncate">{summary.signerName}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">Registration</div>
                <div className="font-mono font-bold text-white mt-0.5">{summary.registration || 'UNREG'}</div>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <div className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">Vehicle</div>
                <div className="font-bold text-white mt-0.5 truncate">{summary.vehicleLabel}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-violet-300 font-bold">Deal Amount</div>
                <div className="font-black text-emerald-300 mt-0.5">
                  ₹{Number(summary.dealAmount || 0).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            <ul className="m-0 p-4 list-none rounded-2xl bg-indigo-950/70 border border-indigo-400/20 flex flex-col gap-2.5 text-xs text-slate-200 leading-relaxed">
              {terms.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              disabled={submitting}
              onClick={handleAgree}
              className="w-full py-4 px-5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-60 text-white font-black text-base shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Recording Consent...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5" />
                  I Agree to Terms &amp; Conditions
                </>
              )}
            </button>

            <p className="text-[11px] text-slate-400 text-center m-0 leading-relaxed">
              Your consent is cryptographically verified and recorded securely in Hariram Motors&apos; audit log before final e-Sign.
            </p>
          </>
        )}

        {!loading && !error && summary && agreedAt && (
          <div className="py-4 text-center flex flex-col items-center gap-3">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-400" />
            </div>
            <h1 className="text-xl font-black text-white m-0">Terms Consent Recorded</h1>
            <p className="text-sm text-slate-300 m-0 leading-relaxed">
              Thank you, <strong className="text-white">{summary.signerName}</strong>. Your agreement for{' '}
              <strong className="text-white">{summary.vehicleLabel}</strong>
              {summary.registration ? ` (${summary.registration})` : ''} has been securely confirmed.
            </p>
            {formattedTime && (
              <div className="text-xs font-bold text-violet-200 bg-violet-950/70 border border-violet-500/30 rounded-full px-3.5 py-1.5">
                Confirmed at {formattedTime} IST
              </div>
            )}
            <p className="text-xs text-slate-400 m-0 mt-1">
              Hariram Motors will now proceed with Aadhaar OTP e-Sign on your phone. You may safely close this page.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

export default function AgreePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#050510] text-white flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-violet-400" />
        </main>
      }
    >
      <AgreeContent />
    </Suspense>
  );
}
