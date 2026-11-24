import Link from 'next/link'
import { getTopTools } from '@/lib/server/index-tools'
import { getTopDevTools } from '@/lib/server/index-dev-tools'

interface MarqueeItem {
  href: string
  name: string
  logoUrl: string
}

const ROW_ONE: MarqueeItem[] = getTopTools(10).map((t) => ({
  href: `/tools/${t.category}/${t.slug}`,
  name: t.name,
  logoUrl: t.logoUrl,
}))

const ROW_TWO: MarqueeItem[] = getTopDevTools(10).map((t) => ({
  href: `/dev-tools/${t.category}/${t.slug}`,
  name: t.name,
  logoUrl: t.logoUrl,
}))

function LogoRow({ items, reverse = false }: { items: MarqueeItem[]; reverse?: boolean }) {
  const loop = [...items, ...items, ...items, ...items]
  return (
    <div className="group relative overflow-hidden" role="region" aria-roledescription="carousel" aria-label="Top tools">
      <div className="overflow-hidden">
        <div className={`flex w-max motion-reduce:animate-none group-hover:[animation-play-state:paused] ${reverse ? 'animate-marquee-reverse' : 'animate-marquee'}`}>
          {loop.map((item, i) => (
            <div key={`${item.href}-${i}`} role="group" aria-roledescription="slide" className="shrink-0 grow-0 px-3">
              <Link
                href={item.href}
                aria-hidden={i >= items.length}
                tabIndex={i >= items.length ? -1 : undefined}
                title={item.name}
                className="flex shrink-0 items-center gap-2 opacity-90 grayscale-0 drop-shadow-xl transition duration-300 hover:opacity-100"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- tiny remote favicons in a decorative marquee */}
                <img src={item.logoUrl} alt={`${item.name} logo`} width={32} height={32} loading="lazy" decoding="async" className="h-8 w-8 shrink-0 object-contain" />
                <span className="whitespace-nowrap text-sm font-semibold text-foreground">{item.name}</span>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function PartnersMarquee() {
  return (
    <section aria-label="Top tools and perks" className="cv-below-fold-sm relative mt-2 py-8">
      <div className="mx-auto max-w-6xl space-y-14 [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
        <LogoRow items={ROW_ONE} />
        <LogoRow items={ROW_TWO} reverse />
      </div>
    </section>
  )
}
