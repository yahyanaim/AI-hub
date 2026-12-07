import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ADMIN_COOKIE, verifyAdminJwt } from '@/lib/server/auth'
import { getAdminProfile } from '@/lib/server/admin-profile'
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient'
import type { AdminSectionId } from '@/components/admin/types'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Admin Dashboard',
  robots: { index: false, follow: false },
}

const VALID_SECTIONS: ReadonlySet<AdminSectionId> = new Set<AdminSectionId>([
  'overview',
  'analytics',
  'google-analytics',
  'users',
  'ai-usage',
  'cv-quotas',
  'content',
  'mentoring',
  'newsletter',
  'infrastructure',
  'security',
  'settings',
])

export default async function AdminDashboardSectionPage({
  params,
}: {
  params: Promise<{ section: string }>
}) {
  const { section } = await params
  const cookieStore = await cookies()
  const token = cookieStore.get(ADMIN_COOKIE)?.value
  const admin = await verifyAdminJwt(token)

  if (!admin) {
    redirect('/admin/login')
  }

  const rawSection = section as AdminSectionId
  if (!VALID_SECTIONS.has(rawSection)) {
    redirect('/admin/dashboard')
  }

  const profile = await getAdminProfile(admin.name)

  return (
    <AdminDashboardClient
      adminName={profile.displayName}
      adminRoleTitle={profile.roleTitle}
      initialSection={rawSection}
    />
  )
}
