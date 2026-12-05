import Link from 'next/link'
import { getTopTools } from '@/lib/server/index-tools'
import { getTopDevTools } from '@/lib/server/index-dev-tools'
import styles from './PartnersMarquee.module.css'

interface MarqueeItem {
  href: string
  name: string
  logoUrl: string
}

const aiTools: MarqueeItem[] = getTopTools(10).map((t) => ({
  href: `/tools/${t.category}/${t.slug}`,
  name: t.name,
  logoUrl: t.slug === 'claude' ? '/logos/claude.svg' : t.logoUrl,
}))

const devTools: MarqueeItem[] = getTopDevTools(10).map((t) => ({
  href: `/dev-tools/${t.category}/${t.slug}`,
  name: t.name,
  logoUrl: t.slug === 'github' ? '/logos/github.svg' : t.logoUrl,
}))

function LogoRow({ items, reverse = false }: { items: MarqueeItem[]; reverse?: boolean }) {
  return (
    <div className={styles.row}>
      <div className={`${styles.track} ${reverse ? styles.reverse : ''}`}>
        {[false, true].map((duplicate) => (
          <div key={String(duplicate)} className={`${styles.group} ${duplicate ? styles.duplicate : ''}`} aria-hidden={duplicate || undefined}>
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-label={item.name}
                tabIndex={duplicate ? -1 : undefined}
                className={styles.logo}
              >
                <span className={`liquid-glass-card ${styles.icon}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- small original favicons, no image optimizer */}
                  <img src={item.logoUrl} alt="" width={40} height={40} loading="lazy" decoding="async" />
                </span>
                <span className={styles.name}>{item.name}</span>
              </Link>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function PartnersMarquee() {
  return (
    <section id="featured-tools-carousel" aria-label="Featured tools" className={styles.section}>
      <LogoRow items={aiTools} />
      <LogoRow items={devTools} reverse />
    </section>
  )
}
