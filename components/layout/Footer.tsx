import Link from 'next/link'
import Image from 'next/image'
import { Github, Instagram, Facebook } from 'lucide-react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { NewsletterForm } from '@/components/layout/NewsletterForm'

function XLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}

function FooterHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-4 text-sm font-semibold tracking-wide text-white">
      {children}
    </h2>
  )
}

function SocialLink({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/90 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {children}
    </a>
  )
}

export function Footer() {
  return (
    <footer className="relative z-10 mt-16 overflow-hidden bg-[#9A2D00] text-white forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]">
      {/* Bespoke AIHubTools burnt-orange horizon & modern obsidian AI tower artwork */}
      <Image
        src="/footer-horizon.jpg"
        alt=""
        aria-hidden="true"
        fill
        sizes="100vw"
        quality={85}
        className="pointer-events-none select-none object-cover object-[86%_bottom] lg:object-right-bottom"
      />

      {/* Subtle left-side darkening scrim so white typography exceeds WCAG AA 4.5:1
          while keeping the right-edge modern AI tower, developer silhouette, moon, and horizon water crisp */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#7D2200]/80 via-[#8F2800]/55 to-[#8F2800]/20 lg:from-[#7D2200]/50 lg:via-[#8F2800]/22 lg:to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/25"
        aria-hidden="true"
      />

      {/* Clean airy 4-column editorial layout inside the uncluttered left ~66% sky zone,
          ending cleanly before the cantilevered AI tower silhouette on the right */}
      <div className="container-page relative z-10 pb-28 pt-14 sm:pb-36 md:pt-16 lg:pb-44 lg:pt-20">
        <div className="lg:max-w-[66%]">
          <div className="grid grid-cols-2 gap-x-7 gap-y-10 sm:grid-cols-12">
            {/* Brand + description + minimalist white socials */}
            <div className="col-span-2 sm:col-span-6 lg:col-span-4">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-white/95 p-1.5 shadow-sm">
                  <Image
                    src="/logo.png"
                    alt="AIHubTools"
                    width={36}
                    height={36}
                    className="h-full w-full object-contain"
                  />
                </span>
                <span className="font-heading text-lg font-bold tracking-tight text-white">
                  AIHubTools
                </span>
              </Link>
              <p className="mt-3.5 max-w-[240px] text-left text-sm leading-relaxed text-white/90">
                Discover AI tools, dev tools, courses and many resources for developers to level up your skills.
              </p>
              <div className="mt-4 flex items-center gap-1">
                <SocialLink href="https://github.com/yahyanaim" label="GitHub - yahyanaim">
                  <Github className="h-[18px] w-[18px]" />
                </SocialLink>
                <SocialLink href="https://x.com/yahianaim" label="X - yahianaim">
                  <XLogo className="h-[17px] w-[17px]" />
                </SocialLink>
                <SocialLink href="https://www.instagram.com/yahia_naiiiim/" label="Instagram - yahia_naiiiim">
                  <Instagram className="h-[18px] w-[18px]" />
                </SocialLink>
                <SocialLink href="https://www.facebook.com/yaaahya.naim/" label="Facebook - yaaahya.naim">
                  <Facebook className="h-[18px] w-[18px]" />
                </SocialLink>
              </div>
            </div>

            {/* Discover column */}
            <div className="col-span-1 sm:col-span-3 lg:col-span-2">
              <FooterHeading>Discover</FooterHeading>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link href="/tools" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Tools
                  </Link>
                </li>
                <li>
                  <Link href="/dev-tools" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Dev Tools
                  </Link>
                </li>
                <li>
                  <Link href="/edittools" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Editing Tools
                  </Link>
                </li>
                <li>
                  <Link href="/courses" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Courses
                  </Link>
                </li>
                <li>
                  <Link href="/offers" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Offers
                  </Link>
                </li>
              </ul>
            </div>

            {/* Community column */}
            <div className="col-span-1 sm:col-span-3 lg:col-span-2">
              <FooterHeading>Community</FooterHeading>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link href="/submit" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Submit
                  </Link>
                </li>
                <li>
                  <Link href="/find-by-goal" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Find by Goal
                  </Link>
                </li>
                <li>
                  <Link href="/about" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    About
                  </Link>
                </li>
                <li>
                  <Link href="/support" className="text-white/85 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Support
                  </Link>
                </li>
              </ul>
            </div>

            {/* Stay in the loop — sits cleanly in column 4 directly on the sky (no clunky box) */}
            <div className="col-span-2 sm:col-span-12 lg:col-span-4">
              <FooterHeading>Stay in the loop</FooterHeading>
              <p className="mb-3.5 text-left text-sm leading-relaxed text-white/85">
                Get the best new tools first. One short email, no spam.
              </p>
              <NewsletterForm variant="sunset" />
              <p className="mt-2.5 text-left text-[11px] text-white/75">
                By subscribing, you agree to receive our newsletter.
              </p>
            </div>
          </div>

          {/* Signature thin horizontal hairline + bottom credits bar (aligns right before the developer silhouette) */}
          <div className="mt-11 flex flex-col items-start justify-between gap-3 border-t border-white/30 pt-6 text-xs text-white/90 sm:flex-row sm:items-center">
            <span className="flex items-center gap-1.5">
              Made with <FacetedGlyph kind="heart" onAccent className="h-3.5 w-3.5" /> by Yahia Naim
            </span>
            <p className="text-left text-white/90">
              &copy; {new Date().getFullYear()} AI Hunt. Built for the AI community.
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}
