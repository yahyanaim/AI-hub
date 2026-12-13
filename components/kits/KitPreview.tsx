import { SocialLogo } from './social-media/SocialLogo'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES } from '@/lib/kits/catalog'
import type { Kit } from '@/lib/kits/types'
import styles from './kits.module.css'

// Lightweight illustrations of the tool categories, rendered without remote assets.
export function KitPreview({ kit }: { kit: Kit }) {
  const category = KIT_CATEGORIES.find((c) => c.slug === kit.category)!
  return (
    <div className={styles.preview} aria-hidden="true">
      <div className={styles.previewWindow}>
        <div className="mb-3 flex items-center gap-1 border-b border-border pb-2">
          <i className="h-1 w-1 rounded-full bg-brand-orange" />
          <i className="h-1 w-1 rounded-full bg-muted-foreground/30" />
          <i className="h-1 w-1 rounded-full bg-muted-foreground/30" />
          <span className="ml-auto text-[8px] text-muted-foreground">{kit.name}</span>
        </div>
        {kit.engine === 'social-media' ? (
          <div className="flex h-16 items-center justify-center gap-3">
            <SocialLogo slug={kit.slug} size={36} />
            <FacetedGlyph kind="bar-chart" size={26} />
          </div>
        ) : ['images', 'social'].includes(kit.category) ? (
          <svg viewBox="0 0 220 70" className="h-16 w-full rounded text-brand-orange" fill="none">
            <rect width="220" height="70" rx="4" fill="currentColor" opacity=".08" />
            <circle cx="160" cy="22" r="11" fill="currentColor" opacity=".4" />
            <path d="M0 70 60 16 107 59 142 35 220 70" fill="currentColor" opacity=".5" />
            <path d="M0 70 89 40 130 70" fill="currentColor" opacity=".7" />
          </svg>
        ) : ['pdf', 'business'].includes(kit.category) ? (
          <div className="flex gap-3">
            <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded border border-brand-orange/20 bg-brand-orange/5 text-brand-orange">
              <FacetedGlyph kind="file" size={24} />
            </div>
            <div className="flex-1 space-y-2 pt-1">
              {[80, 100, 65, 90].map((width, i) => (
                <div
                  key={i}
                  className="h-1 rounded bg-muted-foreground/20"
                  style={{ width: `${width}%` }}
                />
              ))}
            </div>
          </div>
        ) : ['data', 'developer', 'text'].includes(kit.category) ? (
          <div className="font-mono text-[9px] leading-5 text-muted-foreground">
            <span className="text-brand-orange">
              {kit.category === 'text' ? '# Your next idea' : '{ "workspace": "local",'}
            </span>
            <br />
            {kit.category === 'text'
              ? 'A little space to get things done.'
              : '  "tools": ["format", "create"],'}
            <br />
            {kit.category === 'text' ? 'Write. Edit. Make it yours.' : '  "ready": true }'}
          </div>
        ) : kit.category === 'design' ? (
          <div className="flex h-16 items-center justify-center gap-2">
            {['#172033', '#f97316', '#fdba74', '#ffedd5', '#e2e8f0'].map((color) => (
              <span
                key={color}
                className="h-12 flex-1 rounded-md"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        ) : kit.category === 'media' ? (
          <div className="flex h-16 items-center justify-center gap-1 text-brand-orange">
            {[12, 24, 42, 28, 50, 60, 35, 45, 22, 48, 32, 16, 30, 12].map((height, i) => (
              <span
                key={i}
                className="w-1.5 rounded-full bg-current opacity-60"
                style={{ height }}
              />
            ))}
          </div>
        ) : (
          <div className="flex h-16 items-center justify-center gap-5 text-brand-orange">
            <FacetedGlyph kind={category.icon} size={37} />
            <div className="space-y-2">
              <span className="block h-1.5 w-20 rounded bg-muted-foreground/20" />
              <span className="block h-1.5 w-14 rounded bg-brand-orange/30" />
              <span className="block h-1.5 w-16 rounded bg-muted-foreground/20" />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
