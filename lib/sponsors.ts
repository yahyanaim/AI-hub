export type SponsorPackageId = 'launch_bundle' | 'featured_pin' | 'spotlight' | 'custom'

export type SponsorPlacement = 'homepage' | 'tools' | 'dev-tools' | 'courses'

export type SponsorInquiryStatus = 'new' | 'replied' | 'active' | 'archived'

export interface PublicSponsorSlot {
  id: string
  brandName: string
  tagline: string
  logoUrl: string
  targetUrl: string
  ctaLabel: string
  promoCode?: string
  badgeLabel?: string
  placement: SponsorPlacement
  categoryFilter?: string
  expiresAt: string | null
}

export interface SponsorSlot extends PublicSponsorSlot {
  active: boolean
  clicks: number
  createdAt: string
  updatedAt: string
}

export interface SponsorInquiry {
  id: string
  name: string
  email: string
  productUrl: string
  packageId: SponsorPackageId
  notes: string
  status: SponsorInquiryStatus
  createdAt: string
  updatedAt: string
}

export const SPONSOR_PACKAGE_META: Record<
  SponsorPackageId,
  { id: SponsorPackageId; label: string; price: string; period: string; summary: string }
> = {
  spotlight: {
    id: 'spotlight',
    label: 'Weekly / Newsletter Spotlight',
    price: '$79',
    period: '/ week or issue',
    summary: 'Dedicated Newsletter top callout or 7-day Featured Partner placement.',
  },
  launch_bundle: {
    id: 'launch_bundle',
    label: 'Launch Bundle',
    price: '$199',
    period: '/ month',
    summary: '30-day Category #1 Pin + 7-day Homepage Feature + 1 Newsletter Top Slot + Click Report.',
  },
  featured_pin: {
    id: 'featured_pin',
    label: 'Category #1 Pin',
    price: '$129',
    period: '/ month',
    summary: 'Top #1 native Partner card inside /tools, /dev-tools, or /courses with UTM tracking.',
  },
  custom: {
    id: 'custom',
    label: 'Custom / Scholarship',
    price: 'Custom',
    period: 'bespoke',
    summary: 'Multi-month partnerships, cloud credits, or student certification scholarships.',
  },
}

export const SPONSOR_PLACEMENT_LABELS: Record<SponsorPlacement, string> = {
  homepage: 'Homepage Bento Feature',
  tools: 'AI Tools (/tools)',
  'dev-tools': 'Dev Tools (/dev-tools)',
  courses: 'Courses (/courses)',
}
