import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { SEED_USERS } from '@/lib/seed/users'
import { ProfileView } from '@/components/profile/ProfileView'

export const revalidate = 3600

export async function generateStaticParams() {
  return SEED_USERS.map((user) => ({ username: user.username }))
}

const baseUrl = SITE_URL

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params
  const user = SEED_USERS.find((u) => u.username === username)
  if (!user) return { title: 'User Not Found', robots: { index: false, follow: false } }
  return {
    title: user.displayName,
    description: user.bio ?? `Profile of ${user.displayName} on AIHubTools`,
    openGraph: {
      title: user.displayName,
      description: user.bio ?? `Profile of ${user.displayName} on AIHubTools`,
      type: 'profile',
      url: `${baseUrl}/profile/${user.username}`,
      images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'AIHubTools homepage' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: user.displayName,
      description: user.bio ?? `Profile of ${user.displayName} on AIHubTools`,
      images: [SITE_HERO_IMAGE],
    },
    alternates: { canonical: `${baseUrl}/profile/${user.username}` },
    robots: { index: false, follow: true },
  }
}

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>
}) {
  const { username } = await params
  return <ProfileView username={username} />
}
