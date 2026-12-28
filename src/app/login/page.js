import Image from 'next/image';
import { ShieldCheck, FileCheck2, Landmark } from 'lucide-react';
import LoginForm from './LoginForm';
import { getSession } from '@/lib/session';

export const metadata = {
  title: 'Sign In | Hariram Motors Accounting',
  description: 'Secure enterprise accounting and dealership inventory ledger for Hariram Motors',
};

const TRUST_POINTS = [
  {
    Icon: Landmark,
    title: 'Exact Cash-Basis Ledgers',
    desc: 'Every rupee across Cash, Bank, Udhari, and Partner shares reconciled in real time.',
  },
  {
    Icon: FileCheck2,
    title: 'Tamper-Evident Deal Vault',
    desc: 'Purchase, Sale & Token PDFs archived securely with audit-ready status tracking.',
  },
  {
    Icon: ShieldCheck,
    title: 'Role-Guarded & Encrypted',
    desc: 'Strict Admin/Staff boundaries, brute-force lockouts, and zero-exposure sessions.',
  },
];

export default async function LoginPage() {
  const session = await getSession();

  return (
    <div className="fixed inset-0 z-40 h-[100dvh] w-full overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)] bg-[var(--erp-canvas)] selection:bg-[#6d4fc4] selection:text-white">
      {/* LEFT: Bespoke Obsidian Automotive-Finance Brand Panel (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 h-full min-h-0 relative flex-col justify-between p-7 xl:p-9 bg-[#0b0f17] text-white overflow-hidden border-r border-white/[0.08]">
        {/* Architectural hairline grid + subtle logo-matched violet radial wash */}
        <div
          className="absolute inset-0 opacity-[0.045] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full bg-[#8b75d7]/18 blur-[120px] pointer-events-none" />
        <div className="absolute -bottom-32 right-0 w-[380px] h-[380px] rounded-full bg-[#6d4fc4]/12 blur-[120px] pointer-events-none" />
        <div className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-[#9d8bf0]/30 to-transparent pointer-events-none" />

        {/* Top Brand Lockup */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex flex-col items-start gap-2">
            <Image
              src="/without_background_logo.png"
              alt="Hariram Motors"
              width={600}
              height={179}
              priority
              className="h-11 w-auto max-w-[230px] object-contain drop-shadow-[0_4px_20px_rgba(139,117,215,0.28)]"
            />
            <span className="text-[10px] font-semibold uppercase tracking-[0.26em] text-slate-400">
              Dealership Accounting &amp; Inventory ERP
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.1] text-[11px] font-medium text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Surat HQ
          </span>
        </div>

        {/* Center Headline */}
        <div className="relative z-10 max-w-xl my-4 xl:my-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#8b75d7]/12 border border-[#9d8bf0]/25 text-[#c4b5fd] text-[11px] font-semibold tracking-wide mb-3 xl:mb-4">
            Internal Dealership Desk
          </div>
          <h1 className="text-3xl xl:text-[42px] font-semibold tracking-[-0.03em] leading-[1.12] text-white m-0">
            Every rupee, vehicle, and signed deal — crystal clear.
          </h1>
          <p className="text-[14px] xl:text-[15px] text-slate-400 leading-relaxed mt-3 xl:mt-4 max-w-lg">
            Built specifically for Hariram Motors to manage stock valuation, split payments, partner profit shares, Rojmel, and legally archived agreements in one fast workspace.
          </p>
        </div>

        {/* Bottom 3-Point Trust Strip */}
        <div className="relative z-10 grid grid-cols-3 gap-4 pt-4 xl:pt-5 border-t border-white/[0.08]">
          {TRUST_POINTS.map((item) => {
            const Icon = item.Icon;
            return (
              <div key={item.title} className="flex flex-col gap-2">
                <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.1] text-[#b2a3f5] flex items-center justify-center">
                  <Icon size={16} />
                </div>
                <div className="text-[13px] font-semibold text-slate-100 leading-snug">
                  {item.title}
                </div>
                <p className="text-[11.5px] text-slate-400 leading-relaxed m-0">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </aside>

      {/* RIGHT: Clean Elevated Sign-In Panel */}
      <main className="lg:col-span-6 xl:col-span-5 lg:h-full min-h-0 flex flex-col items-center p-5 sm:p-8 lg:p-6 xl:p-10 pb-[max(env(safe-area-inset-bottom,16px),24px)] lg:pb-6 lg:overflow-y-auto">
        <div className="w-full max-w-[420px] my-auto">
          {/* Mobile Brand Header */}
          <div className="lg:hidden mb-6 rounded-2xl bg-[#0b0f17] p-5 border border-white/[0.08] flex flex-col items-center text-center shadow-sm">
            <Image
              src="/without_background_logo.png"
              alt="Hariram Motors"
              width={600}
              height={179}
              priority
              className="h-9 w-auto max-w-[190px] object-contain"
            />
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400 mt-2">
              Dealership Accounting ERP
            </span>
          </div>

          <div className="surface-card rounded-2xl p-6 sm:p-7">
            <div className="mb-5">
              <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-[var(--erp-text-primary)] m-0">
                Sign in to your account
              </h2>
              <p className="text-[13px] text-[var(--erp-text-muted)] m-0 mt-1">
                Authorized Hariram Motors staff &amp; partners only.
              </p>
            </div>

            <LoginForm activeSession={session} />
          </div>

          <p className="text-center text-[11px] text-[var(--erp-text-muted)] mt-5">
            Protected session · Role-based access control · Encrypted transport
          </p>
        </div>
      </main>
    </div>
  );
}
