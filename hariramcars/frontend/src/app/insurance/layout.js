export const metadata = {
  title: 'Best Car Insurance in Surat | Hariram Motors',
  description: 'Get the best comprehensive and third-party car insurance quotes in Surat. Zero depreciation cover, cashless repairs at 5000+ garages. Instant policy issuance!',
  keywords: 'car insurance surat, best car insurance policy, zero depreciation car insurance, cashless garage repair surat, third party car insurance, comprehensive car insurance',
  alternates: { canonical: 'https://www.hariramcars.com/insurance' },
  openGraph: {
    title: 'Best Car Insurance in Surat | Hariram Motors',
    description: 'Get the best comprehensive and third-party car insurance quotes in Surat. Zero depreciation cover, cashless repairs at 5000+ garages.',
    url: 'https://www.hariramcars.com/insurance',
    type: 'website',
    images: [{
      url: '/logo-512.jpg',
      alt: 'Best Car Insurance in Surat',
    }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Best Car Insurance in Surat | Hariram Motors',
    description: 'Get the best comprehensive and third-party car insurance quotes in Surat. Zero depreciation cover, cashless repairs at 5000+ garages.',
    images: ['/logo-512.jpg'],
  },
};

export default function InsuranceLayout({ children }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "name": "Car Insurance & Renewal - Hariram Motors Surat",
        "description": "Get the best comprehensive and third-party car insurance quotes in Surat. Zero depreciation cover, cashless repairs at 5000+ garages. Instant policy issuance!",
        "url": "https://www.hariramcars.com/insurance"
      },
      {
        "@type": "Service",
        "serviceType": "Car Insurance & Policy Renewal",
        "name": "Instant Car Insurance Quote & Renewal in Surat",
        "description": "Zero-depreciation, comprehensive, and third-party motor insurance with cashless garage network and instant policy issuance via Hariram Motors, Surat.",
        "provider": {
          "@type": "InsuranceAgency",
          "name": "Hariram Motors Insurance Desk",
          "image": "https://www.hariramcars.com/without_background_logo.png",
          "telephone": "+919898558222",
          "address": {
            "@type": "PostalAddress",
            "streetAddress": "Simada Canal, BRTS Rd, near Setubandh Hills",
            "addressLocality": "Surat",
            "addressRegion": "Gujarat",
            "postalCode": "395006",
            "addressCountry": "IN"
          }
        },
        "areaServed": {
          "@type": "City",
          "name": "Surat"
        }
      },
      {
        "@type": "FAQPage",
        "mainEntity": [
          {
            "@type": "Question",
            "name": "How quickly can I renew my car insurance through Hariram Motors in Surat?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Once you submit your vehicle number and mobile number on our Insurance Quote form, our Surat desk shares transparent multi-insurer quotes within minutes and issues your digital policy copy the same day."
            }
          },
          {
            "@type": "Question",
            "name": "Can I renew an expired car insurance policy or transfer my No Claim Bonus (NCB)?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Yes. Hariram Motors supports seamless policy renewals for both active and recently expired policies, plus full NCB protection up to 50% when switching or upgrading vehicles."
            }
          },
          {
            "@type": "Question",
            "name": "What cover options are included in Hariram Motors car insurance quotes?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "We offer Comprehensive, Zero Depreciation (Bumper-to-Bumper), Engine & Gearbox Protection, Roadside Assistance (24x7), Return-to-Invoice, and Third-Party liability covers with cashless repairs across 5,000+ network garages."
            }
          }
        ]
      }
    ]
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
