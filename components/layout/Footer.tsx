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
    <h2 className="mb-3 text-sm font-semibold tracking-wide text-white">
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

// Pixel-exact vertical sky & horizon gradient sampled from the left edge of
// /footer-horizon.jpg (1376x768, horizon at 68%) so the artwork melts seamlessly
// across any viewport width without ever stretching or cropping vertically.
const FOOTER_HORIZON_GRADIENT =
  'linear-gradient(180deg, #bb4200 0%, #d35400 15%, #e76700 30%, #fc7e00 45%, #ff9300 55%, #ffaf38 66%, #f99524 68%, #f37d0e 80%, #e56d08 90%, #dd6409 100%)'

export function Footer() {
  return (
    <footer
      className="relative z-10 mt-12 overflow-hidden bg-[#d35400] text-white md:min-h-[370px] lg:min-h-[400px] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]"
      style={{ backgroundImage: FOOTER_HORIZON_GRADIENT }}
    >
      {/* Desktop/tablet backdrop: renders the full uncropped 1376x768 LEGO horizon
          at natural aspect ratio (h-full w-auto) anchored flush right, with a
          soft left-edge mask into the pixel-matched orange sky & water gradient. */}
      <div
        className="pointer-events-none absolute inset-0 hidden select-none md:block"
        aria-hidden="true"
      >
        <div
          className="absolute inset-y-0 right-0 flex h-full justify-end"
          style={{
            WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 14%, black 100%)',
            maskImage: 'linear-gradient(to right, transparent 0%, black 14%, black 100%)',
          }}
        >
          <Image
            src="/footer-horizon.jpg"
            alt=""
            width={1376}
            height={768}
            sizes="(max-width: 767px) 1px, 750px"
            quality={82}
            loading="lazy"
            className="h-full w-auto max-w-none object-contain"
          />
        </div>
      </div>

      {/* Subtle upper-left readability wash so white text stays crisp without muddying the orange */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#8f2900]/35 via-[#a63400]/15 to-transparent"
        aria-hidden="true"
      />

      {/* Editorial 3-column layout in the uncluttered left sky zone */}
      <div className="container-page relative z-10 pb-6 pt-9 md:pb-14 md:pt-10 lg:pb-16 lg:pt-11">
        <div className="lg:max-w-[58%]">
          <div className="grid grid-cols-2 gap-x-8 gap-y-7 sm:grid-cols-12">
            {/* Brand + tagline + spacious Subscribe input + minimalist white socials */}
            <div className="col-span-2 sm:col-span-6 lg:col-span-6">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-white/95 p-1 shadow-sm">
                  <Image
                    src="/logo.png"
                    alt="AIHubTools"
                    width={32}
                    height={32}
                    className="h-full w-full object-contain"
                  />
                </span>
                <span className="font-heading text-lg font-bold tracking-tight text-white">
                  AIHubTools
                </span>
              </Link>

              <p className="mt-2.5 max-w-sm text-left text-xs leading-relaxed text-white/95 sm:text-sm">
                Discover AI tools, dev tools, courses and many resources for developers to level up your skills.
              </p>

              <div className="mt-3.5 max-w-md">
                <p className="mb-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-white/90">
                  Stay in the loop, one short email, no spam
                </p>
                <NewsletterForm variant="sunset" />
              </div>

              <div className="mt-3.5 flex items-center gap-1">
                <SocialLink href="https://github.com/yahyanaim" label="GitHub - yahyanaim">
                  <Github className="h-[17px] w-[17px]" />
                </SocialLink>
                <SocialLink href="https://x.com/yahianaim" label="X - yahianaim">
                  <XLogo className="h-4 w-4" />
                </SocialLink>
                <SocialLink href="https://www.instagram.com/yahia_naiiiim/" label="Instagram - yahia_naiiiim">
                  <Instagram className="h-[17px] w-[17px]" />
                </SocialLink>
                <SocialLink href="https://www.facebook.com/yaaahya.naim/" label="Facebook - yaaahya.naim">
                  <Facebook className="h-[17px] w-[17px]" />
                </SocialLink>
              </div>
            </div>

            {/* Discover column */}
            <div className="col-span-1 sm:col-span-3 lg:col-span-3">
              <FooterHeading>Discover</FooterHeading>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link href="/tools" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    AI Tools
                  </Link>
                </li>
                <li>
                  <Link href="/dev-tools" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Dev Tools
                  </Link>
                </li>
                <li>
                  <Link href="/edittools" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Editing Tools
                  </Link>
                </li>
                <li>
                  <Link href="/kits" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Kits
                  </Link>
                </li>
                <li>
                  <Link href="/courses" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Courses
                  </Link>
                </li>
                <li>
                  <Link href="/offers" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Offers
                  </Link>
                </li>
              </ul>
            </div>

            {/* Community column */}
            <div className="col-span-1 sm:col-span-3 lg:col-span-3">
              <FooterHeading>Community</FooterHeading>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link href="/submit" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Submit
                  </Link>
                </li>
                <li>
                  <Link href="/chat" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    AI Career Advisor
                  </Link>
                </li>
                <li>
                  <Link href="/find-by-goal" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Find by Goal
                  </Link>
                </li>
                <li>
                  <Link href="/about" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    About
                  </Link>
                </li>
                <li>
                  <Link href="/support" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Support
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Signature thin horizontal hairline + credits row */}
          <div className="mt-6 flex flex-col items-start justify-between gap-2 border-t border-white/35 pt-4 text-xs text-white/95 sm:flex-row sm:items-center">
            <span className="flex items-center gap-1.5">
              Made with <FacetedGlyph kind="heart" onAccent className="h-3.5 w-3.5" /> by Yahia Naim
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-left text-white/95">
              <Link href="/privacy" className="hover:underline">
                Privacy
              </Link>
              <Link href="/terms" className="hover:underline">
                Terms
              </Link>
              <span>&copy; {new Date().getFullYear()} AIHubTools. Built for the AI community.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile full-width panoramic footer illustration: displays the entire
          uncropped LEGO scene cleanly at the bottom without awkward zooming */}
      <div className="relative z-10 w-full md:hidden" aria-hidden="true">
        <div
          className="w-full"
          style={{
            WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 18%, black 100%)',
            maskImage: 'linear-gradient(to bottom, transparent 0%, black 18%, black 100%)',
          }}
        >
          <Image
            src="/footer-horizon.jpg"
            alt=""
            width={1376}
            height={768}
            sizes="100vw"
            quality={85}
            className="block h-auto w-full"
          />
        </div>
      </div>
    </footer>
  )
}
