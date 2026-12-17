export const metadata = {
  title: 'About Hariram Motors | Best Used Car Dealer in Surat',
  description: 'Learn about Hariram Motors (Hariram Cars) in Simada & Varachha, Surat — trusted since 2020 with 3,600+ happy families, 150-point inspection, instant car buying, and RTO & loan support.',
  keywords: [
    'Hariram Motors Surat',
    'about Hariram Cars',
    'best second hand car dealer Surat',
    'certified pre-owned cars Simada BRTS Road',
    'used car showroom Varachha Surat',
  ],
  alternates: { canonical: 'https://www.hariramcars.com/about' },
  openGraph: {
    title: 'About Hariram Motors | Trusted Car Dealer in Surat',
    description: 'Surat\'s trusted pre-owned car dealer since 2020 — 3,600+ happy customers, 150-point inspection, and complete RC & loan documentation.',
    url: 'https://www.hariramcars.com/about',
    type: 'website',
    locale: 'en_IN',
    siteName: 'Hariram Motors',
    images: [{
      url: '/logo-512.jpg',
      alt: 'About Hariram Motors Surat',
    }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About Hariram Motors | Trusted Car Dealer in Surat',
    description: 'Trusted pre-owned car dealership in Surat since 2020 — 3,600+ cars delivered with 150-point inspection.',
    images: ['/logo-512.jpg'],
  },
};

export default function AboutLayout({ children }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: 'About Hariram Motors Surat',
    url: 'https://www.hariramcars.com/about',
    mainEntity: {
      '@type': 'AutoDealer',
      name: 'Hariram Motors',
      telephone: '+919898558222',
      email: 'hariramcars@gmail.com',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Simada to, Canal, BRTS Rd, near Setubandh Hills',
        addressLocality: 'Surat',
        addressRegion: 'Gujarat',
        postalCode: '395006',
        addressCountry: 'IN',
      },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {children}
    </>
  );
}
