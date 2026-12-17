'use client';
import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { staggerContainer, fadeInUp, fadeInDown } from '@/lib/animations';
import {
  IconCar,
  IconCurrencyRupee,
  IconArrowsExchange,
  IconShieldCheck,
  IconArrowRight,
  IconBolt,
} from '@tabler/icons-react';

const SERVICES = [
  {
    href: '/catalog',
    icon: IconCar,
    badge: '150-Pt Check',
    title: 'Buy Certified Cars',
    points: ['150+ Inspected Stock', 'Verified RC & Odometer', 'Same-Day Loan Approval'],
    cta: 'Browse Catalog',
    accent: 'from-purple-500/20 to-indigo-500/10 border-purple-500/25 text-purple-600 dark:text-purple-400',
  },
  {
    href: '/sell-your-car',
    icon: IconCurrencyRupee,
    badge: '29-Min Cash',
    title: 'Sell Your Car Now',
    points: ['Free Doorstep Valuation', 'Instant Bank Transfer', 'Free RC & Aadhaar e-Sign'],
    cta: 'Sell Your Car Now',
    accent: 'from-amber-500/20 to-orange-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400',
  },
  {
    href: '/sell-your-car?mode=exchange',
    icon: IconArrowsExchange,
    badge: 'Zero Commission',
    title: 'Instant Car Exchange',
    points: ['Top Trade-In Bonus', 'Loan Closure Support', 'Same-Day Key Swap'],
    cta: 'Check Exchange Value',
    accent: 'from-cyan-500/20 to-blue-500/10 border-cyan-500/25 text-cyan-600 dark:text-cyan-400',
  },
  {
    href: '/insurance',
    icon: IconShieldCheck,
    badge: '5,000+ Garages',
    title: 'Zero-Dep Insurance',
    points: ['Instant Quote & Renewal', 'Up to 50% NCB Transfer', 'Dedicated Claim Help'],
    cta: 'Get Insurance Quote',
    accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400',
  },
];

export default function DealershipServices() {
  return (
    <section className="pt-24 md:pt-36 pb-20 relative z-10 overflow-hidden transition-colors duration-500 dark:bg-transparent">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-px bg-gradient-to-r from-transparent via-purple-500 to-transparent opacity-30 dark:opacity-50 shadow-[0_0_20px_rgba(168,85,247,0.8)] z-10" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1/2 h-20 bg-purple-600/10 dark:bg-purple-600/20 blur-[80px] z-10" />

      <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-80px' }}
          className="text-center max-w-3xl mx-auto mb-12"
        >
          <motion.div
            variants={fadeInDown}
            className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-purple-100 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/30 text-purple-600 dark:text-purple-400 text-xs font-bold uppercase tracking-widest mb-3"
          >
            <IconBolt size={14} /> Surat&apos;s Complete Car Hub
          </motion.div>
          <motion.h2
            variants={fadeInUp}
            className="text-3xl md:text-[40px] text-black dark:text-white font-bold leading-tight transition-colors"
            style={{ fontFamily: 'var(--font-outfit)' }}
          >
            Buy, Sell, Exchange &amp;{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-pink-600 dark:from-purple-400 dark:to-pink-500">
              Insure in One Place
            </span>
          </motion.h2>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SERVICES.map((svc) => {
            const Icon = svc.icon;
            return (
              <div
                key={svc.title}
                className="bg-white dark:bg-[#12121f] border border-gray-200 dark:border-white/10 rounded-2xl p-6 hover:border-purple-400 dark:hover:border-purple-500/50 shadow-lg dark:shadow-none transition-all duration-300 flex flex-col group"
              >
                <div className="flex items-center justify-between mb-5">
                  <div className={`w-12 h-12 rounded-xl bg-gradient-to-br border flex items-center justify-center group-hover:scale-110 transition-transform ${svc.accent}`}>
                    <Icon size={24} />
                  </div>
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-white/10">
                    {svc.badge}
                  </span>
                </div>

                <h3
                  className="text-xl font-bold text-black dark:text-white mb-4"
                  style={{ fontFamily: 'var(--font-outfit)' }}
                >
                  {svc.title}
                </h3>

                <ul className="space-y-2 mb-6 flex-grow">
                  {svc.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-purple-500 shrink-0" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href={svc.href}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors"
                >
                  <span>{svc.cta}</span>
                  <IconArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
