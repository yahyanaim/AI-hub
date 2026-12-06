import 'server-only'
import { isRedisConfigured, redisCommand } from '@/lib/server/redis'

export type VoucherDropState = 'disabled' | 'preview' | 'live'

export interface VoucherDropConfig {
  id: string
  title: string
  subtitle: string
  trackTag: string
  value: string
  unit: string
  badge: string
  state: VoucherDropState
  applyUrl?: string
  logoUrl?: string
  updatedAt?: string
}

export const DEFAULT_VOUCHER_DROPS: VoucherDropConfig[] = [
  {
    id: 'englishcamp-early-access',
    title: 'EnglishCamp Early Access',
    subtitle: 'Pre-inscription open · 20 invitations sent per day per batch',
    trackTag: 'EnglishCamp · Early Adopters',
    value: '20/Day',
    unit: 'Batch',
    badge: 'Live · Open',
    state: 'live',
    applyUrl: '/mentoring/englishcamp/early-access',
    logoUrl: '/logos/englishcamp.png',
  },
  {
    id: 'upcoming-cisco',
    title: 'Cisco Voucher',
    subtitle: 'Upcoming certification exam scholarship · Opening soon',
    trackTag: 'Cisco · Networking & Cyber',
    value: '100%',
    unit: 'Exam',
    badge: 'Upcoming',
    state: 'preview',
  },
  {
    id: 'upcoming-azure',
    title: 'Microsoft Azure Voucher',
    subtitle: 'Cloud & AI Fundamentals · Opening soon',
    trackTag: 'Microsoft · Cloud & AI',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
    state: 'disabled',
  },
  {
    id: 'upcoming-aws',
    title: 'AWS Cloud Voucher',
    subtitle: 'Cloud Practitioner & Solutions · Opening soon',
    trackTag: 'AWS · Cloud Architecture',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
    state: 'disabled',
  },
  {
    id: 'upcoming-gcp',
    title: 'Google Cloud Voucher',
    subtitle: 'Data & Generative AI Track · Opening soon',
    trackTag: 'Google Cloud · AI & Data',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
    state: 'disabled',
  },
  {
    id: 'upcoming-comptia',
    title: 'CompTIA Security+ Voucher',
    subtitle: 'Cybersecurity Specialist · Opening soon',
    trackTag: 'CompTIA · Security',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
    state: 'disabled',
  },
  {
    id: 'upcoming-linux',
    title: 'Linux & DevOps Voucher',
    subtitle: 'Kubernetes & Linux Admin · Opening soon',
    trackTag: 'CNCF · DevOps & Linux',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
    state: 'disabled',
  },
]

const DROPS_REDIS_KEY = 'aihunt:mentoring:voucher_drops:v1'
let memDrops: VoucherDropConfig[] | null = null

function mergeWithDefaults(stored: unknown): VoucherDropConfig[] {
  const byId = new Map<string, Partial<VoucherDropConfig>>()
  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (item && typeof item === 'object' && typeof (item as VoucherDropConfig).id === 'string') {
        byId.set((item as VoucherDropConfig).id, item as Partial<VoucherDropConfig>)
      }
    }
  }
  return DEFAULT_VOUCHER_DROPS.map((def) => {
    const over = byId.get(def.id)
    if (!over) return { ...def }
    const state: VoucherDropState =
      over.state === 'live' || over.state === 'preview' || over.state === 'disabled'
        ? over.state
        : def.state
    const badge =
      state === 'live'
        ? 'Live · Open'
        : state === 'preview'
          ? 'Upcoming'
          : 'Coming Soon'
    return {
      ...def,
      subtitle: typeof over.subtitle === 'string' && over.subtitle.trim() ? over.subtitle.trim().slice(0, 140) : def.subtitle,
      applyUrl: typeof over.applyUrl === 'string' && over.applyUrl.trim() ? over.applyUrl.trim().slice(0, 260) : def.applyUrl,
      logoUrl: def.logoUrl,
      state,
      badge,
      updatedAt: typeof over.updatedAt === 'string' ? over.updatedAt : undefined,
    }
  })
}

export async function listVoucherDrops(): Promise<VoucherDropConfig[]> {
  if (!isRedisConfigured()) {
    return mergeWithDefaults(memDrops)
  }
  const raw = await redisCommand<string>(['get', DROPS_REDIS_KEY])
  if (!raw || typeof raw !== 'string') return mergeWithDefaults(null)
  try {
    return mergeWithDefaults(JSON.parse(raw))
  } catch {
    return mergeWithDefaults(null)
  }
}

export async function updateVoucherDropState(input: {
  id: string
  state: VoucherDropState
  applyUrl?: string
  subtitle?: string
}): Promise<{ ok: true; drops: VoucherDropConfig[]; updated: VoucherDropConfig } | { ok: false; error: string }> {
  const list = await listVoucherDrops()
  const idx = list.findIndex((d) => d.id === input.id)
  if (idx < 0) return { ok: false, error: 'Unknown voucher drop id.' }

  let cleanUrl: string | undefined = list[idx]!.applyUrl
  if (typeof input.applyUrl === 'string') {
    const trimmed = input.applyUrl.trim()
    if (!trimmed) {
      cleanUrl = undefined
    } else if (trimmed.startsWith('/mentoring/') || /^https?:\/\//i.test(trimmed)) {
      cleanUrl = trimmed.slice(0, 260)
    } else {
      return { ok: false, error: 'Apply URL must start with /mentoring/ or https://' }
    }
  }

  const badge =
    input.state === 'live'
      ? 'Live · Open'
      : input.state === 'preview'
        ? 'Upcoming'
        : 'Coming Soon'

  const defaultSubtitle =
    input.state === 'live'
      ? DEFAULT_VOUCHER_DROPS[idx]!.state === 'live'
        ? DEFAULT_VOUCHER_DROPS[idx]!.subtitle
        : 'Applications open now · 100% funded exam voucher'
      : DEFAULT_VOUCHER_DROPS[idx]!.subtitle

  const updated: VoucherDropConfig = {
    ...list[idx]!,
    state: input.state,
    badge,
    subtitle:
      typeof input.subtitle === 'string' && input.subtitle.trim()
        ? input.subtitle.trim().slice(0, 140)
        : defaultSubtitle,
    applyUrl: cleanUrl,
    updatedAt: new Date().toISOString(),
  }

  const next = list.map((d, i) => (i === idx ? updated : d))

  if (!isRedisConfigured()) {
    memDrops = next
    return { ok: true, drops: next, updated }
  }
  const res = await redisCommand<string>(['set', DROPS_REDIS_KEY, JSON.stringify(next)])
  if (res === null) return { ok: false, error: 'Failed to save voucher drop state.' }
  return { ok: true, drops: next, updated }
}
