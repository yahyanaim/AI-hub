import type { Metadata } from 'next'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'

const baseUrl = SITE_URL
const LAST_UPDATED = 'November 26, 2026'

export const metadata: Metadata = {
  title: { absolute: 'Privacy Policy — AIHubTools' },
  description:
    'How AIHubTools collects, protects, and lets you manage or permanently delete your account data, profile media, and learning roadmaps.',
  openGraph: {
    title: 'Privacy Policy — AIHubTools',
    description:
      'Learn how AIHubTools handles accounts, security, transactional emails, and permanent account deletion.',
    url: `${baseUrl}/privacy`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'AIHubTools Privacy Policy' }],
  },
  alternates: { canonical: `${baseUrl}/privacy` },
}

const SECTIONS = [
  {
    id: 'overview',
    title: '1. Who We Are',
    paragraphs: [
      'AIHubTools (aihubtools.ma) is an educational technology and AI discovery platform founded by Yahia Naim. We respect your privacy and collect only the data strictly needed to power your account, personalized learning tools, and platform security.',
      'This Privacy Policy applies to all AIHubTools web pages, the AI Career Advisor, Interactive Learning Calendars, Portfolio Studio, and Mentoring & Certification Scholarship programs.',
    ],
  },
  {
    id: 'data-collected',
    title: '2. Information We Collect',
    bullets: [
      'Account Credentials: When you create an account, we store your @username, display name, email address, email verification status, and a salted scrypt cryptographic hash of your password. We never store plain-text passwords.',
      'Profile & Portfolio Details: Optional information you choose to add—such as your bio, role, location, social links, compressed profile avatar, and generated portfolios.',
      'Learning & Workspace Data: Your saved bookmarks, upvotes, AI Career Advisor learning calendars, session progress, and mentoring scholarship applications.',
      'CV & Career Advisor Inputs: Text or PDF resumes you upload to the AI Career Advisor are parsed in-session solely to generate your ATS review or roadmap and are not sold or shared with advertisers.',
      'Security & Fair-Use Metadata: HttpOnly signed session cookies, rate-limiting counters, and Cloudflare Turnstile anti-abuse signals to prevent automated spam and protect platform availability.',
    ],
  },
  {
    id: 'processors',
    title: '3. Infrastructure & Service Providers',
    paragraphs: [
      'We rely on trusted, security-audited infrastructure providers solely to operate AIHubTools:',
    ],
    bullets: [
      'Upstash Redis: Stores account records, profile details, learning roadmaps, session revocation timestamps, and fair-use quotas.',
      'Cloudinary: Hosts compressed WebP profile avatars and published user portfolio pages.',
      'Resend: Delivers strictly transactional emails—email verification OTPs, password reset codes, calendar schedule exports, and mentoring updates. We enforce strict per-user monthly email limits and never send third-party marketing spam.',
      'Cloudflare & Vercel: Provide edge hosting, TLS encryption in transit, and bot protection.',
    ],
  },
  {
    id: 'cookies',
    title: '4. Cookies & Local Storage',
    paragraphs: [
      'We use essential HttpOnly, SameSite=Lax cookies to keep you securely signed in across devices, plus browser localStorage for theme preferences (light/dark mode) and interface state. We do not use invasive cross-site ad tracking pixels.',
    ],
  },
  {
    id: 'rights',
    title: '5. Your Rights & Permanent Account Deletion',
    paragraphs: [
      'In line with Morocco Law 09-08 (CNDP) and GDPR privacy principles, you remain in full control of your personal information at all times:',
    ],
    bullets: [
      'Edit or Update: Update your display name, @username, email address, avatar, bio, or links anytime from Profile → Edit Profile & Settings.',
      'Delete Your Account Instantly: You can permanently delete your account directly from Profile → Edit Profile & Settings → Danger Zone (Delete Account) after confirming your password.',
      'What Deletion Removes: Deleting your account immediately revokes all active sessions and purges your account credentials, email claim, profile record, generated portfolios, OTP codes, and quota counters.',
    ],
  },
  {
    id: 'contact',
    title: '6. Contact & Privacy Requests',
    paragraphs: [
      'If you have questions about this Privacy Policy, need help with a data request, or want to report a security concern, email us directly at yahyanaim2001@gmail.com.',
    ],
  },
] as const

export default function PrivacyPolicyPage() {
  return (
    <>
      <script
        id="schema-privacy"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Privacy Policy — AIHubTools',
            url: `${baseUrl}/privacy`,
            dateModified: '2026-11-26',
          }),
        }}
      />

      <div className="container-page py-8 sm:py-12">
        <div className="mx-auto max-w-3xl">
          <div className="mb-6">
            <Link
              href="/"
              className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
            >
              <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
              Back to AIHubTools
            </Link>
          </div>

          <header className="liquid-glass-card rounded-3xl p-6 sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-orange/30 bg-brand-orange/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
              <FacetedGlyph kind="key" className="h-3.5 w-3.5" />
              Legal &amp; Privacy
            </div>
            <h1 className="mt-3 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Privacy Policy
            </h1>
            <p className="mt-3 text-left text-sm leading-relaxed text-muted-foreground sm:text-base">
              Transparency about what AIHubTools collects, how we secure your data, and how you can
              manage or permanently delete your account at any time.
            </p>
            <p className="mt-4 text-left text-xs font-medium text-muted-foreground">
              Last updated: <span className="text-foreground">{LAST_UPDATED}</span>
            </p>
          </header>

          <div className="mt-6 space-y-4">
            {SECTIONS.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="liquid-glass-card rounded-2xl p-5 sm:p-6"
              >
                <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
                  {section.title}
                </h2>
                {'paragraphs' in section &&
                  section.paragraphs.map((p, idx) => (
                    <p
                      key={idx}
                      className="mt-2.5 text-left text-sm leading-relaxed text-muted-foreground"
                    >
                      {p}
                    </p>
                  ))}
                {'bullets' in section && (
                  <ul className="mt-3 space-y-2 pl-5 text-left text-sm leading-relaxed text-muted-foreground list-disc">
                    {section.bullets.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-muted/30 px-5 py-4 text-xs text-muted-foreground">
            <span>Looking for platform usage rules?</span>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/terms"
                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Read Terms of Service
                <FacetedGlyph kind="arrow" className="h-3 w-3" />
              </Link>
              <a
                href="mailto:yahyanaim2001@gmail.com?subject=AIHubTools%20Privacy%20Support"
                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                Contact Support
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
