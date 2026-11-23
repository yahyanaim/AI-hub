import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

// Founder booking: photo + Calendly link
const CALENDLY_URL = 'https://calendly.com/yahyanaim2001/30min'
// Direct email consultation: opens the mail app with a pre-written subject
const CONSULT_EMAIL = 'yahyanaim2001@gmail.com'
const CONSULT_SUBJECT = 'Consultation request: AI / Business / Orientation'
const CONSULT_MAILTO = `mailto:${CONSULT_EMAIL}?subject=${encodeURIComponent(CONSULT_SUBJECT)}&body=${encodeURIComponent('Hi Yahia,\n\nI would like a consultation about:\n\n')}`
const FOUNDER_PHOTO_URL: string | null =
  'https://avatars.githubusercontent.com/u/57252787?v=4'

export const HOME_FAQS = [
  {
    q: 'What is AI Hunt?',
    a: 'AI Hunt is a free, community-driven directory to discover AI tools, developer tools, open-source repos, coding courses, and offers. It is built Morocco-first, for developers and students in Morocco and worldwide.',
  },
  {
    q: 'Is AI Hunt free to use?',
    a: 'Yes, 100% free. No ads, no tracking, no data collection. You can browse tools, courses, and offers without an account.',
  },
  {
    q: 'How are tools ranked?',
    a: 'Tools are ranked by community upvotes, bookmarks, and curation. The most upvoted AI tools, dev tools, and repos surface in Today\u2019s top tools and trending sections.',
  },
  {
    q: 'How do I submit a tool or resource?',
    a: 'Go to the Submit page, fill in the name, URL, category, and description. New submissions are reviewed by the community before going live.',
  },
  {
    q: 'What will I find for n8n and automation?',
    a: 'A dedicated automation focus: n8n workflows, AI agents, and no-code platforms to automate tasks and build job-ready freelancing skills.',
  },
  {
    q: 'Are the courses good for beginners?',
    a: 'Yes. Courses cover fullstack, backend, frontend, AI engineering, Python, and prompt engineering, from beginner to advanced, with roadmaps and durations.',
  },
  {
    q: 'How can I support AI Hunt?',
    a: 'Share the platform with a friend, upvote your favorite tools, or donate via the Support page to keep it free and independent.',
  },
]

export function FaqSection() {
  return (
    <section aria-label="Frequently asked questions" className="mt-8 py-6">
      <div className="liquid-glass-sidebar rounded-3xl p-6 sm:p-8">
      <div className="grid items-stretch gap-8 lg:grid-cols-5">
        {/* Left: heading + book-a-call card */}
        <div className="flex flex-col lg:col-span-2">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <span className="inline-block size-1.5 rounded-full bg-brand-orange" />
            FAQs
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Frequently Asked Questions
          </h2>

          <div id="booking" className="liquid-glass-card mt-6 flex flex-col items-center rounded-2xl p-6 text-center">
            {FOUNDER_PHOTO_URL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={FOUNDER_PHOTO_URL}
                alt="Founder"
                className="size-28 rounded-full object-cover ring-2 ring-white/70 shadow-md dark:ring-white/15"
              />
            ) : (
              <span className="flex size-28 items-center justify-center rounded-full bg-brand-orange/10 text-brand-orange">
                <FacetedGlyph kind="user" className="size-12" />
              </span>
            )}
            <h3 className="mt-4 text-xl font-bold text-foreground">
              Book a 30 min call
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              If you have any questions, just book a 30-minute call with us
              before subscribing.
            </p>
            <a
              href={CALENDLY_URL}
              target="_blank"
              rel="noreferrer"
              className="btn-primary mt-5 flex w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold active:scale-[0.98]"
            >
              <FacetedGlyph kind="calendar" onAccent className="size-4" />
              Book a Call
            </a>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              After you book, we&apos;ll contact you to arrange the payment.
              Once you pay, send us the payment proof (a screenshot of your
              transaction receipt) on WhatsApp to continue the process.
            </p>
          </div>

          <div className="liquid-glass-card mt-6 flex flex-1 flex-col items-center justify-center rounded-2xl p-6 text-center">
            <h3 className="text-xl font-bold text-foreground">
              Need a consultation?
            </h3>
            <a
              href={CONSULT_MAILTO}
              className="liquid-glass-chip group/email mt-5 flex w-full items-center justify-center gap-2 rounded-full border-brand-orange/40 px-5 py-2.5 text-sm font-semibold text-brand-orange transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-orange hover:!bg-brand-orange hover:!bg-none hover:text-white hover:shadow-[0_10px_24px_-8px_rgba(255,107,0,0.55)] active:scale-[0.98]"
            >
              <FacetedGlyph kind="mail" className="size-4 group-hover/email:hidden" />
              <FacetedGlyph kind="mail" onAccent className="hidden size-4 group-hover/email:block" />
              Email Me
            </a>
          </div>
        </div>

        {/* Right: accordion */}
        <div className="grid content-start gap-4 lg:col-span-3">
          {HOME_FAQS.map((faq) => (
            <details
              key={faq.q}
              className="liquid-glass-card group rounded-2xl px-6 py-5 transition-all open:border-brand-orange/45 sm:px-7 sm:py-6"
            >
              <summary className="cursor-pointer list-none text-[15px] font-semibold text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
                <span className="flex items-center justify-between gap-4">
                  {faq.q}
                  <span className="liquid-glass-control flex size-7 shrink-0 items-center justify-center rounded-full border-brand-orange/30 text-base font-normal text-brand-orange transition-transform group-open:rotate-45">
                    <FacetedGlyph kind="plus" className="size-3" />
                  </span>
                </span>
              </summary>
              <p className="mt-3 pr-10 text-sm leading-relaxed text-muted-foreground">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </div>
      </div>
    </section>
  )
}
