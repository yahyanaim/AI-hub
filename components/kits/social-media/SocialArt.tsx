import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { SocialSlug } from '@/lib/kits/social-media/catalog'
import { SocialLogo } from './SocialLogo'
import { tools } from './presentation'
import styles from './social.module.css'

export function SocialArt({ slug }: { slug?: SocialSlug }) {
  const icon = slug && tools[slug][1]
  return (
    <div aria-hidden="true" className={slug ? styles.art : styles.directoryArt}>
      <svg className={styles.ribbons} viewBox="0 0 520 280" fill="none" preserveAspectRatio="none">
        {Array.from({ length: 19 }, (_, i) => (
          <path
            key={i}
            d={`M -8 ${204 + i * 4} C 132 ${312 - i * 5} 183 ${47 - i * 4} 315 ${104 + i * 4} S 464 ${187 - i * 8} 530 ${20 + i * 5}`}
            stroke="currentColor"
            strokeWidth={i === 0 || i === 18 ? 1.5 : 0.7}
          />
        ))}
      </svg>
      <div className={styles.constellation}>
        <span className={styles.satellite}>
          {icon ? (
            <FacetedGlyph kind={icon} size={29} />
          ) : (
            <SocialLogo slug="reddit-search" size={36} />
          )}
        </span>
        <span className={styles.brand}>
          <SocialLogo slug={slug ?? 'youtube-video-search'} size={76} />
        </span>
        <span className={styles.satellite}>
          {icon ? (
            <FacetedGlyph
              kind={icon === 'message' || icon === 'file' ? 'heart' : 'message'}
              size={23}
            />
          ) : (
            <SocialLogo slug="tiktok-video-search" size={31} />
          )}
        </span>
      </div>
    </div>
  )
}
