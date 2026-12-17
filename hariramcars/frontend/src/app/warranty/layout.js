export const metadata = {
  title: 'Extended Used Car Warranty in Surat | Hariram Motors',
  description:
    'Drive worry-free in Surat with Hariram Gold Extended Warranty. Comprehensive engine, transmission, electrical & AC coverage for certified second-hand cars.',
  keywords: [
    'used car warranty Surat',
    'second hand car warranty Gujarat',
    'Hariram Motors Gold warranty',
    'certified pre-owned car protection Surat',
  ],
  alternates: { canonical: 'https://www.hariramcars.com/warranty' },
  openGraph: {
    title: 'Extended Used Car Warranty in Surat | Hariram Motors',
    description:
      'Comprehensive engine, gearbox, electrical & roadside coverage for pre-owned cars in Surat with cashless workshop support.',
    url: 'https://www.hariramcars.com/warranty',
    type: 'website',
    locale: 'en_IN',
    images: [
      {
        url: '/logo-512.jpg',
        alt: 'Hariram Motors Extended Warranty Surat',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Extended Used Car Warranty in Surat | Hariram Motors',
    description:
      'Drive worry-free in Surat with Hariram Gold Extended Warranty for certified used cars.',
    images: ['/logo-512.jpg'],
  },
};

export default function WarrantyLayout({ children }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: 'Extended Used Car Warranty - Hariram Motors Surat',
        description:
          'Extended mechanical & electrical protection plans for certified pre-owned cars at Hariram Motors, Surat.',
        url: 'https://www.hariramcars.com/warranty',
      },
      {
        '@type': 'Service',
        serviceType: 'Extended Vehicle Warranty',
        name: 'Hariram Gold Pre-Owned Car Warranty',
        description:
          'Coverage for engine, transmission, AC, electricals & roadside assistance across network workshops in Surat & Gujarat.',
        provider: {
          '@type': 'AutoDealer',
          name: 'Hariram Motors',
          telephone: '+919898558222',
          address: {
            '@type': 'PostalAddress',
            streetAddress: 'Simada Canal, BRTS Rd, near Setubandh Hills',
            addressLocality: 'Surat',
            addressRegion: 'Gujarat',
            postalCode: '395006',
            addressCountry: 'IN',
          },
        },
        areaServed: {
          '@type': 'City',
          name: 'Surat',
        },
      },
    ],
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
