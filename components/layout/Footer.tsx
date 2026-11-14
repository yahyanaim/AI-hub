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
    <div className="mb-4 text-sm font-bold text-white">
      {children}
    </div>
  )
}

function SocialLink({ href, label, chipClass, children }: { href: string; label: string; chipClass: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={`flex h-9 w-9 items-center justify-center rounded-full text-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:brightness-110 ${chipClass}`}
    >
      {children}
    </a>
  )
}

export function Footer() {
  return (
    <footer className="relative z-10 mt-12 bg-brand-navy text-slate-300">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-orange/70 to-transparent" />
      <div className="container-page py-12">
        <div className="grid grid-cols-2 gap-8 lg:grid-cols-12">
          <div className="col-span-2 lg:col-span-4">
            <div className="flex items-center gap-2">
              <span className="flex h-16 w-16 items-center justify-center overflow-hidden bg-transparent">
                <Image src="/logo.png" alt="AI Hunt" width={60} height={60} className="h-full w-full object-contain" />
              </span>
            </div>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-slate-400">
              Discover AI tools, dev tools, courses and many resources for developers to level up your skills.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <SocialLink href="https://github.com/yahyanaim" label="GitHub - yahyanaim" chipClass="bg-[#24292f]">
                <Github className="h-4 w-4" />
              </SocialLink>
              <SocialLink href="https://x.com/yahianaim" label="X - yahianaim" chipClass="bg-black dark:bg-white dark:text-black">
                <XLogo className="h-4 w-4" />
              </SocialLink>
              <SocialLink href="https://www.instagram.com/yahia_naiiiim/" label="Instagram - yahia_naiiiim" chipClass="bg-gradient-to-tr from-[#FEDA75] via-[#D62976] to-[#962FBF]">
                <Instagram className="h-4 w-4" />
              </SocialLink>
              <SocialLink href="https://www.facebook.com/yaaahya.naim/" label="Facebook - yaaahya.naim" chipClass="bg-[#1877F2]">
                <Facebook className="h-4 w-4" />
              </SocialLink>
            </div>
          </div>

          <div className="lg:col-span-2">
            <FooterHeading>Discover</FooterHeading>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/tools" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Tools</Link></li>
              <li><Link href="/dev-tools" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Dev Tools</Link></li>
              <li><Link href="/edittools" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Editing Tools</Link></li>
              <li><Link href="/courses" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Courses</Link></li>
              <li><Link href="/offers" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Offers</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-2">
            <FooterHeading>Community</FooterHeading>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/submit" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Submit</Link></li>
              <li><Link href="/find-by-goal" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Find by Goal</Link></li>
              <li><Link href="/about" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">About</Link></li>
              <li><Link href="/support" className="text-slate-400 transition-all hover:pl-1 hover:text-brand-orange">Support</Link></li>
            </ul>
          </div>

          <div className="col-span-2 lg:col-span-4">
            <FooterHeading>Stay in the loop</FooterHeading>
            <p className="mb-4 text-sm text-slate-400">Get the best new tools first. One short email, no spam.</p>
            <NewsletterForm dark />
            <p className="mt-3 text-xs text-slate-500">
              By subscribing, you agree to receive our newsletter.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row">
          <p className="text-xs text-slate-500">
            &copy; {new Date().getFullYear()} AI Hunt. Built for the AI community.
          </p>
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            Made with <FacetedGlyph kind="heart" className="h-3 w-3" /> by Yahia Naim
          </span>
        </div>
      </div>
    </footer>
  )
}
