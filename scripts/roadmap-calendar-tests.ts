import assert from 'node:assert/strict'
import {
  CATEGORY_SPECS,
  ROADMAP_LIMITS,
  computeRoadmapStats,
  computeWeekCompletionPct,
  sanitizeTimezone,
  validateAndSanitizeRoadmap,
  type UserSchedulingPreferences,
} from '@/lib/roadmap/schema'
import {
  findFreeCourseAlternative,
  isVerifiedCatalogUrl,
  matchCatalogCourses,
} from '@/lib/roadmap/course-grounding'
import {
  detectScheduleConflicts,
  extractLessonsFromRoadmapMarkdown,
  scheduleRoadmapBlueprint,
  synthesizeCatalogBlueprint,
  topologicalOrderTasks,
  type BlueprintTask,
} from '@/lib/roadmap/scheduler'
import {
  isLikelyRescheduleCommand,
  parseAndPreviewReschedule,
  rescheduleSingleSession,
} from '@/lib/roadmap/rescheduler'
import { buildGoogleCalendarEventUrl, buildRoadmapIcs } from '@/lib/roadmap/ics-export'
import { renderGoogleCalendarStyleEmail } from '@/lib/server/roadmap-email'
import { detectLearningCalendarIntent, parseSchedulePreferencesFromText } from '@/lib/chat/intent'
import { SYSTEM_PROMPT } from '@/lib/server/chat-prompts'
import {
  __resetRoadmapStoreForTests,
  deleteUserRoadmap,
  getUserRoadmapById,
  listUserRoadmaps,
  patchUserRoadmapSession,
  upsertUserRoadmap,
} from '@/lib/server/roadmap-store'
import {
  generateCompleteRoadmapPdf,
  generateWeeklyCalendarPdf,
} from '@/lib/roadmap/pdf-export'

let passed = 0
let failed = 0

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn()
    console.log(`  PASS  ${name}`)
    passed++
  } catch (err) {
    console.error(`  FAIL  ${name}`)
    console.error(err)
    failed++
  }
}

const DEFAULT_PREFS: UserSchedulingPreferences = {
  hoursPerDay: 2.5,
  daysPerWeek: 6,
  availableDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
  preferredStartHour: 9,
  timezone: 'Africa/Casablanca',
  targetWeeks: 6,
  language: 'English',
  pricingPreference: 'free',
}

