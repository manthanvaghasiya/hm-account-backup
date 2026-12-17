'use client';

import Link from 'next/link';
import { IconBolt, IconClock, IconShieldCheck, IconArrowRight, IconCash, IconFileCheck } from '@tabler/icons-react';

const STEPS = [
  {
    step: '01',
    icon: IconClock,
    title: '60-Sec Car Details',
    subtitle: 'Share model, year & photos online',
    color: 'text-purple-400 bg-purple-500/15 border-purple-500/30',
  },
  {
    step: '02',
    icon: IconFileCheck,
    title: 'Free Doorstep Check',
    subtitle: 'Instant fair valuation in Surat',
    color: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
  },
  {
    step: '03',
    icon: IconCash,
    title: '29-Min Instant Pay',
    subtitle: 'Same-day bank transfer & RTO NOC',
    color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
  },
];

export default function SellYourCarCtaBanner() {
  return (
    <section className="relative py-12 md:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      <div className="relative overflow-hidden rounded-3xl border border-purple-500/25 bg-gradient-to-br from-[#120d1d] via-[#0c0a14] to-[#14101c] p-6 sm:p-10 shadow-2xl">
        {/* Ambient Glows */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-amber-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-purple-600/20 blur-3xl" />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Headline & Metric Pills */}
          <div className="lg:col-span-5 space-y-5">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold uppercase tracking-wider">
              <IconBolt size={14} />
              Sell Your Car Now · Surat
            </div>

            <h2 className="font-['Outfit'] text-3xl sm:text-4xl font-extrabold text-white leading-tight">
              Get Top Price &amp; Paid in{' '}
              <span className="bg-gradient-to-r from-amber-400 to-orange-400 bg-clip-text text-transparent">
                29 Minutes
              </span>
            </h2>

            <div className="flex flex-wrap gap-2.5 text-xs font-medium text-gray-300">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10">
                <IconShieldCheck size={15} className="text-emerald-400" /> Zero Commission
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10">
                <IconFileCheck size={15} className="text-purple-400" /> Digital Aadhaar e-Sign RC
              </span>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <Link
                href="/sell-your-car"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white font-['Outfit'] font-bold text-base shadow-lg shadow-amber-500/25 transition-all hover:scale-[1.02]"
              >
                Sell Your Car Now
                <IconArrowRight size={18} />
              </Link>
              <Link
                href="/insurance"
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 text-white font-['Outfit'] font-semibold text-sm transition-all"
              >
                Get Insurance Quote
              </Link>
            </div>
          </div>

          {/* Right 3 Graphic Step Cards */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="relative rounded-2xl bg-white/[0.04] border border-white/10 p-5 hover:border-purple-500/40 transition-all group"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${item.color}`}>
                      <Icon size={22} />
                    </div>
                    <span className="font-['Outfit'] text-2xl font-extrabold text-white/15 group-hover:text-white/30 transition-colors">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="font-['Outfit'] font-bold text-white text-base mb-1">
                    {item.title}
                  </h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    {item.subtitle}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
