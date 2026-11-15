import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ADMIN_COOKIE, verifyAdminJwt } from '@/lib/server/auth'
import { getAdminProfile } from '@/lib/server/admin-profile'
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Admin Dashboard',
  robots: { index: false, follow: false },
}

export default async function AdminDashboardPage() {
  const cookieStore = cookies()
  const token = cookieStore.get(ADMIN_COOKIE)?.value
  const admin = await verifyAdminJwt(token)

  if (!admin) {
    redirect('/admin/login')
  }

  const profile = await getAdminProfile(admin.name)

  return (
    <AdminDashboardClient
      adminName={profile.displayName}
      adminRoleTitle={profile.roleTitle}
      adminPhone={profile.phone}
      initialSection="overview"
    />
  )
}
