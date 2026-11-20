import 'server-only'
import { SEED_COURSES } from '@/lib/seed/courses'
import type { Course } from '@/types'

const byCategorySlug = new Map<string, Course>()
const bySlug = new Map<string, Course>()

for (const course of SEED_COURSES) {
  byCategorySlug.set(`${course.category}/${course.slug}`, course)
  if (!bySlug.has(course.slug)) bySlug.set(course.slug, course)
}

export function findCourseByCategorySlug(category: string, slug: string): Course | undefined {
  return byCategorySlug.get(`${category}/${slug}`)
}

export function findCourseBySlug(slug: string): Course | undefined {
  return bySlug.get(slug)
}

export const COURSES_COUNT = SEED_COURSES.length
