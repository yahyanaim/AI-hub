import { SITE_URL } from '@/lib/site'

export type NewsletterItemKind = 'tool' | 'devtool' | 'edittool'

export interface NewsletterItem {
  id: string
  kind: NewsletterItemKind
  slug: string
  name: string
  tagline: string
  description: string
  logoUrl: string
  category: string
  pricing: string
  createdAt: string
  pageUrl: string
}

export interface NewsletterTemplateOptions {
  subject: string
  preheader: string
  issueLabel: string
  headline: string
  intro: string
  ctaLabel: string
  ctaUrl: string
  aiTools: NewsletterItem[]
  devTools: NewsletterItem[]
  editTools: NewsletterItem[]
  includeUnsubscribe?: boolean
  /** Override origin for local/preview rendering of /logo.png & /newsletter-banner.jpg. */
  assetBaseUrl?: string
}

const FONT_STACK =
  "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeHttpUrl(raw: string, fallback = SITE_URL, baseUrl = SITE_URL): string {
  const trimmed = raw.trim()
  if (!trimmed) return fallback
  if (trimmed.startsWith('/')) {
    return `${baseUrl.replace(/\/$/, '')}${trimmed}`
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
  } catch {
    // fallback below
  }
  return fallback
}

function pricingBadgeStyle(pricing: string): { label: string; bg: string; fg: string; border: string } {
  const p = pricing.toLowerCase()
  if (p === 'free') {
    return { label: 'Free', bg: '#ECFDF5', fg: '#047857', border: '#A7F3D0' }
  }
  if (p === 'open-source') {
    return { label: 'Open Source', bg: '#EFF6FF', fg: '#1D4ED8', border: '#BFDBFE' }
  }
  if (p === 'freemium') {
    return { label: 'Freemium', bg: '#FFF7ED', fg: '#C2410C', border: '#FED7AA' }
  }
  return { label: 'Paid', bg: '#F8FAFC', fg: '#475569', border: '#E2E8F0' }
}

function briefSummary(item: NewsletterItem): string {
  const tagline = item.tagline.trim()
  const descClean = item.description
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-*•]\s*/g, '')
    .trim()

  if (tagline.length >= 60) {
    return tagline.length > 155 ? `${tagline.slice(0, 152).trimEnd()}…` : tagline
  }
  if (descClean && descClean.toLowerCase() !== tagline.toLowerCase()) {
    const firstSentence = descClean.split(/(?<=[.!?])\s+/)[0] ?? descClean
    const picked = firstSentence.length >= 40 ? firstSentence : descClean
    return picked.length > 165 ? `${picked.slice(0, 162).trimEnd()}…` : picked
  }
  return tagline || descClean
}

function renderItemRow(
  item: NewsletterItem,
  accentColor: string,
  ctaText: string,
  isLast: boolean,
  assetBase: string
): string {
  const href = escapeHtml(safeHttpUrl(item.pageUrl, SITE_URL, SITE_URL))
  const logoSrc = escapeHtml(safeHttpUrl(item.logoUrl, `${assetBase}/icons/icon-192.png`, assetBase))
  const name = escapeHtml(item.name)
  const summary = escapeHtml(briefSummary(item))
  const badge = pricingBadgeStyle(item.pricing)
  const categoryLabel = escapeHtml(item.category.replace(/-/g, ' '))
  const divider = isLast ? '' : 'border-bottom:1px solid #F1F5F9;'

  return `
<tr>
  <td style="padding:16px 20px;${divider}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
      <tr>
        <td width="56" valign="top" style="width:56px;padding-right:14px;">
          <a href="${href}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:block;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:44px;height:44px;border-collapse:separate;border-radius:11px;border:1px solid #E5E7EB;background-color:#FFFFFF;">
              <tr>
                <td align="center" valign="middle" style="padding:5px;">
                  <img src="${logoSrc}" alt="${name}" width="32" height="32" style="display:block;width:32px;height:32px;border-radius:6px;object-fit:contain;border:0;outline:none;" />
                </td>
              </tr>
            </table>
          </a>
        </td>
        <td valign="top" style="font-family:${FONT_STACK};">
          <div style="margin:0 0 4px 0;line-height:1.35;">
            <a href="${href}" target="_blank" rel="noopener noreferrer" style="font-family:${FONT_STACK};font-size:15.5px;font-weight:700;color:#0F172A;text-decoration:none;letter-spacing:-0.015em;">${name}</a>
            &nbsp;
            <span style="display:inline-block;padding:1.5px 8px;border-radius:999px;font-family:${FONT_STACK};font-size:10.5px;font-weight:600;line-height:1.45;background-color:${badge.bg};color:${badge.fg};border:1px solid ${badge.border};vertical-align:middle;">${badge.label}</span>
            <span style="display:inline-block;padding-left:4px;font-family:${FONT_STACK};font-size:11px;font-weight:500;color:#94A3B8;text-transform:capitalize;vertical-align:middle;">${categoryLabel}</span>
          </div>
          <p style="margin:0 0 8px 0;font-family:${FONT_STACK};font-size:13.5px;font-weight:400;line-height:1.58;color:#475569;">${summary}</p>
          <a href="${href}" target="_blank" rel="noopener noreferrer" style="font-family:${FONT_STACK};font-size:12.5px;font-weight:600;color:${accentColor};text-decoration:none;">${escapeHtml(ctaText)} &rarr;</a>
        </td>
      </tr>
    </table>
  </td>
</tr>`
}