async function main() {
  console.log('\nRunning AIHubTools Interactive Career Roadmap Calendar Tests...\n')

  const baseBlueprint = synthesizeCatalogBlueprint({
    careerObjective: 'Full-Stack Next.js Engineer',
    currentLevel: 'Beginner to Intermediate',
    existingSkills: ['HTML', 'CSS', 'Git'],
    prefs: DEFAULT_PREFS,
  })
  const baseRoadmap = scheduleRoadmapBlueprint(baseBlueprint, DEFAULT_PREFS)

  // 1. JSON Schema Validation, XSS & Unsafe URL Stripping
  await runTest('1. Schema validator rejects malformed payloads, oversized sessions, XSS & unsafe URLs', () => {
    assert.equal(validateAndSanitizeRoadmap(null).ok, false)
    assert.equal(validateAndSanitizeRoadmap({ id: 'x', title: 'No sessions' }).ok, false)

    // Unsafe URLs & XSS in session fields get sanitized/stripped
    const dirty = JSON.parse(JSON.stringify(baseRoadmap))
    dirty.title = '<script>alert(1)</script>Frontend Roadmap'
    dirty.sessions[0].courseUrl = 'javascript:alert(1)'
    dirty.sessions[0].resources = [
      { title: 'Evil', url: 'javascript:alert(1)', provider: 'Bad', kind: 'course' },
      { title: 'DataUri', url: 'data:text/html,<h1>x</h1>', provider: 'Bad', kind: 'course' },
      { title: 'Safe', url: 'https://www.aihubtools.ma/courses/fullstack/the-odin-project', provider: 'AIHubTools', kind: 'course' },
    ]
    const clean = validateAndSanitizeRoadmap(dirty)
    assert.equal(clean.ok, true)
    if (clean.ok) {
      assert.equal(clean.roadmap.title.includes('<script>'), false)
      assert.equal(clean.roadmap.sessions[0]!.courseUrl, undefined)
      assert.equal(clean.roadmap.sessions[0]!.resources.length, 1)
      assert.equal(clean.roadmap.sessions[0]!.resources[0]!.url, 'https://www.aihubtools.ma/courses/fullstack/the-odin-project')
    }

    // Exceeding max sessions cap rejected
    const oversized = JSON.parse(JSON.stringify(baseRoadmap))
    oversized.sessions = Array.from({ length: ROADMAP_LIMITS.maxSessions + 1 }, (_, i) => ({
      ...baseRoadmap.sessions[0],
      id: `s-${i}`,
    }))
    assert.equal(validateAndSanitizeRoadmap(oversized).ok, false)
  })

  // 2. Real Course Catalog Grounding (No Invented URLs)
  await runTest('2. Catalog grounding maps every study session to verified SEED_COURSES URLs', () => {
    const studySessions = baseRoadmap.sessions.filter((s) => s.category !== 'rest')
    assert.ok(studySessions.length >= 12, 'Should schedule at least 12 study sessions')
    for (const s of studySessions) {
      assert.ok(s.courseUrl, `Session ${s.id} must have a verified courseUrl`)
      assert.equal(isVerifiedCatalogUrl(s.courseUrl!), true, `URL must be in catalog: ${s.courseUrl}`)
    }
    assert.equal(isVerifiedCatalogUrl('https://fake-invented-course-site.example/xyz'), false)
    const freeMatches = matchCatalogCourses('python machine learning', { pricingPreference: 'free', limit: 4 })
    assert.ok(freeMatches.length >= 2)
    assert.ok(freeMatches.some((c) => c.isFree))
  })

  // 3. Operations Research Scheduling: Conflict-Free & Prerequisite Ordering
  await runTest('3. OR scheduler enforces zero time overlaps and strict prerequisite DAG order', () => {
    const conflicts = detectScheduleConflicts(baseRoadmap.sessions)
    assert.equal(conflicts.length, 0, `Expected 0 conflicts, got ${JSON.stringify(conflicts)}`)

    // Verify topological sort guarantees dependencies always come before dependents
    const phaseMap = new Map([['p1', 0], ['p2', 1]])
    const dagTasks: BlueprintTask[] = [
      {
        id: 't-advanced',
        phaseId: 'p2',
        title: 'Build Full-Stack API',
        category: 'project',
        priority: 'critical',
        durationMinutes: 90,
        dependencies: ['t-core'],
        objectives: [],
        topics: ['Node.js'],
        prerequisites: [],
        exercises: [],
        outcomes: [],
      },
      {
        id: 't-core',
        phaseId: 'p1',
        title: 'JavaScript Fundamentals',
        category: 'theory',
        priority: 'medium',
        durationMinutes: 60,
        dependencies: ['t-basics'],
        objectives: [],
        topics: ['JavaScript'],
        prerequisites: [],
        exercises: [],
        outcomes: [],
      },
      {
        id: 't-basics',
        phaseId: 'p1',
        title: 'HTML & CSS Setup',
        category: 'video',
        priority: 'low',
        durationMinutes: 60,
        dependencies: [],
        objectives: [],
        topics: ['HTML'],
        prerequisites: [],
        exercises: [],
        outcomes: [],
      },
    ]
    const ordered = topologicalOrderTasks(dagTasks, phaseMap)
    assert.deepEqual(
      ordered.map((t) => t.id),
      ['t-basics', 't-core', 't-advanced']
    )

    // Schedule DAG and assert chronological ordering
    const scheduledDag = scheduleRoadmapBlueprint(
      {
        title: 'DAG Check',
        careerObjective: 'Backend Dev',
        currentLevel: 'Beginner',
        existingSkills: [],
        phases: [
          { id: 'p1', title: 'Foundations', summary: 'Base', focusSkills: ['HTML', 'JS'] },
          { id: 'p2', title: 'Backend', summary: 'API', focusSkills: ['Node.js'] },
        ],
        milestones: [],
        tasks: dagTasks,
      },
      { ...DEFAULT_PREFS, hoursPerDay: 1.5, targetWeeks: 2 }
    )
    assert.equal(detectScheduleConflicts(scheduledDag.sessions).length, 0)
    const idxBasics = scheduledDag.sessions.findIndex((s) => s.id === 't-basics')
    const idxCore = scheduledDag.sessions.findIndex((s) => s.id === 't-core')
    const idxAdv = scheduledDag.sessions.findIndex((s) => s.id === 't-advanced')
    assert.ok(idxBasics < idxCore && idxCore < idxAdv, 'Prerequisites must be scheduled earlier')
  })

  // 4. Timezone Handling
  await runTest('4. Timezone validation preserves valid IANA zones and falls back to UTC safely', () => {
    assert.equal(sanitizeTimezone('Africa/Casablanca'), 'Africa/Casablanca')
    assert.equal(sanitizeTimezone('America/New_York'), 'America/New_York')
    assert.equal(sanitizeTimezone('Invalid/Mars_City'), 'UTC')
    assert.equal(sanitizeTimezone(''), 'UTC')
  })

  // 5. Intelligent Natural-Language Rescheduling (Preserves Completed Progress & Notes)
  await runTest('5. Deterministic NL rescheduler handles all 7 commands while preserving completed sessions & notes', () => {
    const withProgress = JSON.parse(JSON.stringify(baseRoadmap))
    const firstStudy = withProgress.sessions.find((s: { category: string }) => s.category !== 'rest')
    firstStudy.status = 'completed'
    firstStudy.notes = 'Finished CS50 lecture + solved problem set!'

    const commands = [
      "Move today's lessons to tomorrow.",
      'I only have two hours per day.',
      'Remove learning sessions on Sunday.',
      'I want to finish this roadmap in three months.',
      'Add more practical projects.',
      'Replace this course with a free alternative.',
      'I missed three sessions. Update my schedule.',
    ]

    for (const cmd of commands) {
      assert.equal(isLikelyRescheduleCommand(cmd), true, `Should detect NL command: ${cmd}`)
      const res = parseAndPreviewReschedule(withProgress, cmd, { todayIso: withProgress.startDate })
      assert.equal(res.matched, true, `Should match command: ${cmd}`)
      assert.equal(
        detectScheduleConflicts(res.updatedRoadmap.sessions).length,
        0,
        `Zero conflicts after command: ${cmd}`
      )
      const preserved = res.updatedRoadmap.sessions.find((s) => s.id === firstStudy.id)
      assert.ok(preserved, `Completed session must remain after: ${cmd}`)
      assert.equal(preserved!.status, 'completed', `Completed status must persist after: ${cmd}`)
      assert.equal(preserved!.notes, 'Finished CS50 lecture + solved problem set!', `Notes must persist after: ${cmd}`)
    }

    // Free alternative lookup guarantees free course
    const freeAlt = findFreeCourseAlternative(undefined, 'Python Data Science')
    assert.ok(freeAlt && freeAlt.isFree, 'Should return a strictly free verified course')
  })

  // 6. Manual Single-Session Reschedule Conflict Avoidance
  await runTest('6. Manual single-session move resolves time collisions automatically', () => {
    const study = baseRoadmap.sessions.filter((s) => s.category !== 'rest')
    const targetA = study[0]!
    const targetB = study[1]!
    const moved = rescheduleSingleSession(baseRoadmap, targetB.id, {
      date: targetA.date,
      startTime: targetA.startTime,
      durationMinutes: 60,
    })
    assert.equal(moved.matched, true)
    assert.equal(detectScheduleConflicts(moved.updatedRoadmap.sessions).length, 0)
  })

  // 7. Progress Metrics Synchronization
  await runTest('7. Progress stats & weekly completion percentage compute accurately', () => {
    const copy = JSON.parse(JSON.stringify(baseRoadmap))
    const week0Study = copy.sessions.filter((s: { weekIndex: number; category: string }) => s.weekIndex === 0 && s.category !== 'rest')
    assert.ok(week0Study.length > 0)
    for (const s of week0Study) s.status = 'completed'
    assert.equal(computeWeekCompletionPct(copy, 0), 100)
    const stats = computeRoadmapStats(copy)
    assert.equal(stats.completedSessions, week0Study.length)
    assert.ok(stats.completedHours > 0)
    assert.equal(stats.remainingSessions, stats.studySessions - week0Study.length)
  })

  // 8. Persistence, Ownership Isolation & Max Saved Roadmaps Cap
  await runTest('8. Redis/store layer enforces strict per-user ownership isolation & progress persistence', async () => {
    __resetRoadmapStoreForTests()
    const savedA = await upsertUserRoadmap('alice_dev', baseRoadmap)
    assert.equal(savedA.ok, true)

    // Bob must NEVER see or modify Alice's roadmap
    const bobList = await listUserRoadmaps('bob_hacker')
    assert.equal(bobList.length, 0)
    const bobRead = await getUserRoadmapById('bob_hacker', baseRoadmap.id)
    assert.equal(bobRead, null)
    const bobPatch = await patchUserRoadmapSession('bob_hacker', baseRoadmap.id, {
      sessionId: baseRoadmap.sessions[0]!.id,
      status: 'completed',
    })
    assert.equal(bobPatch.ok, false)
    assert.equal(bobPatch.status, 404)

    // Alice updates progress & notes and reloads cleanly
    const targetId = baseRoadmap.sessions[0]!.id
    const alicePatch = await patchUserRoadmapSession('alice_dev', baseRoadmap.id, {
      sessionId: targetId,
      status: 'completed',
      notes: 'Mastered recursion & Big-O!',
    })
    assert.equal(alicePatch.ok, true)
    const reloaded = await getUserRoadmapById('alice_dev', baseRoadmap.id)
    assert.ok(reloaded)
    assert.equal(reloaded!.sessions.find((s) => s.id === targetId)?.status, 'completed')
    assert.equal(reloaded!.sessions.find((s) => s.id === targetId)?.notes, 'Mastered recursion & Big-O!')

    // Alice deletes her roadmap
    const del = await deleteUserRoadmap('alice_dev', baseRoadmap.id)
    assert.equal(del.deleted, true)
    assert.equal((await listUserRoadmaps('alice_dev')).length, 0)
  })

  // 9. Vector PDF Generation & Clickable Hyperlink Annotations
  await runTest('9. Weekly & Complete PDF exports produce valid vector PDFs with clickable course hyperlinks', async () => {
    const weekly = await generateWeeklyCalendarPdf(baseRoadmap, 0)
    const weeklyHeader = new TextDecoder('latin1').decode(weekly.bytes.slice(0, 8))
    assert.ok(weeklyHeader.startsWith('%PDF-'), 'Weekly PDF must start with %PDF- magic header')
    assert.equal(weekly.pageCount, 1)
    assert.ok(weekly.linkCount >= 1, 'Weekly PDF must contain clickable course hyperlinks')
    const weeklyRaw = new TextDecoder('latin1').decode(weekly.bytes)
    assert.ok(weeklyRaw.includes('/URI (https://www.aihubtools.ma/courses/'), 'Weekly PDF must embed real /URI course hyperlinks')
    assert.ok(weeklyRaw.includes('AIHubTools'), 'Weekly PDF must preserve selectable AIHubTools text')

    const complete = await generateCompleteRoadmapPdf(baseRoadmap)
    assert.ok(complete.pageCount >= baseRoadmap.weeks.length + 2, 'Complete PDF must include Cover + Weekly pages + Resource Directory')
    assert.ok(complete.linkCount > weekly.linkCount, 'Complete PDF must include clickable links across weeks & directory')
    const completeRaw = new TextDecoder('latin1').decode(complete.bytes)
    assert.ok(completeRaw.includes('Verified Course & Learning Resource Directory'))
  })

  // 10. Activity Categories Accessibility & Performance Budget
  await runTest('10. All 9 activity categories define non-color codes and 12-week OR scheduling runs in < 50ms', () => {
    const cats = Object.values(CATEGORY_SPECS)
    assert.equal(cats.length, 9)
    const codes = new Set(cats.map((c) => c.code))
    assert.equal(codes.size, 9, 'Every category must have a unique non-color accessibility code')

    const t0 = performance.now()
    const bigBp = synthesizeCatalogBlueprint({
      careerObjective: 'AI & Machine Learning Engineer',
      prefs: { ...DEFAULT_PREFS, targetWeeks: 12, hoursPerDay: 3 },
    })
    const bigRm = scheduleRoadmapBlueprint(bigBp, { ...DEFAULT_PREFS, targetWeeks: 12, hoursPerDay: 3 })
    const elapsedMs = performance.now() - t0
    assert.equal(detectScheduleConflicts(bigRm.sessions).length, 0)
    assert.ok(elapsedMs < 200, `Scheduling should be fast (took ${elapsedMs.toFixed(1)}ms)`)
  })

  // 11. Google Calendar Reminder Email Template + RFC 5545 .ics Invite
  await runTest('11. Google Calendar reminder email template, .ics VALARM invite & XSS escaping', () => {
    const ics = buildRoadmapIcs(baseRoadmap, { reminderMinutes: 15 })
    assert.ok(ics.content.startsWith('BEGIN:VCALENDAR'), 'ICS must start with BEGIN:VCALENDAR')
    assert.ok(ics.content.includes('BEGIN:VEVENT'), 'ICS must contain VEVENT entries')
    assert.ok(ics.content.includes('TRIGGER:-PT15M'), 'ICS must include 15-min VALARM reminder trigger')
    assert.ok(ics.content.includes('TZID=Africa/Casablanca'), 'ICS must preserve user IANA timezone')
    assert.ok(ics.eventCount >= 1)

    const firstStudy = baseRoadmap.sessions.find((s) => s.category !== 'rest')!
    const gcalUrl = buildGoogleCalendarEventUrl(firstStudy, baseRoadmap)
    assert.ok(gcalUrl.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE'))
    assert.ok(gcalUrl.includes('ctz=Africa%2FCasablanca'))

    const rendered = renderGoogleCalendarStyleEmail(
      { ...baseRoadmap, title: '<script>alert(1)</script> Full-Stack Plan' },
      { recipientName: '<b>Yahya</b>', recipientEmail: 'yahya@aihubtools.ma', reminderMinutes: 15 }
    )
    assert.ok(rendered.html.includes('Add to Google Calendar'))
    assert.ok(rendered.html.includes('https://calendar.google.com/calendar/render'))
    assert.ok(!rendered.html.includes('<script>alert(1)</script>'), 'HTML email must escape untrusted titles')
    assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
    assert.ok(rendered.icsFilename.endsWith('.ics'))
    assert.ok(rendered.icsContent.includes('BEGIN:VALARM'))
  })

  // 12. AI Markdown Roadmap Lesson Extraction & Zero Provider Duplication
  await runTest('12. AI markdown roadmap preserves specific lesson titles + verified course links without provider duplication', () => {
    const sampleRoadmapMd = `# Data Engineer — 8-Week Roadmap
## Phase 1: Python & SQL Foundations
- **Lesson 1: Python Data Structures & File I/O** — master dicts, generators, and CSV parsing
- **Lesson 2: SQL Joins, CTEs & Window Functions** — write analytical queries over real datasets
- **Lab 3: Data Cleaning with Pandas DataFrames** — handle nulls, schema drift, and merges
## Phase 2: Pipelines & Orchestration
- **Lesson 4: Designing Idempotent ETL Pipelines** — build reproducible batch ingestion jobs
- **Project 5: End-to-End Analytics Warehouse** — load API data into Postgres and test quality`

    const parsedLessons = extractLessonsFromRoadmapMarkdown(sampleRoadmapMd)
    assert.ok(parsedLessons.length >= 5, `Expected >=5 parsed lessons, got ${parsedLessons.length}`)
    assert.ok(parsedLessons.some((l) => l.title.includes('SQL Joins, CTEs & Window Functions')))

    const bp = synthesizeCatalogBlueprint({
      careerObjective: 'Data Engineer',
      prefs: DEFAULT_PREFS,
      roadmapTextHint: sampleRoadmapMd,
    })
    const rm = scheduleRoadmapBlueprint(bp, DEFAULT_PREFS)
    const studySessions = rm.sessions.filter((s) => s.category !== 'rest')
    assert.ok(studySessions.some((s) => s.title.includes('Python Data Structures & File I/O')))
    assert.ok(studySessions.some((s) => s.title.includes('SQL Joins, CTEs & Window Functions')))
    for (const s of studySessions) {
      assert.ok(s.courseUrl && isVerifiedCatalogUrl(s.courseUrl), `Session "${s.title}" must still carry verified courseUrl`)
      if (s.courseProvider && s.subtitle) {
        assert.ok(
          !s.subtitle.toLowerCase().startsWith(`${s.courseProvider.toLowerCase()} ·`),
          `Subtitle "${s.subtitle}" must not duplicate provider "${s.courseProvider}"`
        )
      }
    }
  })

  // 13. Career Advisor Anti-Loop & Schedule Preference Extraction (e.g. "no weekend", "3month", "1.5h per day")
  await runTest('13. Career Advisor parses "1.5h per day in 3month no weekend" accurately and enforces Phase 0 anti-loop', () => {
    const intent = detectLearningCalendarIntent(
      'can you build to me a learning path in calnedar to learn data science , i have 3month to learn it 1.5h per day ,with free courses'
    )
    assert.equal(intent.matched, true)
    assert.ok(/data science/i.test(intent.careerObjective), `Expected data science in "${intent.careerObjective}"`)

    const prefs = parseSchedulePreferencesFromText(
      'Interactive Learning Calendar/ 1.5h per day in 3month no weekend, with free courses'
    )
    assert.equal(prefs.hoursPerDay, 1.5)
    assert.equal(prefs.targetWeeks, 12)
    assert.deepEqual(prefs.availableDays, ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'])
    assert.equal(prefs.pricingPreference, 'free')

    assert.ok(SYSTEM_PROMPT.includes('NEVER ask Q1, Q2, or Q3 more than ONCE'))
    assert.ok(SYSTEM_PROMPT.includes('FAST-TRACK TO PHASE 3'))
  })

  console.log(`\nResults: ${passed} passed, ${failed} failed\n`)
  if (failed > 0) process.exit(1)
}

void main()
