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
    <footer className="relative z-10 mt-16 min-h-[540px] overflow-hidden bg-[#DC4300] text-white lg:min-h-[600px] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]">
      {/* Panoramic vibrant AIHubTools orange horizon & modern obsidian-navy AI monolith */}
      <Image
        src="/footer-horizon.jpg"
        alt=""
        aria-hidden="true"
        fill
        sizes="100vw"
        quality={85}
        className="pointer-events-none select-none object-cover object-[86%_bottom] lg:object-right-bottom"
      />

      {/* Light contrast wash at the upper text region (keeps the orange vibrant, never muddy) */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#A82C00]/35 via-transparent to-transparent lg:from-[#A82C00]/25"
        aria-hidden="true"
      />

      {/* Spacious 3-column editorial layout in the uncluttered left ~66% sky zone,
          leaving the right-side AI tower + silhouette and bottom shimmering orange sea wide open */}
      <div className="container-page relative z-10 pb-36 pt-14 sm:pb-44 md:pt-16 lg:pb-52 lg:pt-20">
        <div className="lg:max-w-[65%]">
          <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-12">
            {/* Brand + tagline + spacious Subscribe input + minimalist white socials */}
            <div className="col-span-2 sm:col-span-6 lg:col-span-6">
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
                <span className="font-heading text-xl font-bold tracking-tight text-white">
                  AIHubTools
                </span>
              </Link>

              <p className="mt-3.5 max-w-sm text-left text-sm leading-relaxed text-white/95">
                Discover AI tools, dev tools, courses and many resources for developers to level up your skills.
              </p>

              {/* Spacious Subscribe field naturally integrated under the brand block */}
              <div className="mt-5 max-w-sm">
                <p className="mb-2 text-left text-xs font-semibold uppercase tracking-wider text-white/90">
                  Stay in the loop — one short email, no spam
                </p>
                <NewsletterForm variant="sunset" />
              </div>

              <div className="mt-5 flex items-center gap-1.5">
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

            {/* Discover column — generous width so every link stays on a single clean line */}
            <div className="col-span-1 sm:col-span-3 lg:col-span-3">
              <FooterHeading>Discover</FooterHeading>
              <ul className="space-y-3 text-sm">
                <li>
                  <Link href="/tools" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Tools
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
              <ul className="space-y-3 text-sm">
                <li>
                  <Link href="/submit" className="text-white/90 transition-all hover:pl-1 hover:text-white focus-visible:outline-none focus-visible:underline">
                    Submit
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
              </ul>
            </div>
          </div>

          {/* Signature thin horizontal white hairline + credits row, stopping cleanly before the silhouette */}
          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/35 pt-6 text-xs text-white/95 sm:flex-row sm:items-center">
            <span className="flex items-center gap-1.5">
              Made with <FacetedGlyph kind="heart" onAccent className="h-3.5 w-3.5" /> by Yahia Naim
            </span>
            <p className="text-left text-white/95">
              &copy; {new Date().getFullYear()} AI Hunt. Built for the AI community.
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}