function renderSection(opts: {
  title: string
  subtitle: string
  pillLabel: string
  accentColor: string
  headerBg: string
  pillBg: string
  pillBorder: string
  browseUrl: string
  ctaText: string
  items: NewsletterItem[]
  assetBase: string
}): string {
  if (opts.items.length === 0) return ''

  return `
<tr>
  <td style="padding:10px 28px 18px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
      <!-- Section Header -->
      <tr>
        <td style="background-color:${opts.headerBg};border-bottom:1px solid #F1F5F9;padding:16px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td valign="middle" style="font-family:${FONT_STACK};">
                <span style="display:inline-block;padding:2.5px 9px;border-radius:999px;background-color:${opts.pillBg};border:1px solid ${opts.pillBorder};color:${opts.accentColor};font-family:${FONT_STACK};font-size:10.5px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(opts.pillLabel)}</span>
                <h2 style="margin:6px 0 2px 0;font-family:${FONT_STACK};font-size:18px;font-weight:800;color:#0F172A;letter-spacing:-0.025em;line-height:1.25;">${escapeHtml(opts.title)}</h2>
                <p style="margin:0;font-family:${FONT_STACK};font-size:12.5px;color:#64748B;line-height:1.45;">${escapeHtml(opts.subtitle)}</p>
              </td>
              <td align="right" valign="bottom" style="padding-left:12px;white-space:nowrap;">
                <a href="${escapeHtml(safeHttpUrl(opts.browseUrl))}" target="_blank" rel="noopener noreferrer" style="font-family:${FONT_STACK};font-size:12px;font-weight:700;color:${opts.accentColor};text-decoration:none;">View all &rarr;</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <!-- Items -->
      ${opts.items
        .map((item, idx) =>
          renderItemRow(item, opts.accentColor, opts.ctaText, idx === opts.items.length - 1, opts.assetBase)
        )
        .join('\n')}
    </table>
  </td>
</tr>`
}

