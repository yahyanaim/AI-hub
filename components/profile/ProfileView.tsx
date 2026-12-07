'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Briefcase, Camera, Github, Globe, GraduationCap, Link2, Linkedin, MapPin, Twitter } from 'lucide-react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp } from '@/lib/store'
import { invalidateAuthMeCache } from '@/lib/client/auth-me'
import { Avatar } from '@/components/ui/Avatar'
import { EmailVerificationModal } from '@/components/profile/EmailVerificationModal'
import { ToolCard } from '@/components/cards/ToolCard'
import { DevToolCard } from '@/components/cards/DevToolCard'
import { RepoCard } from '@/components/cards/RepoCard'
import { OfferCard } from '@/components/cards/OfferCard'
import { CourseCard } from '@/components/cards/CourseCard'
import { KitCard } from '@/components/kits/KitCard'
import { kitsForActivity } from '@/lib/kits/interactions'
import { cn, formatNumber, formatDate } from '@/lib/utils'

type Tab = 'submitted' | 'upvoted' | 'bookmarked'

interface RichProfileState {
  avatarUrl?: string
  bio?: string
  headline?: string
  workplace?: string
  education?: string
  location?: string
  website?: string
  github?: string
  linkedin?: string
  twitter?: string
  portfolio?: string
}

function hashStr(s: string): number {
  let hash = 0
  for (let i = 0; i < s.length; i++) {
    hash = s.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash)
}

const HEAT_LEVELS = [
  'linear-gradient(145deg, rgba(255,255,255,0.68), rgba(255,255,255,0.28))',
  'linear-gradient(145deg, rgba(255,148,72,0.42), rgba(255,107,0,0.22))',
  'linear-gradient(145deg, rgba(255,134,42,0.62), rgba(255,107,0,0.42))',
  'linear-gradient(145deg, rgba(255,124,28,0.82), rgba(245,98,0,0.66))',
  'linear-gradient(145deg, rgba(255,138,48,0.96), rgba(255,107,0,0.92))',
]

const SVG_HEAT_STOPS: Array<{ top: string; bottom: string; stroke: string }> = [
  { top: 'rgba(255,255,255,0.62)', bottom: 'rgba(148,163,184,0.16)', stroke: 'rgba(255,255,255,0.65)' },
  { top: 'rgba(255,156,82,0.46)', bottom: 'rgba(255,107,0,0.22)', stroke: 'rgba(255,255,255,0.7)' },
  { top: 'rgba(255,142,56,0.66)', bottom: 'rgba(255,107,0,0.42)', stroke: 'rgba(255,255,255,0.72)' },
  { top: 'rgba(255,130,36,0.84)', bottom: 'rgba(240,94,0,0.68)', stroke: 'rgba(255,255,255,0.68)' },
  { top: 'rgba(255,148,62,0.98)', bottom: 'rgba(255,107,0,0.92)', stroke: 'rgba(255,255,255,0.75)' },
]

function prettyUrlLabel(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
}

/**
 * Center-crops and compresses an uploaded image client-side to a <= 480x480 WebP (or JPEG fallback)
 * before sending it to Cloudinary so uploads are fast and lightweight across all devices.
 */
async function compressAvatarFile(file: File): Promise<File> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return file
  return new Promise((resolve) => {
    const img = new Image()
    const objectUrl = URL.createObjectURL(file)
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl)
        const srcW = img.naturalWidth || img.width
        const srcH = img.naturalHeight || img.height
        if (!srcW || !srcH) {
          resolve(file)
          return
        }
        const side = Math.min(srcW, srcH)
        const sx = Math.floor((srcW - side) / 2)
        const sy = Math.floor((srcH - side) / 2)
        const targetSize = Math.min(480, side)

        const canvas = document.createElement('canvas')
        canvas.width = targetSize
        canvas.height = targetSize
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(file)
          return
        }
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize)

        const tryExport = (mime: 'image/webp' | 'image/jpeg', quality: number, fallback: boolean) => {
          canvas.toBlob(
            (blob) => {
              if (!blob || blob.size === 0) {
                if (fallback) {
                  tryExport('image/jpeg', 0.82, false)
                } else {
                  resolve(file)
                }
                return
              }
              const ext = mime === 'image/webp' ? 'webp' : 'jpg'
              resolve(new File([blob], `avatar.${ext}`, { type: mime }))
            },
            mime,
            quality
          )
        }
        tryExport('image/webp', 0.82, true)
      } catch {
        resolve(file)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(file)
    }
    img.src = objectUrl
  })
}

