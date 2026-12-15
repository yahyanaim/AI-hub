import { SITE_URL } from '@/lib/site'
import { SEED_TOOLS, SEED_DEV_TOOLS, SEED_REPOS, SEED_COURSES, SEED_OFFERS } from '@/lib/seed'
import { KITS } from '@/lib/kits/catalog'

const NEWSLETTER_CATALOG_LABEL = `${(
  Math.floor(
    (SEED_TOOLS.length +
      SEED_DEV_TOOLS.length +
      SEED_REPOS.length +
      SEED_COURSES.length +
      SEED_OFFERS.length +
      KITS.length) /
      100
  ) * 100
).toLocaleString('en-US')}+`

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

function formatPricingLabel(pricing: string): string {
  const p = pricing.toLowerCase()
  if (p === 'free') return 'Free'
  if (p === 'open-source') return 'Open Source'
  if (p === 'freemium') return 'Freemium'
  return 'Paid'
}

function briefSummary(item: NewsletterItem): string {
  const tagline = item.tagline.trim()
  const descClean = item.description
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-*•]\s*/g, '')
    .trim()

  if (tagline.length >= 55) {
    return tagline.length > 140 ? `${tagline.slice(0, 137).trimEnd()}…` : tagline
  }
  if (descClean && descClean.toLowerCase() !== tagline.toLowerCase()) {
    const firstSentence = descClean.split(/(?<=[.!?])\s+/)[0] ?? descClean
    const picked = firstSentence.length >= 36 ? firstSentence : descClean
    return picked.length > 145 ? `${picked.slice(0, 142).trimEnd()}…` : picked
  }
  return tagline || descClean
}

function renderItemRow(item: NewsletterItem, isLast: boolean, assetBase: string): string {
  const href = escapeHtml(safeHttpUrl(item.pageUrl, SITE_URL, SITE_URL))
  const logoSrc = escapeHtml(safeHttpUrl(item.logoUrl, `${assetBase}/icons/icon-192.png`, assetBase))
  const name = escapeHtml(item.name)
  const summary = escapeHtml(briefSummary(item))
  const pricing = escapeHtml(formatPricingLabel(item.pricing))
  const divider = isLast ? '' : 'border-bottom:1px solid #F1F5F9;'

  return `
<tr>
  <td class="item-row dm-border" style="padding:18px 0;${divider}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
      <tr>
        <td width="52" valign="top" style="width:52px;padding-right:14px;padding-top:2px;">
          <a href="${href}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:40px;height:40px;border-collapse:separate;border-radius:10px;border:1px solid #E5E7EB;background-color:#FFFFFF;">
              <tr>
                <td align="center" valign="middle" style="padding:4px;">
                  <img src="${logoSrc}" alt="${name}" width="30" height="30" style="display:block;width:30px;height:30px;border-radius:6px;object-fit:contain;border:0;outline:none;" />
                </td>
              </tr>
            </table>
          </a>
        </td>
        <td valign="top" style="font-family:${FONT_STACK};">
          <div style="margin:0 0 4px 0;line-height:1.35;">
            <a href="${href}" target="_blank" rel="noopener noreferrer" class="dm-title" style="font-family:${FONT_STACK};font-size:16px;font-weight:700;color:#111827;text-decoration:none;letter-spacing:-0.015em;">${name}</a>
            <span class="dm-muted" style="font-family:${FONT_STACK};font-size:12.5px;font-weight:500;color:#9CA3AF;">&nbsp;&middot;&nbsp;${pricing}</span>
          </div>
          <p class="dm-body" style="margin:0 0 8px 0;font-family:${FONT_STACK};font-size:15px;font-weight:400;line-height:1.55;color:#4B5563;">${summary}</p>
          <a href="${href}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:2px 0;font-family:${FONT_STACK};font-size:13.5px;font-weight:600;color:#FF6B00;text-decoration:none;">Explore &rarr;</a>
        </td>
      </tr>
    </table>
  </td>
</tr>`
}

