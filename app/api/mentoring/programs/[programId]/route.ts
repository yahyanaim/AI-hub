import { NextResponse } from 'next/server'
import { getPublicProgramById } from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: { programId: string } }
) {
  const bundle = await getPublicProgramById(params.programId)
  if (!bundle) {
    return NextResponse.json({ error: 'Program not found.' }, { status: 404 })
  }
  return NextResponse.json(bundle, {
    status: 200,
    headers: {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
    },
  })
}