/** GitHub-style contribution heatmap rendered as a Liquid Glass profile banner. */
function ContributionBanner({
  username,
  contributions,
}: {
  username: string
  contributions: number
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [bannerW, setBannerW] = useState(1200)
  const [bannerH, setBannerH] = useState(160)
  const cell = 12
  const gap = 3.5
  const step = cell + gap

  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const update = () => {
      setBannerW(el.offsetWidth)
      setBannerH(el.offsetHeight)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const weeks = Math.max(8, Math.floor(bannerW / step))
  const rows = Math.max(4, Math.floor((bannerH - 12) / step))
  const width = weeks * step
  const height = rows * step
  const density = contributions === 0 ? 0 : Math.min(56, 10 + contributions * 3)

  const cells: Array<{ x: number; y: number; level: number }> = []
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < rows; d++) {
      const h = hashStr(`${username}:${w}:${d}`) >>> 0
      const level = h % 100 < density ? 1 + ((h >>> 3) % 4) : 0
      cells.push({ x: w * step, y: d * step, level })
    }
  }

  return (
    <div
      ref={rowRef}
      className="relative h-36 overflow-hidden border-b border-white/55 bg-gradient-to-br from-orange-400/15 via-white/30 to-sky-400/15 dark:border-white/10 dark:from-orange-500/15 dark:via-slate-900/35 dark:to-sky-500/15 md:h-44"
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="absolute right-0 top-1.5 drop-shadow-[0_2px_4px_rgba(15,23,42,0.08)]"
        aria-hidden
      >
        <defs>
          {SVG_HEAT_STOPS.map((s, idx) => (
            <linearGradient key={idx} id={`glass-dot-${idx}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.top} />
              <stop offset="100%" stopColor={s.bottom} />
            </linearGradient>
          ))}
        </defs>
        {cells.map((c, i) => (
          <g key={i}>
            <rect
              x={c.x + 0.5}
              y={c.y + 0.5}
              width={cell - 1}
              height={cell - 1}
              rx={3.5}
              fill={`url(#glass-dot-${c.level})`}
              stroke={SVG_HEAT_STOPS[c.level]!.stroke}
              strokeWidth={0.85}
            />
            <rect
              x={c.x + 2}
              y={c.y + 1.5}
              width={cell - 4}
              height={2.2}
              rx={1.1}
              fill="rgba(255,255,255,0.52)"
            />
          </g>
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/75 via-white/30 to-transparent dark:from-slate-950/75 dark:via-slate-950/30 dark:to-transparent" />
      <div className="liquid-glass-chip absolute left-5 top-4 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-foreground">
        <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5 text-brand-orange" />
        {formatNumber(contributions)} contributions
      </div>
      <div className="liquid-glass-chip absolute bottom-3 right-5 flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-medium text-foreground/80">
        Less
        {HEAT_LEVELS.map((bg, i) => (
          <span
            key={i}
            className="inline-block size-3 rounded-[4px] border border-white/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-white/25"
            style={{ background: bg }}
          />
        ))}
        More
      </div>
    </div>
  )
}

export function ProfileView({ username }: { username: string }) {
  const router = useRouter()
  const {
    getUserByUsername,
    tools,
    devTools,
    repos,
    courses,
    offers,
    currentUser,
    updateCurrentUser,
    renameCurrentUser,
    signOut,
  } = useApp()

  const [tab, setTab] = useState<Tab>('submitted')
  const [accountEmail, setAccountEmail] = useState<string | null>(null)
  const [emailVerified, setEmailVerified] = useState(false)
  const [profileEmailVerified, setProfileEmailVerified] = useState(false)
  const [emailLoaded, setEmailLoaded] = useState(false)

  // Rich Facebook-style profile fields loaded from Redis
  const [richProfile, setRichProfile] = useState<RichProfileState>({})

  // Unified Edit Profile & Account Settings Modal
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [usernameInput, setUsernameInput] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [bioInput, setBioInput] = useState('')
  const [headlineInput, setHeadlineInput] = useState('')
  const [workplaceInput, setWorkplaceInput] = useState('')
  const [educationInput, setEducationInput] = useState('')
  const [locationInput, setLocationInput] = useState('')
  const [websiteInput, setWebsiteInput] = useState('')
  const [githubInput, setGithubInput] = useState('')
  const [linkedinInput, setLinkedinInput] = useState('')
  const [twitterInput, setTwitterInput] = useState('')
  const [portfolioInput, setPortfolioInput] = useState('')

  const [savingSettings, setSavingSettings] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [settingsFeedback, setSettingsFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Dedicated Email Verification Popup Modal
  const [verifyModalOpen, setVerifyModalOpen] = useState(false)
  const [verifyModalNotice, setVerifyModalNotice] = useState<string | null>(null)

  // Inline Email Verification OTP inside Settings
  const [verifyStep, setVerifyStep] = useState<'idle' | 'sent'>('idle')
  const [verifyCode, setVerifyCode] = useState('')
  const [verifyBusy, setVerifyBusy] = useState(false)

  // Danger Zone — Permanent Account Deletion
  const [deletePanelOpen, setDeletePanelOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const avatarInputRef = useRef<HTMLInputElement>(null)
  const editToggleBtnRef = useRef<HTMLButtonElement>(null)
  const editPanelHeadingRef = useRef<HTMLHeadingElement>(null)
  const bioTextareaRef = useRef<HTMLTextAreaElement>(null)

  const user = getUserByUsername(username)
  const isOwnAccount = Boolean(user && currentUser?.id === user.id)

  // Load public rich profile metadata (avatar, bio, intro details, links) & verification badge status
  useEffect(() => {
    let active = true
    fetch(`/api/profile/${encodeURIComponent(username)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { profile?: RichProfileState | null; emailVerified?: boolean } | null) => {
        if (!active || !d) return
        if (d.profile) {
          setRichProfile(d.profile)
        }
        const verified = Boolean(d.emailVerified)
        setProfileEmailVerified(verified)
        if (isOwnAccount) {
          setEmailVerified((prev) => prev || verified)
          updateCurrentUser({
            ...(d.profile?.avatarUrl !== undefined ? { avatarUrl: d.profile.avatarUrl } : {}),
            emailVerified: verified,
          })
        }
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [username, isOwnAccount, updateCurrentUser])

  // Load own email & verification status
  useEffect(() => {
    if (!isOwnAccount) return
    let active = true
    Promise.all([
      fetch('/api/auth/email', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/auth/verify-email', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([emailData, verifyData]: [{ email?: string | null } | null, { emailVerified?: boolean } | null]) => {
        if (!active) return
        const found = typeof emailData?.email === 'string' && emailData.email.trim() ? emailData.email.trim() : null
        setAccountEmail(found)
        setEmailInput(found ?? '')
        setEmailVerified(Boolean(verifyData?.emailVerified))
        setEmailLoaded(true)
      })
      .catch(() => {
        if (active) setEmailLoaded(true)
      })
    return () => {
      active = false
    }
  }, [isOwnAccount])

  useEffect(() => {
    if (!settingsOpen || verifyModalOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false)
        setDeletePanelOpen(false)
        setDeletePassword('')
        setDeleteConfirm('')
        setDeleteError(null)
        requestAnimationFrame(() => editToggleBtnRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [settingsOpen, verifyModalOpen])

  if (!user) {
    return (
      <div className="container-page flex flex-col items-center justify-center py-20 text-center">
        <h2 className="font-heading text-2xl font-bold">User not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          @{username} doesn&apos;t exist yet.
        </p>
        <Link href="/" className="btn-primary mt-6">
          Back home
        </Link>
      </div>
    )
  }

  const effectiveAvatar = richProfile.avatarUrl || user.avatarUrl
  const effectiveBio = richProfile.bio ?? user.bio
  const effectiveWebsite = richProfile.website ?? user.website
  const effectiveGithub =
    richProfile.github ?? (user.githubHandle ? `https://github.com/${user.githubHandle}` : undefined)

  const closeSettingsPanel = (restoreFocus = false) => {
    setSettingsOpen(false)
    setDeletePanelOpen(false)
    setDeletePassword('')
    setDeleteConfirm('')
    setDeleteError(null)
    if (restoreFocus) {
      requestAnimationFrame(() => editToggleBtnRef.current?.focus())
    }
  }

  const openSettingsPanel = (opts?: { initialError?: string; focusBio?: boolean }) => {
    if (!settingsOpen) {
      setUsernameInput(user.username)
      setEmailInput(accountEmail ?? '')
      setBioInput(richProfile.bio ?? user.bio ?? '')
      setHeadlineInput(richProfile.headline ?? '')
      setWorkplaceInput(richProfile.workplace ?? '')
      setEducationInput(richProfile.education ?? '')
      setLocationInput(richProfile.location ?? '')
      setWebsiteInput(richProfile.website ?? user.website ?? '')
      setGithubInput(richProfile.github ?? (user.githubHandle ? `https://github.com/${user.githubHandle}` : ''))
      setLinkedinInput(richProfile.linkedin ?? '')
      setTwitterInput(richProfile.twitter ?? '')
      setPortfolioInput(richProfile.portfolio ?? '')
      setVerifyStep('idle')
      setVerifyCode('')
      setDeletePanelOpen(false)
      setDeletePassword('')
      setDeleteConfirm('')
      setDeleteError(null)
    }
    if (opts?.initialError) {
      setSettingsFeedback({ type: 'err', text: opts.initialError })
    } else if (!settingsOpen) {
      setSettingsFeedback(null)
    }
    setSettingsOpen(true)
    requestAnimationFrame(() => {
      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const behavior: ScrollBehavior = reduceMotion ? 'auto' : 'smooth'
      if (opts?.focusBio && bioTextareaRef.current) {
        bioTextareaRef.current.focus({ preventScroll: true })
        bioTextareaRef.current.scrollIntoView({ behavior, block: 'center' })
      } else if (editPanelHeadingRef.current) {
        editPanelHeadingRef.current.focus({ preventScroll: true })
        editPanelHeadingRef.current.scrollIntoView({ behavior, block: 'nearest' })
      }
    })
  }

  const handleAvatarUpload = async (file: File) => {
    if (uploadingAvatar) return
    if (file.size > 10 * 1024 * 1024) {
      setSettingsFeedback({ type: 'err', text: 'Photo must be smaller than 10 MB (JPG, PNG, or WebP).' })
      return
    }
    setUploadingAvatar(true)
    setSettingsFeedback(null)
    try {
      const compressed = await compressAvatarFile(file)
      const fd = new FormData()
      fd.append('avatar', compressed)
      const res = await fetch('/api/profile/avatar', { method: 'POST', body: fd })
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        avatarUrl?: string
        profile?: RichProfileState
        error?: string
      }
      if (!res.ok || !json.avatarUrl) {
        setSettingsFeedback({ type: 'err', text: json.error || 'Could not upload photo.' })
        return
      }
      setRichProfile((prev) => ({ ...prev, ...(json.profile ?? {}), avatarUrl: json.avatarUrl }))
      updateCurrentUser({ avatarUrl: json.avatarUrl })
      invalidateAuthMeCache()
      setSettingsFeedback({ type: 'ok', text: 'Profile photo compressed & synced across devices!' })
    } catch {
      setSettingsFeedback({ type: 'err', text: 'Network error while uploading photo.' })
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleSaveProfileSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingSettings) return
    setSavingSettings(true)
    setSettingsFeedback(null)
    try {
      // 0. Rename username if changed
      let renamedTo: string | null = null
      const cleanedUsername = usernameInput.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
      if (cleanedUsername && cleanedUsername !== user.username.toLowerCase()) {
        if (cleanedUsername.length < 2 || cleanedUsername.length > 24) {
          setSettingsFeedback({
            type: 'err',
            text: 'Username must be 2–24 characters (letters, numbers, underscores).',
          })
          return
        }
        const renameRes = await fetch('/api/auth/username', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: cleanedUsername }),
        })
        const renameJson = (await renameRes.json().catch(() => ({}))) as {
          ok?: boolean
          username?: string
          error?: string
        }
        if (!renameRes.ok || !renameJson.username) {
          setSettingsFeedback({
            type: 'err',
            text: renameJson.error || 'Could not update username.',
          })
          return
        }
        renamedTo = renameJson.username
        renameCurrentUser(renameJson.username)
        invalidateAuthMeCache()
      }

      // 1. Save Email if changed
      const trimmedEmail = emailInput.trim()
      if (trimmedEmail && trimmedEmail.toLowerCase() !== (accountEmail ?? '').toLowerCase()) {
        const emailRes = await fetch('/api/auth/email', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmedEmail }),
        })
        const emailJson = (await emailRes.json().catch(() => ({}))) as { email?: string; error?: string }
        if (!emailRes.ok || !emailJson.email) {
          setSettingsFeedback({ type: 'err', text: emailJson.error || 'Could not save email.' })
          return
        }
        setAccountEmail(emailJson.email)
        setEmailInput(emailJson.email)
        setEmailVerified(false)
        setProfileEmailVerified(false)
        updateCurrentUser({ emailVerified: false })
        invalidateAuthMeCache()
      }

      // 2. Save Bio, Intro & Links
      const profRes = await fetch('/api/profile/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bio: bioInput,
          headline: headlineInput,
          workplace: workplaceInput,
          education: educationInput,
          location: locationInput,
          website: websiteInput,
          github: githubInput,
          linkedin: linkedinInput,
          twitter: twitterInput,
          portfolio: portfolioInput,
        }),
      })
      const profJson = (await profRes.json().catch(() => ({}))) as {
        ok?: boolean
        profile?: RichProfileState
        error?: string
      }
      if (!profRes.ok || !profJson.profile) {
        setSettingsFeedback({ type: 'err', text: profJson.error || 'Could not save profile details.' })
        return
      }
      setRichProfile(profJson.profile)
      updateCurrentUser({
        bio: profJson.profile.bio ?? '',
        website: profJson.profile.website ?? '',
        ...(profJson.profile.avatarUrl !== undefined ? { avatarUrl: profJson.profile.avatarUrl } : {}),
      })
      closeSettingsPanel(false)
      setSettingsFeedback({ type: 'ok', text: 'Profile & settings saved!' })
      setTimeout(() => setSettingsFeedback(null), 3500)
      if (renamedTo && renamedTo !== username.toLowerCase()) {
        router.replace(`/profile/${renamedTo}`)
      }
    } catch {
      setSettingsFeedback({ type: 'err', text: 'Network error. Please try again.' })
    } finally {
      setSavingSettings(false)
    }
  }

  const handleSendVerificationOtp = async () => {
    if (verifyBusy) return
    setVerifyBusy(true)
    setSettingsFeedback(null)
    try {
      // Save unsaved email draft first so OTP goes to the address shown in the input
      const draftEmail = emailInput.trim().toLowerCase()
      const currentSaved = (accountEmail || '').trim().toLowerCase()
      let targetEmail = currentSaved
      if (draftEmail && draftEmail !== currentSaved) {
        const saveRes = await fetch('/api/auth/email', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: draftEmail }),
        })
        const saveJson = (await saveRes.json().catch(() => ({}))) as { email?: string; error?: string }
        if (!saveRes.ok) {
          setSettingsFeedback({ type: 'err', text: saveJson.error || 'Could not save this email address.' })
          return
        }
        targetEmail = (saveJson.email || draftEmail).trim().toLowerCase()
        setAccountEmail(targetEmail)
        setEmailVerified(false)
        setProfileEmailVerified(false)
        updateCurrentUser({ emailVerified: false })
        invalidateAuthMeCache()
      }

      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send' }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; sent?: boolean; error?: string }
      if (!res.ok) {
        setSettingsFeedback({ type: 'err', text: json.error || 'Could not send verification email.' })
        return
      }
      if (json.sent === false) {
        setSettingsFeedback({
          type: 'err',
          text: json.error || 'Email delivery is temporarily unavailable. Please try again shortly.',
        })
        return
      }
      setVerifyStep('sent')
      setSettingsFeedback({
        type: 'ok',
        text: `6-digit code sent to ${targetEmail || accountEmail}. Enter it below to verify.`,
      })
    } finally {
      setVerifyBusy(false)
    }
  }

  const handleConfirmVerificationOtp = async () => {
    if (verifyBusy || verifyCode.trim().length !== 6) return
    setVerifyBusy(true)
    setSettingsFeedback(null)
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'confirm', code: verifyCode.trim() }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok) {
        setSettingsFeedback({ type: 'err', text: json.error || 'Invalid verification code.' })
        return
      }
      setEmailVerified(true)
      setProfileEmailVerified(true)
      updateCurrentUser({ emailVerified: true })
      invalidateAuthMeCache()
      setVerifyStep('idle')
      setVerifyCode('')
      setSettingsFeedback({ type: 'ok', text: 'Email verified successfully!' })
    } finally {
      setVerifyBusy(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (deleteBusy) return
    if (deleteConfirm.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Type DELETE to confirm permanent account deletion.')
      return
    }
    if (!deletePassword) {
      setDeleteError('Enter your current password to continue.')
      return
    }
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: deletePassword,
          confirm: deleteConfirm.trim().toUpperCase(),
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok) {
        setDeleteError(json.error || 'Could not delete account.')
        return
      }
      invalidateAuthMeCache()
      closeSettingsPanel(false)
      await signOut()
      router.push('/')
    } catch {
      setDeleteError('Network error while deleting account. Please try again.')
    } finally {
      setDeleteBusy(false)
    }
  }

  const submittedTools = tools.filter((t) => t.submittedBy === user.id)
  const submittedDevTools = devTools.filter((d) => d.submittedBy === user.id)
  const submittedRepos = repos.filter((r) => r.submittedBy === user.id)

  const upvotedTools = tools.filter((t) => user.upvotedItems.includes(t.id))
  const upvotedDevTools = devTools.filter((d) => user.upvotedItems.includes(d.id))
  const upvotedRepos = repos.filter((r) => user.upvotedItems.includes(r.id))
  const upvotedKits = kitsForActivity(user.upvotedItems)

  const bookmarkedTools = tools.filter((t) => user.bookmarkedItems.includes(t.id))
  const bookmarkedDevTools = devTools.filter((d) => user.bookmarkedItems.includes(d.id))
  const bookmarkedRepos = repos.filter((r) => user.bookmarkedItems.includes(r.id))
  const bookmarkedCourses = courses.filter((c) => user.bookmarkedItems.includes(c.id))
  const bookmarkedOffers = offers.filter((o) => user.bookmarkedItems.includes(o.id))
  const bookmarkedKits = kitsForActivity(user.bookmarkedItems)

  const totalSubmitted =
    user.submittedTools.length +
    user.submittedDevTools.length +
    user.submittedRepos.length
  const totalContributions = totalSubmitted + user.upvotedItems.length + user.bookmarkedItems.length

  const isOwn = currentUser?.id === user.id

  const tabs = [
    { value: 'submitted' as Tab, label: 'Submitted', count: totalSubmitted },
    { value: 'upvoted' as Tab, label: 'Upvoted', count: user.upvotedItems.length },
    ...(isOwn
      ? [{ value: 'bookmarked' as Tab, label: 'Bookmarked', count: user.bookmarkedItems.length }]
      : []),
  ]

  const socialLinks = [
    effectiveWebsite ? { label: prettyUrlLabel(effectiveWebsite), url: effectiveWebsite, kind: 'website' as const } : null,
    richProfile.portfolio ? { label: 'Portfolio', url: richProfile.portfolio, kind: 'portfolio' as const } : null,
    effectiveGithub ? { label: prettyUrlLabel(effectiveGithub), url: effectiveGithub, kind: 'github' as const } : null,
    richProfile.linkedin ? { label: 'LinkedIn', url: richProfile.linkedin, kind: 'linkedin' as const } : null,
    richProfile.twitter ? { label: prettyUrlLabel(richProfile.twitter), url: richProfile.twitter, kind: 'twitter' as const } : null,
  ].filter(Boolean) as Array<{ label: string; url: string; kind: 'website' | 'portfolio' | 'github' | 'linkedin' | 'twitter' }>

  return (
    <div className="container-page py-8">
      {/* Hidden Avatar Input */}
      {isOwn && (
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void handleAvatarUpload(f)
          }}
        />
      )}

      {/* Facebook-style Cover + Header Card */}
      <div className="liquid-glass-sidebar overflow-hidden rounded-3xl">
        <ContributionBanner username={user.username} contributions={totalContributions} />

        <div className="px-5 pb-4 md:px-7">
          <div className="relative -mt-12 mb-3 flex flex-wrap items-end justify-between gap-3 sm:-mt-14">
            <div className="relative">
              <Avatar
                name={user.displayName}
                src={effectiveAvatar}
                size={96}
                className="rounded-full shadow-xl ring-4 ring-white/90 dark:ring-slate-900/90"
              />
              {isOwn && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  title="Update profile photo"
                  aria-label="Update profile photo"
                  className="absolute bottom-0.5 right-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-brand-navy text-white shadow-md transition-transform hover:scale-105 hover:bg-brand-orange disabled:opacity-50 dark:border-slate-900"
                >
                  {uploadingAvatar ? (
                    <FacetedGlyph kind="spinner" onAccent className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>

            {isOwn && (
              <div className="flex flex-wrap items-center gap-2">
                {emailLoaded && !accountEmail ? (
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyModalNotice('Add & verify your email address to unlock My Mentoring Programs.')
                      setVerifyModalOpen(true)
                    }}
                    className="liquid-glass-badge group inline-flex h-9 items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/12 px-3.5 text-xs font-semibold text-orange-700 transition-all hover:border-brand-orange/60 hover:bg-brand-orange/20 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange"
                  >
                    <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
                    My Mentoring
                    <FacetedGlyph kind="lock" className="h-3 w-3 opacity-80" />
                  </button>
                ) : (
                  <Link
                    href="/my-mentoring"
                    className="liquid-glass-badge group inline-flex h-9 items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/12 px-3.5 text-xs font-semibold text-orange-700 transition-all hover:border-brand-orange/60 hover:bg-brand-orange/20 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange"
                  >
                    <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
                    My Mentoring
                    <FacetedGlyph kind="chevron-right" className="h-3 w-3 opacity-75 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                )}

                <button
                  ref={editToggleBtnRef}
                  type="button"
                  aria-expanded={settingsOpen}
                  aria-controls="profile-edit-panel"
                  onClick={() => (settingsOpen ? closeSettingsPanel(false) : openSettingsPanel())}
                  className={cn(
                    'relative inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all',
                    settingsOpen
                      ? 'liquid-glass-pill-active border border-brand-orange/45 text-brand-orange'
                      : 'liquid-glass-btn'
                  )}
                >
                  <FacetedGlyph kind="settings" className="h-3.5 w-3.5" />
                  <span>Edit Profile &amp; Settings</span>
                  {emailLoaded && !accountEmail && (
                    <span
                      aria-label="Email required"
                      className="h-2 w-2 rounded-full bg-brand-orange ring-2 ring-background"
                    />
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold leading-tight">{user.displayName}</h1>
            {(profileEmailVerified || (isOwn && emailVerified) || Boolean(user.emailVerified)) && (
              <span
                title="Verified account"
                aria-label="Verified account"
                className="inline-flex"
              >
                <FacetedGlyph kind="check-circle" className="h-5 w-5" />
              </span>
            )}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-left text-sm text-muted-foreground">
            <span>@{user.username}</span>
            {user.signupNumber != null && (
              <span className="font-heading text-xs font-bold text-brand-orange">
                #{user.signupNumber}
              </span>
            )}
            {isOwn && emailLoaded && !accountEmail && (
              <button
                type="button"
                onClick={() => {
                  setVerifyModalNotice(null)
                  setVerifyModalOpen(true)
                }}
                className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300"
              >
                <FacetedGlyph kind="mail" className="h-3 w-3" />
                Add your email
              </button>
            )}
            {isOwn &&
              emailLoaded &&
              Boolean(accountEmail) &&
              !(profileEmailVerified || emailVerified || Boolean(user.emailVerified)) && (
                <button
                  type="button"
                  onClick={() => {
                    setVerifyModalNotice(null)
                    setVerifyModalOpen(true)
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-brand-orange/40 bg-brand-orange/12 px-2.5 py-0.5 text-[11px] font-semibold text-brand-orange transition-colors hover:bg-brand-orange hover:text-white"
                >
                  <FacetedGlyph kind="mail" className="h-3 w-3" />
                  Verify your email
                </button>
              )}
            {richProfile.headline && (
              <>
                <span>·</span>
                <span className="font-medium text-foreground/85">{richProfile.headline}</span>
              </>
            )}
          </div>

          {/* Inline Intro (Bio, Details, Account Creation Date & Links) right under username */}
          {effectiveBio ? (
            <p className="mt-2.5 max-w-2xl text-left text-sm leading-relaxed text-foreground/90">
              {effectiveBio}
            </p>
          ) : isOwn ? (
            <button
              type="button"
              onClick={() => openSettingsPanel({ focusBio: true })}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-orange hover:underline"
            >
              + Add a short bio
            </button>
          ) : null}

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {richProfile.workplace && (
              <span className="inline-flex items-center gap-1.5 text-foreground/90">
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                <span>
                  Works at <strong className="font-semibold">{richProfile.workplace}</strong>
                </span>
              </span>
            )}
            {richProfile.education && (
              <span className="inline-flex items-center gap-1.5 text-foreground/90">
                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                <span>
                  Studied at <strong className="font-semibold">{richProfile.education}</strong>
                </span>
              </span>
            )}
            {richProfile.location && (
              <span className="inline-flex items-center gap-1.5 text-foreground/90">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                <span>
                  Lives in <strong className="font-semibold">{richProfile.location}</strong>
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <FacetedGlyph kind="calendar" className="h-3.5 w-3.5 shrink-0 text-brand-orange/85" />
              <span>Joined {formatDate(user.createdAt)}</span>
            </span>
          </div>

          {socialLinks.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {socialLinks.map((item) => (
                <a
                  key={item.url}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-glass-chip inline-flex max-w-[220px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-brand-orange/45 hover:text-brand-orange"
                >
                  {item.kind === 'github' ? (
                    <Github className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                  ) : item.kind === 'linkedin' ? (
                    <Linkedin className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                  ) : item.kind === 'twitter' ? (
                    <Twitter className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                  ) : item.kind === 'portfolio' ? (
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                  )}
                  <span className="truncate">{item.label}</span>
                </a>
              ))}
            </div>
          )}

          {isOwn && !settingsOpen && settingsFeedback && (
            <p
              className={cn(
                'mt-2 text-left text-xs font-medium',
                settingsFeedback.type === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {settingsFeedback.text}
            </p>
          )}

          {/* Inline Stats Strip */}
          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="flex items-center gap-1.5">
              <FacetedGlyph kind="wrench" className="h-3.5 w-3.5 text-brand-orange" />
              <b>{formatNumber(totalSubmitted)}</b>
              <span className="text-muted-foreground">Submitted</span>
            </span>
            <span className="flex items-center gap-1.5">
              <FacetedGlyph kind="star" className="h-3.5 w-3.5 text-brand-orange" />
              <b>{formatNumber(user.upvotedItems.length)}</b>
              <span className="text-muted-foreground">Upvoted</span>
            </span>
            {isOwn && (
              <span className="flex items-center gap-1.5">
                <FacetedGlyph kind="bookmark" className="h-3.5 w-3.5 text-brand-orange" />
                <b>{formatNumber(user.bookmarkedItems.length)}</b>
                <span className="text-muted-foreground">Bookmarked</span>
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <FacetedGlyph kind="flame" className="h-3.5 w-3.5 text-brand-orange" />
              <span className="text-muted-foreground">{formatNumber(user.karma)} karma</span>
            </span>
          </div>
        </div>

        {/* Liquid Glass tab bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-white/55 px-4 py-2.5 dark:border-white/10 md:px-6">
          {tabs.map(({ value, label, count }) => (
            <button
              key={value}
              onClick={() => {
                setTab(value)
                if (settingsOpen) closeSettingsPanel(false)
              }}
              className={cn(
                'relative flex-1 whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold transition-all sm:flex-none sm:px-5 sm:text-sm',
                !(isOwn && settingsOpen) && tab === value
                  ? 'liquid-glass-pill-active text-brand-orange'
                  : 'text-muted-foreground hover:bg-white/45 hover:text-foreground dark:hover:bg-white/10'
              )}
            >
              {label}
              <span className="ml-1.5 text-xs opacity-75">{count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Inline Facebook-style Edit Profile & Settings Panel vs Activity Content */}
      {isOwn && settingsOpen ? (
        <div
          id="profile-edit-panel"
          className="liquid-glass-sidebar mt-5 overflow-hidden rounded-3xl motion-safe:animate-slide-up"
        >
          {/* Panel Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/55 bg-gradient-to-b from-white/55 to-transparent px-5 py-4 dark:border-white/10 dark:from-white/[0.04] md:px-7">
            <div className="min-w-0">
              <h2
                ref={editPanelHeadingRef}
                tabIndex={-1}
                className="font-heading text-base font-bold tracking-tight text-foreground outline-none sm:text-lg"
              >
                Edit Profile &amp; Settings
              </h2>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">
                Manage your avatar, public intro, social links, email verification, and account security.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => closeSettingsPanel(true)}
                className="liquid-glass-btn h-8 rounded-full px-3.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="profile-settings-form"
                disabled={savingSettings}
                className="btn-primary h-8 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
              >
                {savingSettings ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>

          {/* Panel Body */}
          <div className="px-5 py-5 text-xs md:px-7 md:py-6">
            <form
              id="profile-settings-form"
              onSubmit={handleSaveProfileSettings}
              className="space-y-5"
            >
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* Left Column: Profile Photo, Username & Email */}
                <div className="min-w-0 space-y-4 lg:col-span-5">
                  {/* Profile Photo Card */}
                  <div className="rounded-2xl border border-white/75 bg-white/55 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                    <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <button
                          type="button"
                          disabled={uploadingAvatar}
                          onClick={() => avatarInputRef.current?.click()}
                          aria-label="Upload new profile photo"
                          className="group relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-full ring-2 ring-brand-orange/40 transition-all hover:ring-brand-orange focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                        >
                          <Avatar
                            name={user.displayName}
                            src={effectiveAvatar}
                            size={68}
                            className="h-full w-full rounded-full"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55 text-[10px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100"
                          >
                            <Camera className="mb-0.5 h-3.5 w-3.5" />
                            Edit
                          </span>
                        </button>
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-left font-heading text-xs font-bold text-foreground">
                            Profile Photo
                          </p>
                          <p className="text-left text-[11px] leading-relaxed text-muted-foreground">
                            PNG, JPG or WebP · Auto-compressed &amp; synced across devices.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => avatarInputRef.current?.click()}
                        className="liquid-glass-btn inline-flex h-9 shrink-0 items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-full px-4 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange disabled:opacity-50 sm:self-center"
                      >
                        <Camera className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
                        <span>{uploadingAvatar ? 'Uploading…' : 'Change Photo'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Username & Account Email Card */}
                  <div className="space-y-4 rounded-2xl border border-white/75 bg-white/55 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="profile-username-input"
                        className="block text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                      >
                        Username
                      </label>
                      <div className="flex items-center overflow-hidden rounded-xl border border-input bg-background focus-within:border-brand-orange">
                        <span className="pl-3 pr-1 text-xs font-semibold text-muted-foreground">@</span>
                        <input
                          id="profile-username-input"
                          type="text"
                          autoComplete="username"
                          minLength={2}
                          maxLength={24}
                          value={usernameInput}
                          onChange={(e) =>
                            setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                          }
                          placeholder="your_username"
                          className="h-9 min-w-0 flex-1 bg-transparent pr-3 text-xs font-medium text-foreground outline-none"
                        />
                      </div>
                      <p className="text-left text-[10.5px] text-muted-foreground">
                        2–24 lowercase letters, numbers, or underscores. Updates your profile URL automatically.
                      </p>
                    </div>

                    <div className="space-y-2.5 border-t border-border/50 pt-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="profile-account-email"
                          className="text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                        >
                          Account Email &amp; Verification
                        </label>
                        {accountEmail && (
                          <span
                            className={cn(
                              'shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-semibold',
                              emailVerified
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            )}
                          >
                            {emailVerified ? 'Verified' : 'Unverified'}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id="profile-account-email"
                          type="email"
                          autoComplete="email"
                          value={emailInput}
                          onChange={(e) => {
                            setEmailInput(e.target.value)
                            setSettingsFeedback(null)
                          }}
                          placeholder="you@example.com"
                          className="h-9 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                        {accountEmail && !emailVerified && (
                          <button
                            type="button"
                            disabled={verifyBusy}
                            onClick={() => void handleSendVerificationOtp()}
                            className="liquid-glass-btn h-9 shrink-0 whitespace-nowrap rounded-xl px-4 text-xs font-semibold text-brand-orange hover:border-brand-orange/50 disabled:opacity-50"
                          >
                            {verifyBusy ? 'Sending…' : verifyStep === 'sent' ? 'Resend OTP' : 'Verify Email'}
                          </button>
                        )}
                      </div>

                      {verifyStep === 'sent' && !emailVerified && (
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <label htmlFor="profile-verify-otp" className="sr-only">
                            6-digit verification code
                          </label>
                          <input
                            id="profile-verify-otp"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            value={verifyCode}
                            onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="Enter 6-digit OTP from email"
                            className="h-9 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 font-mono text-xs tracking-[0.2em] text-foreground outline-none focus:border-brand-orange"
                          />
                          <button
                            type="button"
                            disabled={verifyBusy || verifyCode.length !== 6}
                            onClick={() => void handleConfirmVerificationOtp()}
                            className="btn-primary h-9 shrink-0 whitespace-nowrap rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
                          >
                            Confirm Code
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Column: Intro & Bio + Social & Portfolio Links */}
                <div className="min-w-0 space-y-4 lg:col-span-7">
                  {/* Intro & Bio Card */}
                  <div className="space-y-3 rounded-2xl border border-white/75 bg-white/55 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                    <p className="text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Intro &amp; Bio
                    </p>
                    <div>
                      <label htmlFor="profile-bio-input" className="block font-semibold text-foreground">
                        Bio
                      </label>
                      <textarea
                        id="profile-bio-input"
                        ref={bioTextareaRef}
                        rows={3}
                        maxLength={240}
                        value={bioInput}
                        onChange={(e) => setBioInput(e.target.value)}
                        placeholder="Tell people a bit about what you build or learn..."
                        className="mt-1.5 w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-brand-orange"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="profile-headline-input" className="block font-semibold text-foreground">
                          Role / Headline
                        </label>
                        <input
                          id="profile-headline-input"
                          type="text"
                          autoComplete="organization-title"
                          maxLength={80}
                          value={headlineInput}
                          onChange={(e) => setHeadlineInput(e.target.value)}
                          placeholder="e.g. AI & Full-Stack Engineer"
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-workplace-input" className="block font-semibold text-foreground">
                          Works at
                        </label>
                        <input
                          id="profile-workplace-input"
                          type="text"
                          autoComplete="organization"
                          maxLength={80}
                          value={workplaceInput}
                          onChange={(e) => setWorkplaceInput(e.target.value)}
                          placeholder="Company or Freelance"
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-education-input" className="block font-semibold text-foreground">
                          Studied at
                        </label>
                        <input
                          id="profile-education-input"
                          type="text"
                          maxLength={80}
                          value={educationInput}
                          onChange={(e) => setEducationInput(e.target.value)}
                          placeholder="University / School"
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-location-input" className="block font-semibold text-foreground">
                          Lives in
                        </label>
                        <input
                          id="profile-location-input"
                          type="text"
                          autoComplete="address-level2"
                          maxLength={80}
                          value={locationInput}
                          onChange={(e) => setLocationInput(e.target.value)}
                          placeholder="Casablanca, Morocco"
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Social & Portfolio Links Card */}
                  <div className="space-y-3 rounded-2xl border border-white/75 bg-white/55 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                    <p className="text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Social &amp; Portfolio Links
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="profile-website-input" className="block font-semibold text-foreground">
                          Website
                        </label>
                        <input
                          id="profile-website-input"
                          type="text"
                          autoComplete="url"
                          value={websiteInput}
                          onChange={(e) => setWebsiteInput(e.target.value)}
                          placeholder="https://yoursite.com"
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-portfolio-input" className="block font-semibold text-foreground">
                          Portfolio URL
                        </label>
                        <input
                          id="profile-portfolio-input"
                          type="text"
                          autoComplete="url"
                          value={portfolioInput}
                          onChange={(e) => setPortfolioInput(e.target.value)}
                          placeholder="https://aihubtools.ma/p/..."
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-github-input" className="block font-semibold text-foreground">
                          GitHub
                        </label>
                        <input
                          id="profile-github-input"
                          type="text"
                          value={githubInput}
                          onChange={(e) => setGithubInput(e.target.value)}
                          placeholder="username or github.com/..."
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-linkedin-input" className="block font-semibold text-foreground">
                          LinkedIn
                        </label>
                        <input
                          id="profile-linkedin-input"
                          type="text"
                          value={linkedinInput}
                          onChange={(e) => setLinkedinInput(e.target.value)}
                          placeholder="linkedin.com/in/..."
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="profile-twitter-input" className="block font-semibold text-foreground">
                          X / Twitter
                        </label>
                        <input
                          id="profile-twitter-input"
                          type="text"
                          value={twitterInput}
                          onChange={(e) => setTwitterInput(e.target.value)}
                          placeholder="@handle or x.com/..."
                          className="mt-1.5 h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {settingsFeedback && (
                <p
                  role={settingsFeedback.type === 'err' ? 'alert' : 'status'}
                  className={cn(
                    'rounded-2xl border px-4 py-2.5 text-left text-xs font-medium',
                    settingsFeedback.type === 'ok'
                      ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/12 text-rose-600 dark:text-rose-400'
                  )}
                >
                  {settingsFeedback.text}
                </p>
              )}
            </form>

            {/* Danger Zone (isolated outside settings form so Enter never submits Save Changes) */}
            <div className="mt-5 overflow-hidden rounded-2xl border border-rose-500/30 bg-white/60 dark:border-rose-500/25 dark:bg-rose-950/15">
              <div className="p-4">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400">
                    <FacetedGlyph kind="alert" className="h-3.5 w-3.5" />
                  </span>
                  <h3 className="font-heading text-xs font-bold tracking-tight text-rose-700 dark:text-rose-300">
                    Delete Account
                  </h3>
                </div>
                <p className="mt-1.5 text-left text-[11.5px] leading-relaxed text-muted-foreground">
                  Permanently remove your AIHubTools account, profile, generated portfolios, and
                  learning calendars. This action cannot be undone.
                </p>
              </div>

              {!deletePanelOpen ? (
                <div className="flex flex-col gap-2.5 border-t border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-left text-[11px] font-medium text-rose-700/80 dark:text-rose-300/80">
                    Requires password &amp; confirmation phrase
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletePanelOpen(true)
                      setDeleteError(null)
                    }}
                    className="inline-flex h-8 shrink-0 items-center justify-center self-start whitespace-nowrap rounded-full bg-rose-600 px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-rose-700 sm:self-center"
                  >
                    Delete Account…
                  </button>
                </div>
              ) : (
                <div className="space-y-3 border-t border-rose-500/20 bg-rose-500/[0.05] p-4">
                  <p className="text-left text-[11.5px] leading-relaxed text-rose-700 dark:text-rose-300">
                    Enter your current password and type{' '}
                    <code className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold">
                      DELETE
                    </code>{' '}
                    below to permanently erase your account.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="delete-account-password"
                        className="mb-1.5 block text-[11px] font-semibold text-foreground"
                      >
                        Current Password
                      </label>
                      <input
                        id="delete-account-password"
                        type="password"
                        autoComplete="current-password"
                        value={deletePassword}
                        onChange={(e) => {
                          setDeletePassword(e.target.value)
                          setDeleteError(null)
                        }}
                        placeholder="Enter password"
                        className="h-9 w-full rounded-xl border border-rose-500/35 bg-background px-3 text-xs text-foreground outline-none focus:border-rose-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="delete-account-confirm"
                        className="mb-1.5 block text-[11px] font-semibold text-foreground"
                      >
                        Confirm Phrase
                      </label>
                      <input
                        id="delete-account-confirm"
                        type="text"
                        value={deleteConfirm}
                        onChange={(e) => {
                          setDeleteConfirm(e.target.value)
                          setDeleteError(null)
                        }}
                        placeholder="DELETE"
                        className="h-9 w-full rounded-xl border border-rose-500/35 bg-background px-3 font-mono text-xs uppercase text-foreground outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                  {deleteError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-rose-500/25 bg-rose-500/15 px-3 py-2 text-left text-xs font-medium text-rose-700 dark:text-rose-300"
                    >
                      {deleteError}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDeletePanelOpen(false)
                        setDeletePassword('')
                        setDeleteConfirm('')
                        setDeleteError(null)
                      }}
                      className="liquid-glass-btn h-8 rounded-full px-3.5 text-xs font-semibold text-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deleteBusy || !deletePassword || deleteConfirm.trim().toUpperCase() !== 'DELETE'}
                      onClick={() => void handleDeleteAccount()}
                      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-rose-600 px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {deleteBusy ? 'Deleting…' : 'Permanently Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Panel Footer Bar */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/55 bg-gradient-to-t from-white/60 to-white/30 px-5 py-3.5 dark:border-white/10 dark:from-white/[0.04] dark:to-transparent md:px-7">
            <button
              type="button"
              onClick={() => closeSettingsPanel(true)}
              className="liquid-glass-btn h-9 rounded-full px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="profile-settings-form"
              disabled={savingSettings}
              className="btn-primary h-9 rounded-full px-5 text-xs font-semibold disabled:opacity-50"
            >
              {savingSettings ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      ) : (
        /* Activity Content */
        <div className="mt-6">
          {tab === 'submitted' && (
            <div className="space-y-8">
              {submittedTools.length > 0 && <Section items={submittedTools} label="Tools" type="tool" />}
              {submittedDevTools.length > 0 && <Section items={submittedDevTools} label="Dev Tools" type="devtool" />}
              {submittedRepos.length > 0 && <Section items={submittedRepos} label="Repos" type="repo" />}
              {submittedTools.length === 0 && submittedDevTools.length === 0 && submittedRepos.length === 0 && (
                <EmptyState message="No submissions yet." />
              )}
            </div>
          )}

          {tab === 'upvoted' && (
            <div className="space-y-8">
              {upvotedTools.length > 0 && <Section items={upvotedTools} label="Tools" type="tool" />}
              {upvotedDevTools.length > 0 && <Section items={upvotedDevTools} label="Dev Tools" type="devtool" />}
              {upvotedRepos.length > 0 && <Section items={upvotedRepos} label="Repos" type="repo" />}
              {upvotedKits.length > 0 && <Section items={upvotedKits} label="Kits" type="kit" />}
              {upvotedTools.length === 0 && upvotedDevTools.length === 0 && upvotedRepos.length === 0 && upvotedKits.length === 0 && (
                <EmptyState message="No upvotes yet." />
              )}
            </div>
          )}

          {tab === 'bookmarked' && (
            <div className="space-y-8">
              {bookmarkedTools.length > 0 && <Section items={bookmarkedTools} label="Tools" type="tool" />}
              {bookmarkedDevTools.length > 0 && <Section items={bookmarkedDevTools} label="Dev Tools" type="devtool" />}
              {bookmarkedRepos.length > 0 && <Section items={bookmarkedRepos} label="Repos" type="repo" />}
              {bookmarkedCourses.length > 0 && <Section items={bookmarkedCourses} label="Courses" type="course" />}
              {bookmarkedOffers.length > 0 && <Section items={bookmarkedOffers} label="Offers" type="offer" />}
              {bookmarkedKits.length > 0 && <Section items={bookmarkedKits} label="Kits" type="kit" />}
              {bookmarkedTools.length === 0 &&
                bookmarkedDevTools.length === 0 &&
                bookmarkedRepos.length === 0 &&
                bookmarkedCourses.length === 0 &&
                bookmarkedOffers.length === 0 &&
                bookmarkedKits.length === 0 && <EmptyState message="No bookmarks yet." />}
            </div>
          )}
        </div>
      )}
      {/* Dedicated Email Verification Popup Modal (3-step OTP state machine) */}
      {isOwn && (
        <EmailVerificationModal
          open={verifyModalOpen}
          initialEmail={accountEmail}
          notice={verifyModalNotice}
          onClose={() => {
            setVerifyModalOpen(false)
            setVerifyModalNotice(null)
          }}
          onEmailSaved={(savedEmail) => {
            setAccountEmail(savedEmail)
            setEmailInput(savedEmail)
            setEmailVerified(false)
            setProfileEmailVerified(false)
            invalidateAuthMeCache()
          }}
          onVerified={(verifiedEmail) => {
            setAccountEmail(verifiedEmail)
            setEmailInput(verifiedEmail)
            setEmailVerified(true)
            setProfileEmailVerified(true)
            updateCurrentUser({ emailVerified: true })
            invalidateAuthMeCache()
          }}
        />
      )}
    </div>
  )
}

const SECTION_PAGE = 12

function Section({
  items,
  label,
  type,
}: {
  items: Array<{ id: string }>
  label: string
  type: 'tool' | 'devtool' | 'prompt' | 'repo' | 'course' | 'offer' | 'kit'
}) {
  const [visible, setVisible] = useState(SECTION_PAGE)
  const shown = items.slice(0, visible)
  const remaining = items.length - shown.length

  return (
    <div>
      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label} ({items.length})
      </h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((item) => {
          if (type === 'kit')
            return <KitCard key={item.id} kit={item as import('@/lib/kits/types').Kit & { id: string }} />
          if (type === 'tool')
            return <ToolCard key={item.id} tool={item as import('@/types').Tool} />
          if (type === 'devtool')
            return (
              <DevToolCard
                key={item.id}
                devtool={item as import('@/types').DevTool}
              />
            )
          if (type === 'course')
            return (
              <CourseCard key={item.id} course={item as import('@/types').Course} />
            )
          if (type === 'offer')
            return (
              <OfferCard key={item.id} offer={item as import('@/types').Offer} />
            )
          return (
            <RepoCard key={item.id} repo={item as import('@/types').Repo} />
          )
        })}
      </div>
      {remaining > 0 && (
        <div className="mt-5 flex justify-center">
          <button
            onClick={() => setVisible((v) => v + SECTION_PAGE)}
            className="liquid-glass-action rounded-full px-5 py-2 text-sm font-semibold text-foreground hover:text-brand-orange"
          >
            Show more ({remaining} remaining)
          </button>
        </div>
      )}
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="liquid-glass-sidebar rounded-2xl py-12 text-center text-sm text-muted-foreground">
      {message}
    </div>
  )
}
