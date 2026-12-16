import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    '/api/**/*': ['./data/demo_cache/**/*', './docs/schemas/strategies/**/*', './data/india-research-evidence/**/*'],
    '/**/*': ['./data/demo_cache/**/*', './docs/schemas/strategies/**/*', './data/india-research-evidence/**/*'],
  },
  outputFileTracingExcludes: {
    '/**/*': [
      'data/market_tracker/**',
      'data/india_wealth/**',
      'data/india_wealth_v3/**',
      'data/india_wealth_v4/**',
      'data/upstox_backtest_cache/**',
      'data/furnace_dapt_corpus.jsonl',
      'data/test_sample.jsonl',
      '.gstack/**',
      '.agents/**',
      'tools/**',
      'pilot/**',
      'backend/**',
      'frontend/**',
      'services/**',
      'tests/**',
      'mcpb/**',
      'dist/**',
      'scratch/**',
      'docs/superpowers/**',
      'docs/plans/**',
      'node_modules/playwright/**',
      'node_modules/@playwright/**',
      'node_modules/playwright-core/**',
      'node_modules/esbuild/**',
      'node_modules/typescript/**',
    ],
  },
  env: {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      "https://dkuvetdvliqxgfunxrux.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
    NEXT_PUBLIC_POSTHOG_KEY:
      process.env.NEXT_PUBLIC_POSTHOG_KEY || "",
    NEXT_PUBLIC_POSTHOG_HOST:
      process.env.NEXT_PUBLIC_POSTHOG_HOST || "/ingest",
  },
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: "/llms.txt",
        headers: [
          { key: "Content-Type", value: "text/plain; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600, s-maxage=3600" },
        ],
      },
      {
        source: "/llms-full.txt",
        headers: [
          { key: "Content-Type", value: "text/plain; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600, s-maxage=3600" },
        ],
      },
      {
        source: "/.well-known/:path*",
        headers: [
          { key: "Content-Type", value: "application/json; charset=utf-8" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://www.googletagmanager.com https://us-assets.i.posthog.com https://us.i.posthog.com",
              "worker-src 'self' blob:",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com",
              "img-src 'self' data: https: blob:",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cruciblealgo.com https://www.cruciblealgo.com https://api.razorpay.com https://checkout.razorpay.com https://openrouter.ai https://us.i.posthog.com https://us.posthog.com https://us-assets.i.posthog.com",
              "frame-src https://challenges.cloudflare.com https://checkout.razorpay.com",
              "frame-ancestors 'none'",
              "upgrade-insecure-requests",
            ].join("; "),
          },
        ],
      },
      ...[
        "/api/:path*",
        "/login",
        "/login/:path*",
        "/forgot-password",
        "/forgot-password/:path*",
        "/reset-password",
        "/reset-password/:path*",
        "/verify-email",
        "/verify-email/:path*",
        "/settings",
        "/settings/:path*",
        "/admin",
        "/admin/:path*",
        "/checkout",
        "/checkout/:path*",
        "/oauth-connect",
        "/oauth-connect/:path*",
        "/dashboard",
        "/dashboard/:path*",
        "/terminal",
        "/terminal/:path*",
        "/chart",
        "/chart/:path*",
        "/billing",
        "/billing/:path*",
        "/more",
        "/more/:path*",
      ].map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
  },
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/studio",
        destination: "/builder",
        permanent: true,
      },
      {
        source: "/bots",
        destination: "/deployments",
        permanent: true,
      },
      {
        source: "/vs/composer",
        destination: "/compare/crucible-vs-composer",
        permanent: true,
      },
      {
        source: "/vs/quantconnect",
        destination: "/compare/crucible-vs-quantconnect",
        permanent: true,
      },
      {
        source: "/vs/tactfolio",
        destination: "/compare/crucible-vs-tactfolio",
        permanent: true,
      },
    ];
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        os: false,
        crypto: false,
        stream: false,
        http: false,
        https: false,
        net: false,
        tls: false,
        child_process: false,
      };
    }
    return config;
  },
  turbopack: {
    // Accept Turbopack defaults — webpack config above is for production builds only
  },
};

export default nextConfig;