export function buildNewsletterHtml(opts: NewsletterTemplateOptions): string {
  const assetBase = (opts.assetBaseUrl || SITE_URL).replace(/\/$/, '')
  const logoUrl = `${assetBase}/logo.png`
  const bannerUrl = `${assetBase}/newsletter-banner.jpg`

  const subject = escapeHtml(opts.subject.trim() || 'New AI Tools, Dev Tools & Editing Tools — AIHubTools')
  const preheader = escapeHtml(
    opts.preheader.trim() || 'Freshly vetted AI tools, developer tools, and editing tools curated on AIHubTools.'
  )
  const issueLabel = escapeHtml(opts.issueLabel.trim() || 'AIHUBTOOLS DROP')
  const headline = escapeHtml(opts.headline.trim() || 'Fresh AI, Dev & Editing Tools Worth Trying')
  const intro = escapeHtml(
    opts.intro.trim() ||
      'We hand-picked and verified the most useful new tools added to AIHubTools—no hype, no dead links, just practical software you can use today.'
  )
  const ctaLabel = escapeHtml(opts.ctaLabel.trim() || 'Browse All Curated Tools')
  const ctaUrl = escapeHtml(safeHttpUrl(opts.ctaUrl || `${SITE_URL}/tools`))

  const summaryPills: string[] = []
  if (opts.aiTools.length > 0) {
    summaryPills.push(
      `<span style="display:inline-block;padding:5px 12px;margin:0 6px 6px 0;border-radius:999px;background-color:#FFF7ED;border:1px solid #FED7AA;font-family:${FONT_STACK};font-size:12px;font-weight:700;color:#EA580C;">${opts.aiTools.length} AI Tool${opts.aiTools.length === 1 ? '' : 's'}</span>`
    )
  }
  if (opts.devTools.length > 0) {
    summaryPills.push(
      `<span style="display:inline-block;padding:5px 12px;margin:0 6px 6px 0;border-radius:999px;background-color:#EFF6FF;border:1px solid #BFDBFE;font-family:${FONT_STACK};font-size:12px;font-weight:700;color:#2563EB;">${opts.devTools.length} Dev Tool${opts.devTools.length === 1 ? '' : 's'}</span>`
    )
  }
  if (opts.editTools.length > 0) {
    summaryPills.push(
      `<span style="display:inline-block;padding:5px 12px;margin:0 6px 6px 0;border-radius:999px;background-color:#ECFDF5;border:1px solid #A7F3D0;font-family:${FONT_STACK};font-size:12px;font-weight:700;color:#059669;">${opts.editTools.length} Editing Tool${opts.editTools.length === 1 ? '' : 's'}</span>`
    )
  }

  const sectionsHtml = [
    renderSection({
      title: 'New AI Tools',
      subtitle: 'Vetted AI assistants, agents, video, SEO, data, and productivity tools.',
      pillLabel: 'AI Tools',
      accentColor: '#FF6B00',
      headerBg: '#FFFBF7',
      pillBg: '#FFF7ED',
      pillBorder: '#FED7AA',
      browseUrl: `${SITE_URL}/tools`,
      ctaText: 'Explore AI Tool',
      items: opts.aiTools,
      assetBase,
    }),
    renderSection({
      title: 'Developer Tools',
      subtitle: 'APIs, frameworks, cloud sandboxes, and engineering utilities for faster shipping.',
      pillLabel: 'Dev Tools',
      accentColor: '#2563EB',
      headerBg: '#F8FAFF',
      pillBg: '#EFF6FF',
      pillBorder: '#BFDBFE',
      browseUrl: `${SITE_URL}/dev-tools`,
      ctaText: 'Inspect Dev Tool',
      items: opts.devTools,
      assetBase,
    }),
    renderSection({
      title: 'Editing & Creator Tools',
      subtitle: 'Design studios, media editors, converters, and daily creator utilities.',
      pillLabel: 'Editing Tools',
      accentColor: '#059669',
      headerBg: '#F6FDF9',
      pillBg: '#ECFDF5',
      pillBorder: '#A7F3D0',
      browseUrl: `${SITE_URL}/edittools`,
      ctaText: 'Open Editing Tool',
      items: opts.editTools,
      assetBase,
    }),
  ].join('\n')

  const emptyStateHtml =
    opts.aiTools.length === 0 && opts.devTools.length === 0 && opts.editTools.length === 0
      ? `
<tr>
  <td style="padding:36px 28px;text-align:center;font-family:${FONT_STACK};font-size:14px;color:#64748B;">
    Pick AI Tools, Dev Tools, or Editing Tools on the left to build your newsletter.
  </td>
</tr>`
      : ''

  const unsubscribeHtml =
    opts.includeUnsubscribe !== false
      ? `<p style="margin:12px 0 0 0;font-family:${FONT_STACK};font-size:11.5px;color:#94A3B8;line-height:1.5;">
          You received this email because you subscribed to AIHubTools.
          <a href="{{ unsubscribe_url }}" style="color:#64748B;text-decoration:underline;">Unsubscribe</a>
        </p>`
      : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${subject}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
    body, table, td, p, a, h1, h2 { font-family: ${FONT_STACK} !important; }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:${FONT_STACK};-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;">
  <!-- Hidden Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#F8FAFC;">
    <tr>
      <td align="center" style="padding:28px 12px 44px 12px;">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:20px;overflow:hidden;box-shadow:0 12px 36px -14px rgba(15,23,42,0.08);">
          <!-- Top Brand Accent Bar -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#FF6B00 0%,#FB923C 55%,#FDBA74 100%);background-color:#FF6B00;font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Clean Branded Masthead (Matches aihubtools.ma Navbar) -->
          <tr>
            <td style="background-color:#FFFFFF;padding:18px 28px;border-bottom:1px solid #F1F5F9;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle">
                    <a href="${SITE_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-block;">
                      <img src="${logoUrl}" alt="AIHubTools" width="96" height="48" style="display:block;width:96px;height:48px;object-fit:contain;border:0;" />
                    </a>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#FFF7ED;border:1px solid #FED7AA;font-family:${FONT_STACK};font-size:10.5px;font-weight:700;letter-spacing:0.06em;color:#EA580C;text-transform:uppercase;">${issueLabel}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Nano Banana Custom Editorial Hero Banner -->
          <tr>
            <td style="padding:0;background-color:#FFFBF7;border-bottom:1px solid #F1F5F9;">
              <a href="${SITE_URL}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;">
                <img src="${bannerUrl}" alt="AIHubTools — New AI Tools, Dev Tools &amp; Editing Tools" width="640" style="display:block;width:100%;max-width:640px;height:auto;border:0;outline:none;" />
              </a>
            </td>
          </tr>

          <!-- Editorial Headline & Intro -->
          <tr>
            <td style="padding:28px 28px 18px 28px;font-family:${FONT_STACK};">
              <div style="margin:0 0 10px 0;">
                <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#F8FAFC;border:1px solid #E2E8F0;font-family:${FONT_STACK};font-size:11px;font-weight:600;color:#475569;">
                  <span style="color:#10B981;">&#9679;</span>&nbsp; Curated on aihubtools.ma
                </span>
              </div>
              <h1 style="margin:0 0 10px 0;font-family:${FONT_STACK};font-size:27px;font-weight:800;color:#0F172A;letter-spacing:-0.03em;line-height:1.2;">${headline}</h1>
              <p style="margin:0 0 18px 0;font-family:${FONT_STACK};font-size:14.5px;font-weight:400;line-height:1.65;color:#475569;">${intro}</p>
              ${summaryPills.length > 0 ? `<div style="margin:0;">${summaryPills.join('')}</div>` : ''}
            </td>
          </tr>

          <!-- Categorized Tool Sections -->
          ${sectionsHtml}
          ${emptyStateHtml}

          <!-- Bottom Primary CTA Card -->
          <tr>
            <td style="padding:12px 28px 28px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;background:linear-gradient(135deg,#FFF7ED 0%,#FFFFFF 100%);background-color:#FFF7ED;border:1px solid #FED7AA;border-radius:16px;">
                <tr>
                  <td align="center" style="padding:26px 22px;font-family:${FONT_STACK};">
                    <div style="font-family:${FONT_STACK};font-size:17px;font-weight:800;color:#0F172A;letter-spacing:-0.02em;margin-bottom:6px;">Explore 2,700+ Vetted Tools on AIHubTools</div>
                    <div style="font-family:${FONT_STACK};font-size:13.5px;color:#475569;line-height:1.55;margin-bottom:18px;max-width:460px;">Filter free &amp; open-source picks by category, or ask our free AI Career Advisor to recommend the best stack for your goals.</div>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" style="border-radius:10px;background-color:#FF6B00;box-shadow:0 6px 18px rgba(255,107,0,0.24);">
                          <a href="${ctaUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 26px;font-family:${FONT_STACK};font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;">${ctaLabel} &rarr;</a>
                        </td>
                      </tr>
                    </table>
                    <div style="margin-top:14px;font-family:${FONT_STACK};font-size:12.5px;">
                      <a href="${SITE_URL}/chat" target="_blank" rel="noopener noreferrer" style="color:#EA580C;font-weight:600;text-decoration:none;">Try the Free AI Career Advisor &amp; ATS CV Builder &rarr;</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Minimalist Footer -->
          <tr>
            <td style="background-color:#FAFAFA;border-top:1px solid #F1F5F9;padding:24px 28px;text-align:center;">
              <a href="${SITE_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-block;margin-bottom:10px;">
                <img src="${logoUrl}" alt="AIHubTools" width="76" height="38" style="display:block;margin:0 auto;width:76px;height:38px;object-fit:contain;border:0;" />
              </a>
              <p style="margin:0 0 10px 0;font-family:${FONT_STACK};font-size:12.5px;font-weight:600;color:#334155;">
                <a href="${SITE_URL}/tools" style="color:#334155;text-decoration:none;">AI Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/dev-tools" style="color:#334155;text-decoration:none;">Dev Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/edittools" style="color:#334155;text-decoration:none;">Editing Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/courses" style="color:#334155;text-decoration:none;">Courses</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/chat" style="color:#334155;text-decoration:none;">AI Advisor</a>
              </p>
              <p style="margin:0;font-family:${FONT_STACK};font-size:11.5px;color:#64748B;">
                &copy; ${new Date().getFullYear()} AIHubTools (aihubtools.ma) &middot; Curated in Morocco for builders worldwide
              </p>
              ${unsubscribeHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export function buildNewsletterMarkdown(opts: NewsletterTemplateOptions): string {
  const lines: string[] = [
    `![AIHubTools Newsletter](${SITE_URL}/newsletter-banner.jpg)`,
    '',
    `# ${opts.headline.trim() || 'Fresh AI, Dev & Editing Tools Worth Trying'}`,
    '',
    opts.intro.trim(),
    '',
  ]

  const appendSection = (title: string, items: NewsletterItem[]) => {
    if (items.length === 0) return
    lines.push(`## ${title}`, '')
    for (const item of items) {
      const url = safeHttpUrl(item.pageUrl)
      lines.push(`- **[${item.name}](${url})** (${item.pricing}) — ${briefSummary(item)}`)
    }
    lines.push('')
  }

  appendSection('New AI Tools', opts.aiTools)
  appendSection('Developer Tools', opts.devTools)
  appendSection('Editing & Creator Tools', opts.editTools)

  lines.push(
    `---`,
    `[${opts.ctaLabel.trim() || 'Explore AIHubTools'}](${safeHttpUrl(opts.ctaUrl || `${SITE_URL}/tools`)})`
  )
  return lines.join('\n')
}
