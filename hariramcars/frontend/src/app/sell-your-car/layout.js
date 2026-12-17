export const metadata = {
  title: 'Sell your car in just 29 Minutes in Surat | Hariram Motors',
  description: 'Sell your car in just 29 minutes! Hariram Motors offers the best market price for second-hand motors in Surat with instant payment and zero paperwork.',
  keywords: 'sell car surat, second hand car buyers, used car valuation, instant payment car sale, sell car in 29 minutes, hariram motors',
  alternates: { canonical: 'https://www.hariramcars.com/sell-your-car' },
  openGraph: {
    title: 'Sell your car in just 29 Minutes in Surat | Hariram Motors',
    description: 'Sell your car in just 29 minutes! Hariram Motors offers the best market price for second-hand motors in Surat with instant payment and zero paperwork.',
    url: 'https://www.hariramcars.com/sell-your-car',
    type: 'website',
    images: [{
      url: '/logo-512.jpg',
      alt: 'Sell your car in just 29 Minutes',
    }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sell your car in just 29 Minutes in Surat | Hariram Motors',
    description: 'Sell your car in just 29 minutes! Hariram Motors offers the best market price for second-hand motors in Surat with instant payment and zero paperwork.',
    images: ['/logo-512.jpg'],
  },
};

export default function SellYourCarLayout({ children }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "name": "Sell Your Car in 29 Minutes - Hariram Motors Surat",
        "description": "Sell your car in just 29 minutes! Hariram Motors offers the best market price for second-hand motors in Surat with instant payment and zero paperwork.",
        "url": "https://www.hariramcars.com/sell-your-car"
      },
      {
        "@type": "Service",
        "serviceType": "Used Car Valuation & Instant Buying",
        "name": "29-Minute Instant Car Buying Service",
        "description": "Direct used car buying in Surat with free inspection, instant bank transfer within 29 minutes, and paperless digital RC & Aadhaar e-Sign documentation.",
        "provider": {
          "@type": "AutoDealer",
          "name": "Hariram Motors",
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
          "@type": "State",
          "name": "Gujarat"
        }
      },
      {
        "@type": "FAQPage",
        "mainEntity": [
          {
            "@type": "Question",
            "name": "How fast does Hariram Motors pay when I sell my car in Surat?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "After final vehicle verification at our Surat showroom or doorstep inspection, Hariram Motors completes instant bank payout and digital documentation in as little as 29 minutes."
            }
          },
          {
            "@type": "Question",
            "name": "What documents are needed to sell my second-hand car to Hariram Motors?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "You only need your original RC Book, valid insurance copy, PAN/Aadhaar ID for quick digital Aadhaar OTP verification, and car keys. We handle RTO Form 29/30 and ownership transfer."
            }
          },
          {
            "@type": "Question",
            "name": "Does Hariram Motors charge any commission or inspection fee?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "No. Vehicle valuation and doorstep inspection across Surat are 100% free with zero hidden brokerage or commission fees."
            }
          },
          {
            "@type": "Question",
            "name": "Can I sell a car with an active loan (hypothecation) in Surat?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Yes. Hariram Motors helps settle active auto loans directly with your bank/financier, handles NOC clearance, and transfers the remaining balance immediately to your account."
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
