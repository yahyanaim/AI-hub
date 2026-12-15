export type DateRangePreset = 'today' | '7d' | '30d' | '90d' | 'custom'

export type AdminSectionId =
  | 'overview'
  | 'analytics'
  | 'google-analytics'
  | 'users'
  | 'ai-usage'
  | 'cv-quotas'
  | 'content'
  | 'mentoring'
  | 'newsletter'
  | 'infrastructure'
  | 'security'
  | 'settings'

export type DailyMetricRow = {
  date: string
  signups: number
  chat_ok: number
  chat_err: number
  goal_ok: number
  goal_err: number
  cv_ok: number
  cv_blocked_429: number
  cv_refunded: number
  rl_429: number
  bot_403: number
  err_503: number
  conc_429: number
  auth_fail: number
  admin_unauth: number
  pageviews: number
  portfolio_ok: number
  portfolio_err: number
  aiChatTotal: number
  goalMatchTotal: number
  cvUploadsTotal: number
  dau: number
}

export type PeriodTotals = {
  signups: number
  chatOk: number
  chatErr: number
  chatTotal: number
  goalOk: number
  goalErr: number
  goalTotal: number
  cvOk: number
  cvBlocked429: number
  cvRefunded: number
  portfolioOk?: number
  portfolioErr?: number
  rl429: number
  bot403: number
  err503: number
  conc429: number
  authFail: number
  adminUnauth: number
  pageviews: number
  aiTotal: number
  aiSuccessRate: number | null
  apiErrorRate: number | null
}

export type SafeUserSummary = {
  userId?: string
  username: string
  displayName: string
  avatarUrl?: string
  email?: string
  emailVerified?: boolean
  emailVerifiedAt?: string
  createdAt: string
  cvUsedThisMonth: number
  cvMonthlyLimit: number
  portfolioCredits?: number
  portfoliosCount?: number
  disabled?: boolean
}

export type UsersPageResponse = {
  users: SafeUserSummary[]
  total: number
  page: number
  limit: number
  quotaDistribution: { zero: number; partial: number; maxed: number }
  emailDistribution?: { verified: number; unverified: number; missing: number }
}