function renderSection(opts: {
  eyebrow: string
  title: string
  browseUrl: string
  items: NewsletterItem[]
  assetBase: string
}): string {
  if (opts.items.length === 0) return ''

  return `
<tr>
  <td class="m-px" style="padding:28px 32px 4px 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
      <!-- Minimalist Editorial Section Header -->
      <tr>
        <td class="dm-border-strong" style="padding:0 0 12px 0;border-bottom:1px solid #E5E7EB;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
            <tr>
              <td valign="bottom" style="font-family:${FONT_STACK};">
                <div style="margin:0 0 3px 0;font-family:${FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#FF6B00;">
                  &#9679;&nbsp; ${escapeHtml(opts.eyebrow)}
                </div>
                <h2 class="dm-title" style="margin:0;font-family:${FONT_STACK};font-size:20px;font-weight:800;color:#111827;letter-spacing:-0.025em;line-height:1.25;">${escapeHtml(opts.title)}</h2>
              </td>
              <td align="right" valign="bottom" style="padding-left:12px;white-space:nowrap;">
                <a href="${escapeHtml(safeHttpUrl(opts.browseUrl))}" target="_blank" rel="noopener noreferrer" class="dm-muted" style="font-family:${FONT_STACK};font-size:13px;font-weight:600;color:#6B7280;text-decoration:none;">All &rarr;</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <!-- Clean Hairline List -->
      ${opts.items
        .map((item, idx) => renderItemRow(item, idx === opts.items.length - 1, opts.assetBase))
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

  const countParts: string[] = []
  if (opts.aiTools.length > 0) countParts.push(`${opts.aiTools.length} AI`)
  if (opts.devTools.length > 0) countParts.push(`${opts.devTools.length} Dev`)
  if (opts.editTools.length > 0) countParts.push(`${opts.editTools.length} Editing`)
  const summaryLine = countParts.length > 0 ? `${countParts.join(' · ')} tools in this issue` : ''

  const sectionsHtml = [
    renderSection({
      eyebrow: 'AI Tools',
      title: 'New AI Tools',
      browseUrl: `${SITE_URL}/tools`,
      items: opts.aiTools,
      assetBase,
    }),
    renderSection({
      eyebrow: 'Dev Tools',
      title: 'Developer Tools',
      browseUrl: `${SITE_URL}/dev-tools`,
      items: opts.devTools,
      assetBase,
    }),
    renderSection({
      eyebrow: 'Editing Tools',
      title: 'Editing & Creator Tools',
      browseUrl: `${SITE_URL}/edittools`,
      items: opts.editTools,
      assetBase,
    }),
  ].join('\n')

  const emptyStateHtml =
    opts.aiTools.length === 0 && opts.devTools.length === 0 && opts.editTools.length === 0
      ? `
<tr>
  <td class="m-px dm-muted" style="padding:40px 32px;text-align:center;font-family:${FONT_STACK};font-size:15px;color:#6B7280;">
    Pick AI Tools, Dev Tools, or Editing Tools on the left to build your newsletter.
  </td>
</tr>`
      : ''

  const unsubscribeHtml =
    opts.includeUnsubscribe !== false
      ? `<p class="dm-muted" style="margin:12px 0 0 0;font-family:${FONT_STACK};font-size:12px;color:#9CA3AF;line-height:1.5;">
          You received this email because you subscribed to AIHubTools.
          <a href="{{ unsubscribe_url }}" class="dm-muted" style="color:#6B7280;text-decoration:underline;">Unsubscribe</a>
        </p>`
      : ''

  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${subject}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; max-width: 100%; }
    body, table, td, p, a, h1, h2 { font-family: ${FONT_STACK} !important; word-break: break-word; overflow-wrap: anywhere; }

    @media only screen and (max-width: 600px) {
      .outer-wrap { padding: 0 !important; }
      .email-shell { width: 100% !important; max-width: 100% !important; border: 0 !important; border-radius: 0 !important; }
      .m-px { padding-left: 18px !important; padding-right: 18px !important; }
      .m-banner { padding: 0 18px 8px 18px !important; }
      .m-h1 { font-size: 22px !important; line-height: 1.25 !important; }
      .m-cta-btn { display: block !important; width: 100% !important; text-align: center !important; box-sizing: border-box !important; }
    }

    @media (prefers-color-scheme: dark) {
      .dm-bg { background-color: #141417 !important; }
      .dm-card { background-color: #141417 !important; border-color: #27272A !important; }
      .dm-title { color: #F4F4F5 !important; }
      .dm-body { color: #A1A1AA !important; }
      .dm-muted { color: #71717A !important; }
      .dm-border { border-color: #222226 !important; }
      .dm-border-strong { border-color: #2E2E33 !important; }
      .dm-cta-box { background-color: #1B1B1F !important; border-color: #2E2E33 !important; }
      .dm-logo-pill { background-color: #FFFFFF !important; border-radius: 8px !important; padding: 3px 6px !important; }
    }
  </style>
</head>
<body class="dm-bg" style="margin:0;padding:0;background-color:#FFFFFF;font-family:${FONT_STACK};-webkit-font-smoothing:antialiased;">
  <!-- Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="dm-bg" style="width:100%;max-width:100%;background-color:#FFFFFF;border-collapse:collapse;table-layout:fixed;">
    <tr>
      <td align="center" class="outer-wrap" style="padding:0;">
        <!-- Full-Width Minimalist Container (fills Gmail web reading pane & mobile edge-to-edge) -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-shell dm-card" style="width:100%;max-width:100%;margin:0;background-color:#FFFFFF;border:0;border-radius:0;border-collapse:collapse;table-layout:fixed;">

          <!-- Minimalist Masthead -->
          <tr>
            <td class="m-px dm-border" style="padding:22px 32px 18px 32px;border-bottom:1px solid #F1F5F9;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td valign="middle">
                    <a href="${SITE_URL}" target="_blank" rel="noopener noreferrer" class="dm-logo-pill" style="display:inline-block;text-decoration:none;">
                      <img src="${logoUrl}" alt="AIHubTools" width="84" height="42" style="display:block;width:84px;height:42px;object-fit:contain;border:0;" />
                    </a>
                  </td>
                  <td align="right" valign="middle" class="dm-muted" style="font-family:${FONT_STACK};font-size:11.5px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#6B7280;">
                    ${issueLabel}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Editorial Headline & Intro -->
          <tr>
            <td class="m-px" style="padding:28px 32px 20px 32px;font-family:${FONT_STACK};">
              <h1 class="m-h1 dm-title" style="margin:0 0 12px 0;font-family:${FONT_STACK};font-size:26px;font-weight:800;color:#111827;letter-spacing:-0.03em;line-height:1.22;">${headline}</h1>
              <p class="dm-body" style="margin:0;font-family:${FONT_STACK};font-size:15.5px;font-weight:400;line-height:1.65;color:#4B5563;">${intro}</p>
              ${
                summaryLine
                  ? `<p class="dm-muted" style="margin:12px 0 0 0;font-family:${FONT_STACK};font-size:12.5px;font-weight:600;color:#9CA3AF;">${escapeHtml(summaryLine)}</p>`
                  : ''
              }
            </td>
          </tr>

          <!-- Authentic Faceted Vector Art Banner -->
          <tr>
            <td class="m-banner" style="padding:0 32px 8px 32px;">
              <a href="${SITE_URL}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;">
                <img src="${bannerUrl}" alt="AIHubTools — AI Tools, Dev Tools &amp; Editing Tools" style="display:block;width:100%;max-width:100%;height:auto;border-radius:12px;border:1px solid #F1F5F9;" />
              </a>
            </td>
          </tr>

          <!-- Minimalist Tool Sections -->
          ${sectionsHtml}
          ${emptyStateHtml}

          <!-- Single Clean Primary CTA -->
          <tr>
            <td class="m-px" style="padding:28px 32px 32px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="dm-cta-box" style="width:100%;border-collapse:separate;background-color:#FAFAFA;border:1px solid #EAEAEA;border-radius:14px;">
                <tr>
                  <td style="padding:24px 22px;font-family:${FONT_STACK};">
                    <div class="dm-title" style="font-family:${FONT_STACK};font-size:16px;font-weight:700;color:#111827;letter-spacing:-0.015em;margin-bottom:6px;">Want more tools?</div>
                    <p class="dm-body" style="margin:0 0 18px 0;font-family:${FONT_STACK};font-size:14.5px;color:#4B5563;line-height:1.55;">Browse ${NEWSLETTER_CATALOG_LABEL} curated AI tools, dev tools &amp; ${KITS.length} free browser kits on AIHubTools, or ask our free AI Career Advisor for a custom stack.</p>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td align="center" style="border-radius:10px;background-color:#FF6B00;">
                          <a href="${ctaUrl}" target="_blank" rel="noopener noreferrer" class="m-cta-btn" style="display:inline-block;padding:13px 24px;font-family:${FONT_STACK};font-size:14.5px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;line-height:1.2;">${ctaLabel} &rarr;</a>
                        </td>
                      </tr>
                    </table>
                    <div style="margin-top:14px;font-family:${FONT_STACK};font-size:13px;">
                      <a href="${SITE_URL}/chat" target="_blank" rel="noopener noreferrer" style="color:#FF6B00;font-weight:600;text-decoration:none;">Try the Free AI Career Advisor &amp; ATS CV Builder &rarr;</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Minimalist Footer -->
          <tr>
            <td class="m-px dm-border" style="padding:22px 32px 28px 32px;border-top:1px solid #F1F5F9;text-align:center;">
              <p class="dm-body" style="margin:0 0 8px 0;font-family:${FONT_STACK};font-size:13px;font-weight:600;color:#4B5563;line-height:1.8;">
                <a href="${SITE_URL}/tools" class="dm-body" style="color:#4B5563;text-decoration:none;">AI Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/dev-tools" class="dm-body" style="color:#4B5563;text-decoration:none;">Dev Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/edittools" class="dm-body" style="color:#4B5563;text-decoration:none;">Editing Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/courses" class="dm-body" style="color:#4B5563;text-decoration:none;">Courses</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/chat" class="dm-body" style="color:#4B5563;text-decoration:none;">AI Advisor</a>
              </p>
              <p class="dm-muted" style="margin:0;font-family:${FONT_STACK};font-size:12px;color:#9CA3AF;">
                &copy; ${new Date().getFullYear()} AIHubTools &middot; aihubtools.ma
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
