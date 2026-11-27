'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { useApp } from '@/lib/store'
import { REFERRAL_MODAL_SESSION_KEY, shouldShowReferralModal } from '@/lib/referral'

const CommandPalette = dynamic(
  () => import('@/components/search/CommandPalette').then((m) => m.CommandPalette),
  { ssr: false, loading: () => null }
)
const AuthModal = dynamic(
  () => import('@/components/auth/AuthModal').then((m) => m.AuthModal),
  { ssr: false, loading: () => null }
)
const ReferralDonateModal = dynamic(
  () => import('@/components/layout/ReferralDonateModal').then((m) => m.ReferralDonateModal),
  { ssr: false, loading: () => null }
)
const ToolDetailModal = dynamic(
  () => import('@/components/detail/ToolDetailModal').then((m) => m.ToolDetailModal),
  { ssr: false, loading: () => null }
)
const RepoDetailModal = dynamic(
  () => import('@/components/detail/RepoDetail').then((m) => m.RepoDetailModal),
  { ssr: false, loading: () => null }
)
const CourseDetailModal = dynamic(
  () => import('@/components/detail/CourseDetail').then((m) => m.CourseDetailModal),
  { ssr: false, loading: () => null }
)

/**
 * Dynamically mounts global modals only when actually opened (or after mount
 * for ReferralDonateModal on non-app pages), keeping them and framer-motion
 * out of the root layout's initial JS bundle.
 */
export function GlobalModals() {
  const {
    paletteOpen,
    setPaletteOpen,
    authModalOpen,
    detailModalToolId,
    detailModalRepoId,
    detailModalCourseId,
  } = useApp()
  const pathname = usePathname()
  const [mountReferral, setMountReferral] = useState(false)
  const [mountCourseModal, setMountCourseModal] = useState(false)

  useEffect(() => {
    if (detailModalCourseId) setMountCourseModal(true)
  }, [detailModalCourseId])

  // Lightweight global Cmd/Ctrl+K shortcut so CommandPalette chunk only
  // downloads when the user actually triggers search.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setPaletteOpen])

  useEffect(() => {
    if (pathname?.startsWith('/chat') || pathname?.startsWith('/admin') || pathname === '/support') return
    // Gate before dynamic import so framer-motion (~114 KB) never downloads on >90% of visits
    try {
      if (sessionStorage.getItem(REFERRAL_MODAL_SESSION_KEY) === 'true') return
      const eligible = shouldShowReferralModal({
        referrer: document.referrer,
        currentHost: window.location.hostname,
        search: window.location.search,
      })
      if (!eligible) return
    } catch {
      return
    }
    const timer = setTimeout(() => setMountReferral(true), 400)
    return () => clearTimeout(timer)
  }, [pathname])

  return (
    <>
      {paletteOpen && <CommandPalette />}
      {authModalOpen && <AuthModal />}
      {mountReferral && <ReferralDonateModal />}
      {detailModalToolId && <ToolDetailModal />}
      {detailModalRepoId && <RepoDetailModal />}
      {mountCourseModal && <CourseDetailModal />}
    </>
  )
}
