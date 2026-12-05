'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import styles from './GlassDock.module.css'

export interface GlassDockItem {
  href: string
  name: string
  tagline: string
  logoUrl: string
  collection: string
}

const ITEMS_PER_PAGE = 5
const ROTATION_MS = 3600

export function GlassDock({ items }: { items: GlassDockItem[] }) {
  const regionRef = useRef<HTMLElement>(null)
  const id = useId()
  const [activeIndex, setActiveIndex] = useState(0)
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(false)
  const [documentHidden, setDocumentHidden] = useState(false)
  // Safe first paint for reduced-motion users, including before hydration.
  const [reducedMotion, setReducedMotion] = useState(true)

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncMotion = () => setReducedMotion(preference.matches)
    const syncVisibility = () => setDocumentHidden(document.hidden)
    syncMotion()
    syncVisibility()
    preference.addEventListener('change', syncMotion)
    document.addEventListener('visibilitychange', syncVisibility)
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false), { threshold: 0.2 })
    if (regionRef.current) observer.observe(regionRef.current)
    return () => {
      preference.removeEventListener('change', syncMotion)
      document.removeEventListener('visibilitychange', syncVisibility)
      observer.disconnect()
    }
  }, [])

  const running = visible && !documentHidden && !reducedMotion && !paused && !hovered && !focused

  useEffect(() => {
    if (!running || items.length < 2) return
    const timer = window.setInterval(() => setActiveIndex((index) => (index + 1) % items.length), ROTATION_MS)
    return () => window.clearInterval(timer)
  }, [running, items.length])

  if (!items.length) return null

  const page = Math.floor(activeIndex / ITEMS_PER_PAGE)
  const selectedIndex = previewIndex ?? activeIndex
  const selected = items[selectedIndex] ?? items[0]!
  const pages = Array.from({ length: Math.ceil(items.length / ITEMS_PER_PAGE) }, (_, index) =>
    items.slice(index * ITEMS_PER_PAGE, (index + 1) * ITEMS_PER_PAGE)
  )

  return (
    <section
      ref={regionRef}
      aria-labelledby={`${id}-heading`}
      aria-roledescription="carousel"
      className={styles.section}
      data-running={running}
      onFocusCapture={(event) => {
        setFocused(true)
        const link = (event.target as HTMLElement).closest<HTMLElement>('[data-dock-index]')
        setPreviewIndex(link ? Number(link.dataset.dockIndex) : null)
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false)
          setPreviewIndex(null)
        }
      }}
    >
      <div className={styles.ambient} aria-hidden="true"><span /><span /></div>
      <div className={styles.eyebrow}>
        <span className={styles.community}><span />Community favorites</span>
        <button
          type="button"
          className={styles.playback}
          onClick={() => {
            setPaused((value) => !value)
            // An explicit resume request takes precedence over focus pausing.
            if (paused) { setFocused(false); setPreviewIndex(null) }
          }}
          aria-label={paused ? 'Resume automatic rotation' : 'Pause automatic rotation'}
          aria-pressed={paused}
          hidden={reducedMotion}
        >
          {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        </button>
      </div>

      <h2 id={`${id}-heading`} className={styles.heading}>Your next great find.</h2>
      <p className={styles.intro}>A little inspiration for what you build next.</p>

      <div className={styles.spotlight} aria-live={running ? 'off' : 'polite'} aria-atomic="true">
        <div key={selected.href} className={styles.spotlightCopy}>
          <span className={styles.collection}>{selected.collection}</span>
          <h3 className={styles.name}>{selected.name}</h3>
          <p className={styles.tagline}>{selected.tagline}</p>
        </div>
      </div>

      <div
        className={styles.shelf}
        onPointerEnter={(event) => { if (event.pointerType !== 'touch') setHovered(true) }}
        onPointerLeave={() => { setHovered(false); if (!focused) setPreviewIndex(null) }}
        onPointerMove={(event) => {
          if (event.pointerType === 'touch' || reducedMotion) return
          const rect = event.currentTarget.getBoundingClientRect()
          event.currentTarget.style.setProperty('--dock-light-x', `${event.clientX - rect.left}px`)
        }}
      >
        <span className={styles.reflection} aria-hidden="true" />
        {pages.map((group, groupIndex) => (
          <div
            key={groupIndex}
            id={`${id}-group-${groupIndex}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`Tools ${groupIndex * ITEMS_PER_PAGE + 1} to ${Math.min((groupIndex + 1) * ITEMS_PER_PAGE, items.length)} of ${items.length}`}
            hidden={groupIndex !== page}
            className={styles.group}
          >
            {group.map((item, index) => {
              const itemIndex = groupIndex * ITEMS_PER_PAGE + index
              const active = selectedIndex === itemIndex
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  className={styles.item}
                  data-active={active}
                  data-dock-index={itemIndex}
                  aria-label={`${item.name} — ${item.collection}`}
                  onPointerEnter={(event) => { if (event.pointerType !== 'touch') setPreviewIndex(itemIndex) }}
                  onPointerLeave={() => { if (!focused) setPreviewIndex(null) }}
                >
                  <span className={styles.iconLift}>
                    <span className={styles.icon}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- original favicons, no image optimizer or catalog client payload */}
                      <img
                        src={item.logoUrl}
                        alt=""
                        width={48}
                        height={48}
                        loading="lazy"
                        decoding="async"
                        onError={(event) => { event.currentTarget.hidden = true }}
                      />
                      <span className={styles.initial} aria-hidden="true">{item.name.slice(0, 1)}</span>
                    </span>
                  </span>
                  <span className={styles.itemName}>{item.name}</span>
                  <span className={styles.indicator} aria-hidden="true"><span key={`${activeIndex}-${active}`} /></span>
                </Link>
              )
            })}
          </div>
        ))}
      </div>

      <div className={styles.footer}>
        <nav aria-label="Explore tool collections" className={styles.collections}>
          <Link href="/tools" prefetch={false}>AI tools</Link><span aria-hidden="true">·</span><Link href="/dev-tools" prefetch={false}>Developer tools</Link>
        </nav>
        {pages.length > 1 && (
          <div className={styles.pages} role="group" aria-label="Choose a group of tools">
            {pages.map((_, index) => (
              <button
                key={index}
                type="button"
                className={styles.page}
                aria-label={`Show tool group ${index + 1} of ${pages.length}`}
                aria-pressed={index === page}
                aria-controls={`${id}-group-${index}`}
                onClick={() => { setActiveIndex(index * ITEMS_PER_PAGE); setPreviewIndex(null) }}
              ><span /></button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
