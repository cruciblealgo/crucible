import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { ClientProviders } from "@/components/providers/ClientProviders";
import { CANONICAL_BASE_URL } from "@/lib/canonical-url";
import "lenis/dist/lenis.css";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(CANONICAL_BASE_URL),
  title: {
    template: '%s | Crucible Algorithmic Trading',
    default: 'Crucible | Describe a Trade. Forge the Strategy.',
  },
  description:
    'Build, backtest, and rebalance US & India equity strategies in plain English or via Remote MCP & CLI. 100% non-custodial BYOK broker execution.',
  keywords: [
    'plain english algorithmic trading',
    'cash equity strategy builder',
    'ETF backtesting platform',
    'systematic portfolio rebalancing',
    'remote MCP trading server',
    'Claude algorithmic trading MCP',
    'NSE BSE cash equity backtesting',
    'NYSE NASDAQ algorithmic trading',
    'white-box quant strategy studio',
    'non-custodial broker integration',
  ],
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || 'd_qO2L5hE6WwN9QyGZ1zJ8_vX3uA4rT7sP0mB2cK5oE',
    yandex: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico' },
    ],
    shortcut: '/favicon.ico',
    apple: '/apple-icon.png',
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Crucible',
  },
  openGraph: {
    title: 'Crucible | Trade & Rebalance in Plain English',
    description:
      'Automate your swing trades and portfolio rebalancing in plain English. Build rule-based systematic strategies for Cash Equities, ETFs, and Demat portfolios with zero AUM fees.',
    url: 'https://www.cruciblealgo.com',
    siteName: 'Crucible',
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible - Trade & Rebalance in Plain English',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Crucible | Trade & Rebalance in Plain English',
    description:
      'Automate your swing trades and portfolio rebalancing in plain English. Build rule-based systematic strategies for Cash Equities, ETFs, and Demat portfolios with zero AUM fees.',
    site: '@cruciblealgo',
    creator: '@cruciblealgo',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible - Trade & Rebalance in Plain English',
      },
    ],
  },
  category: 'finance',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f1f5f9' },
    { media: '(prefers-color-scheme: dark)', color: '#08080A' },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetBrainsMono.variable} h-full overflow-x-clip antialiased font-sans`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var KEY = 'crucible_theme_v3';
                  // Clean up legacy v2 key if present to prevent stale dark overrides
                  if (localStorage.getItem('crucible_theme_v2')) {
                    localStorage.removeItem('crucible_theme_v2');
                  }
                  var saved = localStorage.getItem(KEY);
                  var mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

                  function applyTheme(theme) {
                    var isDark = theme === 'dark' || ((!theme || theme === 'system') && mql && mql.matches);
                    var root = document.documentElement;
                    if (isDark) {
                      root.classList.remove('light');
                      root.classList.add('dark');
                      root.style.colorScheme = 'dark';
                    } else {
                      root.classList.remove('dark');
                      root.classList.add('light');
                      root.style.colorScheme = 'light';
                    }
                  }

                  applyTheme(saved);

                  if (mql && mql.addEventListener) {
                    mql.addEventListener('change', function(e) {
                      var currentSaved = localStorage.getItem(KEY);
                      if (!currentSaved || currentSaved === 'system') {
                        applyTheme('system');
                      }
                    });
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'Organization',
                  '@id': 'https://www.cruciblealgo.com/#organization',
                  name: 'Crucible Technologies Private Limited',
                  legalName: 'Crucible Technologies Private Limited',
                  url: 'https://www.cruciblealgo.com',
                  logo: 'https://www.cruciblealgo.com/icon.png',
                  founder: {
                    '@type': 'Person',
                    name: 'Priyankit Raj',
                    jobTitle: 'Founder & CEO',
                  },
                  sameAs: [
                    'https://twitter.com/cruciblealgo',
                    'https://linkedin.com/company/cruciblealgo',
                    'https://github.com/cruciblealgo',
                  ],
                  contactPoint: {
                    '@type': 'ContactPoint',
                    contactType: 'Customer Support',
                    email: 'support@cruciblealgo.com',
                    availableLanguage: ['English', 'Hindi'],
                  },
                },
                {
                  '@type': 'WebSite',
                  '@id': 'https://www.cruciblealgo.com/#website',
                  url: 'https://www.cruciblealgo.com',
                  name: 'Crucible',
                  description:
                    'Build and research rule-based strategies and portfolio rebalancing workflows in plain English for Cash Equities, ETFs, and Demat portfolios.',
                  publisher: {
                    '@id': 'https://www.cruciblealgo.com/#organization',
                  },
                  potentialAction: {
                    '@type': 'SearchAction',
                    target: {
                      '@type': 'EntryPoint',
                      urlTemplate: 'https://www.cruciblealgo.com/strategies?search={search_term_string}',
                    },
                    'query-input': 'required name=search_term_string',
                  },
                },
                {
                  '@type': 'SiteNavigationElement',
                  name: 'Strategy Studio',
                  url: 'https://www.cruciblealgo.com/builder',
                  description:
                    'Write and inspect algorithmic strategy and portfolio rules in plain English.',
                },
                {
                  '@type': 'SiteNavigationElement',
                  name: 'MCP Connector',
                  url: 'https://www.cruciblealgo.com/mcp',
                  description:
                    'Connect Claude, ChatGPT, Gemini, Cursor, and Antigravity to Crucible via Streamable HTTP MCP.',
                },
                {
                  '@type': 'SiteNavigationElement',
                  name: 'Portfolio Desk',
                  url: 'https://www.cruciblealgo.com/portfolio',
                  description:
                    'Build and rebalance NSE cash-equity and ETF baskets with live instrument weights.',
                },
                {
                  '@type': 'SiteNavigationElement',
                  name: 'Strategy Directory',
                  url: 'https://www.cruciblealgo.com/strategies',
                  description:
                    'Public directory of strategy specifications with inspectable execution trees and configurable cost assumptions.',
                },
                {
                  '@type': 'SiteNavigationElement',
                  name: 'Supported Brokers',
                  url: 'https://www.cruciblealgo.com/brokers',
                  description:
                    'Connect Zerodha, Dhan, and Alpaca.',
                },
                {
                  '@type': 'SiteNavigationElement',
                  name: 'About & Compliance',
                  url: 'https://www.cruciblealgo.com/about',
                  description:
                    'About Crucible Technologies: quantitative strategy software, broker integrations, and regulatory-risk disclosures.',
                },
              ],
            }),
          }}
        />
      </head>
      <body className="bg-[var(--qp-bg)] text-[var(--qp-text)] min-h-full flex flex-col overflow-x-clip transition-colors duration-200">
        <ClientProviders>
          {children}
        </ClientProviders>
      </body>
    </html>
  );
}
