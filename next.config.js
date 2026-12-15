/** @type {import('next').NextConfig} */
const { hosts: IMAGE_HOSTS } = require('./lib/image-hosts.json');

const isProd = process.env.NODE_ENV === 'production';

const APP_CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"} https://va.vercel-scripts.com https://www.googletagmanager.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https://va.vercel-scripts.com https://vitals.vercel-insights.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://challenges.cloudflare.com",
  "frame-src 'self' https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

// Kits and the scoped LaTeX editor policies allow WebAssembly; other pages retain APP_CSP.
const KITS_CSP = APP_CSP
  .replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
  .replace(/connect-src [^;]+/, "connect-src 'self' https:")
  .replace("frame-src 'self'", "frame-src 'self' blob:") + "; media-src 'self' blob:";

// The editor loads a matched TeX runtime only when the user compiles a document.
const LATEX_CSP = APP_CSP
  .replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");

const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  webpack(config) {
    // LibPDF exposes optional cloud-signing adapters. Kits use local PDF
    // operations only, so do not bundle Google Cloud SDKs into the browser.
    config.resolve.alias['@google-cloud/kms'] = false;
    config.resolve.alias['@google-cloud/secret-manager'] = false;
    return config;
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
  },
  images: {
    remotePatterns: IMAGE_HOSTS.map((hostname) => ({
      protocol: 'https',
      hostname,
    })),
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 2678400, // 31 days to minimize Vercel Image Optimization transformations
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/((?!kits(?:/|$)).*)',
        headers: [{ key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }],
      },
      {
        source: '/kits/:path*',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), display-capture=(self)' },
          { key: 'Content-Security-Policy', value: KITS_CSP },
        ],
      },
      { source: '/latex-assets/:path*', headers: [{ key: 'Content-Security-Policy', value: LATEX_CSP }, { key: 'Cache-Control', value: isProd ? 'public, max-age=31536000, immutable' : 'no-store' }] },
      { source: '/craft-assets/:app/index.html', headers: [{ key: 'Content-Security-Policy', value: KITS_CSP }, { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }] },
      { source: '/craft-assets/:path*', headers: [{ key: 'Content-Security-Policy', value: KITS_CSP }, { key: 'Cache-Control', value: isProd ? 'public, max-age=31536000, immutable' : 'no-store' }] },
      {
        // OCR Studio engine modules and its service worker: same policy as Kits (WebAssembly, HTTPS model fetches).
        source: '/ocr-studio/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: KITS_CSP },
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
      {
        source: '/ocr-studio/sw.js',
        headers: [{ key: 'Service-Worker-Allowed', value: '/kits/pdf/ocr-studio' }],
      },
      {
        source: '/kits-assets/:path*',
        headers: [{ key: 'Content-Security-Policy', value: KITS_CSP }, { key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
      {
        // Enforced app-wide CSP; routes that return their own strict sandbox CSP
        // (/p/*, /api/portfolio/raw, receipt preview) are excluded to avoid dual CSP headers.
        source: '/((?!p/|latex-assets/|craft-assets/|kits(?:/|$)|kits-assets/|ocr-studio/|api/portfolio/raw|api/admin/cv-credit-requests/receipt).*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: APP_CSP,
          },
        ],
      },
      {
        // The 108 raw /skills/*.md documents are third-party markdown served
        // verbatim — belt-and-braces noindex at the HTTP layer in addition to
        // the robots.txt Disallow (see SEO_GEO_AUDIT.md §6.5b).
        source: '/skills/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        // No crawler directives needed on /api/ responses — they are already
        // Disallow:ed in robots.txt — but an explicit header is more robust.
        source: '/api/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        // Long-lived browser/CDN caching for static fonts & versioned icons.
        source: '/(fonts|icons)/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        // 7-day cache + 30-day SWR for local logos, illustrations, and banners.
        source: '/(logos|illustrations|patterns)/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
        ],
      },
      {
        source: '/(footer-horizon\\.jpg|logo\\.png|datacamp-donates-logo\\.png|og\\.png|og-hero\\.png|og-hero-v2\\.png)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
        ],
      },
    ]
  },
  async redirects() {
    return [
      { source: '/devtool', destination: '/dev-tools', permanent: true },
      { source: '/devtool/:path*', destination: '/dev-tools/:path*', permanent: true },
      // Shareable shortcut: /booking jumps to the booking card on the homepage.
      { source: '/booking', destination: '/#booking', permanent: true },
      // NOTE: legacy one-segment redirects (/tools/<slug> → /tools/<category>/<slug>,
      // /categories/<cat>, etc.) are intentionally NOT declared here.
      // next.config redirects cannot do dynamic slug→category lookups; they are
      // served as real 308s by middleware.ts from lib/legacy-redirects.json
      // (generated prebuild by scripts/gen-legacy-redirects.mjs).
    ]
  },
};

module.exports = nextConfig;
