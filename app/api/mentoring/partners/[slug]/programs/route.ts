import { NextResponse } from 'next/server'
import { listPublicProgramsByPartnerSlug } from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params
  const { partner, programs } = await listPublicProgramsByPartnerSlug(slug)
  if (!partner || programs.length === 0) {
    return NextResponse.json(
      { partner: null, programs: [] },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    )
  }

  return NextResponse.json(
    { partner, programs },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    }
  )
}
