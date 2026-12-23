import prisma from '@/lib/prisma';
import Image from 'next/image';
import { CarFront, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/ui';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Available Cars - Hariram Motors',
  description: 'Browse our curated collection of used cars at Hariram Motors.',
};

export default async function StorePage() {
  const cars = await prisma.vehicle.findMany({
    where: { status: 'IN_STOCK' },
    select: {
      id: true,
      make: true,
      model: true,
      registration: true,
      salePrice: true,
      isLegacy: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  return (
    <div className="min-h-screen bg-[var(--erp-canvas)] text-[var(--erp-text-primary)] w-full overflow-y-auto">
      {/* Public Brand Header */}
      <header className="bg-[#0b0f17] border-b border-white/[0.08] sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <Image
              src="/without_background_logo.png"
              alt="Hariram Motors"
              width={600}
              height={179}
              priority
              className="h-8 w-auto max-w-[165px] object-contain"
            />
          </div>
          <div className="flex gap-3 items-center">
            <a
              href="https://wa.me/?text=Hello%20Hariram%20Motors%2C%20I%20would%20like%20to%20inquire%20about%20your%20available%20inventory."
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              <MessageCircle size={15} />
              WhatsApp Us
            </a>
            <Link
              href="/login"
              className="h-9 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-semibold transition-colors inline-flex items-center"
            >
              Staff Login
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14 text-center">
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--erp-accent-soft)] border border-[var(--erp-accent-border)] text-[var(--erp-accent)] text-[11px] font-semibold mb-4">
          Live Showroom Stock
        </span>
        <h1 className="text-3xl md:text-5xl font-semibold tracking-[-0.03em] text-[var(--erp-text-primary)] m-0">
          Curated Pre-Owned Vehicles
        </h1>
        <p className="text-[var(--erp-text-muted)] text-sm md:text-base max-w-xl mx-auto mt-3 leading-relaxed">
          Hand-picked inventory from Hariram Motors, Surat. Transparent pricing and verified documentation.
        </p>
      </div>

      {/* Car Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        {cars.length === 0 ? (
          <EmptyState
            icon={CarFront}
            title="No cars available right now"
            description="Check back soon as we regularly update our showroom inventory."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {cars.map((car) => (
              <div
                key={car.id}
                className="surface-card rounded-2xl overflow-hidden hover:border-[var(--erp-accent-border)] hover:-translate-y-[2px] transition-all duration-200 group flex flex-col"
              >
                <div className="aspect-video bg-[var(--erp-surface-subtle)] flex items-center justify-center relative border-b border-[var(--erp-border)]">
                  <CarFront
                    size={44}
                    className="text-[var(--erp-text-muted)] opacity-45 group-hover:scale-105 group-hover:text-[var(--erp-accent)] transition-all duration-300"
                  />
                  {car.isLegacy && (
                    <span className="absolute top-3 left-3 bg-[var(--erp-surface)] text-[var(--erp-text-primary)] border border-[var(--erp-border)] text-[10px] font-semibold px-2.5 py-0.5 rounded-full uppercase">
                      Legacy Stock
                    </span>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <h3 className="text-base font-semibold text-[var(--erp-text-primary)] m-0 truncate">
                    {car.make} {car.model}
                  </h3>
                  <span className="num text-[11px] font-semibold uppercase text-[var(--erp-text-secondary)] mt-1.5 bg-[var(--erp-surface-subtle)] w-fit px-2 py-0.5 rounded border border-[var(--erp-border)]">
                    {car.registration || 'UNREGISTERED'}
                  </span>

                  <div className="mt-auto pt-4 mt-4 border-t border-[var(--erp-border)] flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[var(--erp-text-muted)] font-semibold block">
                        Asking Price
                      </span>
                      <div className="num font-bold text-lg text-[var(--erp-text-primary)]">
                        {car.salePrice
                          ? `₹${Number(car.salePrice).toLocaleString('en-IN')}`
                          : 'Ask for Price'}
                      </div>
                    </div>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Hello Hariram Motors, I am interested in the ${car.make} ${car.model} (${car.registration || 'In Stock'}). Is it still available?`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 rounded-xl bg-[var(--erp-success-soft)] text-[var(--erp-success)] border border-[var(--erp-success-border)] hover:bg-[#059669] hover:text-white transition-colors inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
                    >
                      <MessageCircle size={14} />
                      Inquire
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