export type AdminDashboardPayload = {
  generatedAt: string
  range: {
    preset: DateRangePreset
    from: string
    to: string
    daysCount: number
    trackingStartedAt: string | null
  }
  overview: {
    totalRegisteredUsers: number
    indexedAccountsCount: number
    totalVisitors: number
    activeUsers: { liveNow: number; dau: number; wau: number; mau: number }
    totals: PeriodTotals
    previousTotals: PeriodTotals | null
  }
  series: DailyMetricRow[]
  aiUsage: {
    limits: {
      globalDailyLimit: number
      globalMonthlyLimit: number
      globalMaxConcurrent: number
      cvMonthlyLimit: number
      cvIpMonthlyLimit: number
      cvAbusePerMinuteLimit: number
      chatPerMinuteLimit: number
      chatPerHourLimit: number
      chatPerDayLimit: number
      chatPerMonthLimit: number
      chatMaxConcurrent: number
      goalPerMinuteLimit: number
      goalPerDayLimit: number
      goalPerMonthLimit: number
      goalMaxConcurrent: number
      goalCacheTtlSeconds: number
    }
    globalDailyUsed: number
    globalMonthlyUsed: number
    chatDailyUsed: number
    chatMonthlyUsed: number
    goalDailyUsed: number
    goalMonthlyUsed: number
    emergencyDisabled: boolean
    chatLocked: boolean
  }
  cvQuotas: {
    monthlyLimitPerUser: number
    ipMonthlyLimit: number
    nextResetAt: string
    pendingReservations: number
    quotaDistribution: { zero: number; partial: number; maxed: number }
    accountsAtLimit: number
  }
  portfolioStats: {
    generatedInRange: number
    errorsInRange: number
    totalSaved: number
    usersWithPortfolios: number
    portfoliosWithPhoto: number
    totalHtmlBytes: number
    totalCreditsRemaining: number
    usersWithCredits: number
    requestsPending: number
    requestsApproved: number
    requestsRejected: number
    estimatedRevenueUsd: number
    cvPackApproved: number
    promoRedemptionsTotal: number
    promoBannerEnabled?: boolean
    promoCodes: Array<{
      code: string
      displayCode: string
      credits: number
      cvCredits?: number
      priceLabel?: string
      badgeText?: string
      bannerMessage?: string
      showOnBanner?: boolean
      active: boolean
      expiresAt: string
      redemptions: number
      maxRedemptions: number | null
    }>
  }
  usersPreview: UsersPageResponse
  content: {
    counts: {
      tools: number
      devTools: number
      repos: number
      courses: number
      offers: number
      total: number
    }
    toolCategories: Array<{ category: string; count: number }>
    devToolCategories: Array<{ category: string; count: number }>
    pushSubscribers: number
    lastBroadcastAt: string | null
  }
  topPages: Array<{ path: string; views: number }>
  toolUsage?: {
    topKits: Array<{ slug: string; uses: number }>
    topTools: Array<{ slug: string; uses: number }>
    distinctKitsUsed: number
    distinctToolsUsed: number
    totalKitUses: number
    totalToolViews: number
  }
  infrastructure: {
    vercel: {
      plan: string
      meteredBudgetUsd: number
      environment: string
      region: string
      commitSha: string | null
      buildTime: string | null
      billingApiConnected: boolean
      billingNote: string
      currentMonthChargesUsd: number | null
      recentDeployments: Array<{
        uid: string
        url: string | null
        state: string
        target: string | null
        createdAt: number
        buildDurationSec: number | null
        commitSha: string | null
        commitMessage: string | null
      }>
    }
    redis: {
      configured: boolean
      healthy: boolean
      latencyMs: number | null
      failClosed: boolean
    }
    cloudinary: {
      configured: boolean
      cloudName: string | null
      healthy: boolean
      plan: string | null
      storageUsedBytes: number | null
      storageLimitBytes: number | null
      objectsCount: number | null
      bandwidthUsedBytes: number | null
    }
    aiProvider: {
      configured: boolean
      provider: string
      billingApiConnected: boolean
      billingNote: string
    }
  }
  controls: {
    chatLocked: boolean
    recoveryUsed: boolean
    pushSubscribers: number
    lastBroadcastAt: string | null
  }
  chatSync: {
    gets: number
    notModified304: number
    writes: number
    errors: number
    rateLimited429: number
    avgPayloadBytes: number
    maxPayloadBytes: number
    totalStoredBytes: number
    compressionSavedPct: number
  }
  emailService?: {
    provider: 'resend' | 'none'
    configured: boolean
    fromAddress: string
    dailyUsed: number
    dailyLimit: number
    monthlyUsed?: number
    monthlyLimit?: number
    freeTierNote: string
    recentLogs: Array<{
      id: string
      category: 'verification' | 'password_reset' | 'calendar_reminder' | 'mentoring' | 'admin_test'
      to: string
      subject: string
      provider: 'resend' | 'none'
      status: 'sent' | 'queued_no_provider' | 'quota_exceeded' | 'failed'
      error?: string
      createdAt: string
    }>
  }
  roadmapsStats?: {
    totalCalendars: number
    usersWithCalendars: number
    totalSessions: number
    completedSessions: number
    completionPct: number
    recentCalendars: Array<{
      id: string
      owner: string
      title: string
      careerObjective: string
      weeksCount: number
      studySessions: number
      completedSessions: number
      completionPct: number
      updatedAt: string
    }>
  }
  auditLogs?: Array<{
    id: string
    at: string
    action: string
    target?: string
    details?: string
  }>
}

export type GscDashboardPayload = {
  configured: boolean
  siteUrl: string
  serviceAccountEmail?: string
  range: {
    startDate: string
    endDate: string
    days: number
  }
  fetchedAt: string
  cached?: boolean
  error?: string
  summary: {
    clicks: number
    impressions: number
    ctr: number
    position: number
  }
  daily: Array<{
    date: string
    clicks: number
    impressions: number
    ctr: number
    position: number
  }>
  topQueries: Array<{
    query: string
    clicks: number
    impressions: number
    ctr: number
    position: number
  }>
  topPages: Array<{
    path: string
    url: string
    clicks: number
    impressions: number
    ctr: number
    position: number
  }>
  devices: Array<{
    device: string
    clicks: number
    impressions: number
    ctr: number
    position: number
  }>
  countries: Array<{
    country: string
    clicks: number
    impressions: number
    ctr: number
    position: number
  }>
}
