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
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeHttpUrl(raw: string, fallback = SITE_URL): string {
  const trimmed = raw.trim()
  if (!trimmed) return fallback
  if (trimmed.startsWith('/')) {
    return `${SITE_URL}${trimmed}`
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
  return { label: 'Paid', bg: '#F1F5F9', fg: '#334155', border: '#CBD5E1' }
}

function briefSummary(item: NewsletterItem): string {
  const tagline = item.tagline.trim()
  const descClean = item.description
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-*•]\s*/g, '')
    .trim()

  if (tagline.length >= 65) {
    return tagline.length > 155 ? `${tagline.slice(0, 152).trimEnd()}…` : tagline
  }
  if (descClean && descClean.toLowerCase() !== tagline.toLowerCase()) {
    const firstSentence = descClean.split(/(?<=[.!?])\s+/)[0] ?? descClean
    const picked = firstSentence.length >= 40 ? firstSentence : descClean
    return picked.length > 165 ? `${picked.slice(0, 162).trimEnd()}…` : picked
  }
  return tagline || descClean
}

function renderItemRow(item: NewsletterItem, accentColor: string, ctaText: string): string {
  const href = escapeHtml(safeHttpUrl(item.pageUrl))
  const logoSrc = escapeHtml(safeHttpUrl(item.logoUrl, `${SITE_URL}/icons/icon-192.png`))
  const name = escapeHtml(item.name)
  const summary = escapeHtml(briefSummary(item))
  const badge = pricingBadgeStyle(item.pricing)
  const categoryLabel = escapeHtml(item.category.replace(/-/g, ' '))

  return `
<tr>
  <td style="padding:0 0 12px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;">
      <tr>
        <td width="64" valign="top" style="padding:16px 0 16px 16px;width:64px;">
          <a href="${href}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-block;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;width:46px;height:46px;border-radius:10px;border:1px solid #E2E8F0;background-color:#F8FAFC;">
              <tr>
                <td align="center" valign="middle" style="padding:5px;">
                  <img src="${logoSrc}" alt="${name}" width="34" height="34" style="display:block;width:34px;height:34px;border-radius:6px;object-fit:contain;border:0;outline:none;" />
                </td>
              </tr>
            </table>
          </a>
        </td>
        <td valign="top" style="padding:14px 16px 14px 10px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:0 0 4px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                <a href="${href}" target="_blank" rel="noopener noreferrer" style="font-size:15px;font-weight:700;color:#0F172A;text-decoration:none;line-height:1.3;">${name}</a>
                &nbsp;
                <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;line-height:1.4;background-color:${badge.bg};color:${badge.fg};border:1px solid ${badge.border};vertical-align:middle;">${badge.label}</span>
                <span style="display:inline-block;padding:2px 6px;font-size:11px;font-weight:500;color:#64748B;text-transform:capitalize;vertical-align:middle;">${categoryLabel}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:2px 0 8px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13.5px;line-height:1.55;color:#475569;">
                ${summary}
              </td>
            </tr>
            <tr>
              <td style="padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                <a href="${href}" target="_blank" rel="noopener noreferrer" style="font-size:12.5px;font-weight:600;color:${accentColor};text-decoration:none;">${escapeHtml(ctaText)} &rarr;</a>
              </td>
            </tr>
          </table>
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
  pillBg: string
  browseUrl: string
  ctaText: string
  items: NewsletterItem[]
}): string {
  if (opts.items.length === 0) return ''

  return `
<tr>
  <td style="padding:26px 28px 6px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td style="padding:0 0 14px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td valign="middle">
                <span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:${opts.pillBg};color:${opts.accentColor};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(opts.pillLabel)}</span>
                <h2 style="margin:8px 0 2px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:20px;font-weight:800;color:#0F172A;letter-spacing:-0.02em;line-height:1.25;">${escapeHtml(opts.title)}</h2>
                <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;color:#64748B;line-height:1.45;">${escapeHtml(opts.subtitle)}</p>
              </td>
              <td align="right" valign="bottom" style="padding-left:12px;white-space:nowrap;">
                <a href="${escapeHtml(safeHttpUrl(opts.browseUrl))}" target="_blank" rel="noopener noreferrer" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12.5px;font-weight:600;color:${opts.accentColor};text-decoration:none;">View all &rarr;</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      ${opts.items.map((item) => renderItemRow(item, opts.accentColor, opts.ctaText)).join('\n')}
    </table>
  </td>
</tr>`
}

export function buildNewsletterHtml(opts: NewsletterTemplateOptions): string {
  const logoUrl = `${SITE_URL}/logo.png`
  const subject = escapeHtml(opts.subject.trim() || 'New AI Tools, Dev Tools & Editing Tools — AIHubTools')
  const preheader = escapeHtml(
    opts.preheader.trim() || 'Freshly vetted AI tools, developer tools, and editing tools curated on AIHubTools.'
  )
  const issueLabel = escapeHtml(opts.issueLabel.trim() || 'AIHUBTOOLS WEEKLY DROP')
  const headline = escapeHtml(opts.headline.trim() || 'Freshly Curated AI, Dev & Editing Tools')
  const intro = escapeHtml(
    opts.intro.trim() ||
      'We hand-picked and verified the most useful new tools added to AIHubTools this week—no hype, no dead links, just practical software you can use today.'
  )
  const ctaLabel = escapeHtml(opts.ctaLabel.trim() || 'Explore Full Directory on AIHubTools')
  const ctaUrl = escapeHtml(safeHttpUrl(opts.ctaUrl || `${SITE_URL}/tools`))

  const summaryParts: string[] = []
  if (opts.aiTools.length > 0) summaryParts.push(`${opts.aiTools.length} AI Tool${opts.aiTools.length === 1 ? '' : 's'}`)
  if (opts.devTools.length > 0) summaryParts.push(`${opts.devTools.length} Dev Tool${opts.devTools.length === 1 ? '' : 's'}`)
  if (opts.editTools.length > 0) summaryParts.push(`${opts.editTools.length} Editing Tool${opts.editTools.length === 1 ? '' : 's'}`)
  const summaryLine = summaryParts.length > 0 ? summaryParts.join(' &middot; ') : 'Hand-picked tools for builders'

  const sectionsHtml = [
    renderSection({
      title: 'New AI Tools',
      subtitle: 'Vetted AI assistants, agents, video, SEO, data, and productivity software.',
      pillLabel: 'AI Tools',
      accentColor: '#EA580C',
      pillBg: '#FFF7ED',
      browseUrl: `${SITE_URL}/tools`,
      ctaText: 'Explore AI Tool',
      items: opts.aiTools,
    }),
    renderSection({
      title: 'Developer Tools',
      subtitle: 'APIs, frameworks, sandboxes, and engineering utilities for faster shipping.',
      pillLabel: 'Dev Tools',
      accentColor: '#2563EB',
      pillBg: '#EFF6FF',
      browseUrl: `${SITE_URL}/dev-tools`,
      ctaText: 'Inspect Dev Tool',
      items: opts.devTools,
    }),
    renderSection({
      title: 'Editing & Creator Tools',
      subtitle: 'Media editors, converters, design studios, and workflow utilities.',
      pillLabel: 'Editing Tools',
      accentColor: '#059669',
      pillBg: '#ECFDF5',
      browseUrl: `${SITE_URL}/edittools`,
      ctaText: 'Open Editing Tool',
      items: opts.editTools,
    }),
  ].join('\n')

  const emptyStateHtml =
    opts.aiTools.length === 0 && opts.devTools.length === 0 && opts.editTools.length === 0
      ? `
<tr>
  <td style="padding:36px 28px;text-align:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;color:#64748B;">
    Select AI tools, Dev tools, or Editing tools from the left panel to populate this newsletter.
  </td>
</tr>`
      : ''

  const unsubscribeHtml =
    opts.includeUnsubscribe !== false
      ? `<p style="margin:12px 0 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11.5px;color:#94A3B8;line-height:1.5;">
          You received this email because you subscribed to AIHubTools updates.
          <a href="{{ unsubscribe_url }}" style="color:#64748B;text-decoration:underline;">Unsubscribe anytime</a>.
        </p>`
      : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;-webkit-font-smoothing:antialiased;">
  <!-- Hidden Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#F1F5F9;">
    <tr>
      <td align="center" style="padding:28px 12px 40px 12px;">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:18px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,0.06);">
          <!-- Top Brand Accent Bar -->
          <tr>
            <td style="height:5px;background:linear-gradient(90deg,#FF6B00 0%,#FB923C 55%,#F59E0B 100%);background-color:#FF6B00;font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Branded Hero Header -->
          <tr>
            <td style="background-color:#0F172A;padding:28px 28px 30px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="padding-bottom:20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle">
                          <a href="${SITE_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-block;">
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                              <tr>
                                <td valign="middle" style="background-color:#FFFFFF;border-radius:10px;padding:4px 8px;">
                                  <img src="${logoUrl}" alt="AIHubTools" width="72" height="36" style="display:block;width:72px;height:36px;object-fit:contain;border:0;" />
                                </td>
                                <td valign="middle" style="padding-left:12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                                  <div style="font-size:17px;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em;line-height:1.1;">AIHubTools</div>
                                  <div style="font-size:11.5px;font-weight:500;color:#94A3B8;margin-top:2px;">aihubtools.ma &middot; AI Hunt</div>
                                </td>
                              </tr>
                            </table>
                          </a>
                        </td>
                        <td align="right" valign="middle">
                          <span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:#1E293B;border:1px solid #334155;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:10.5px;font-weight:700;letter-spacing:0.07em;color:#FDBA74;text-transform:uppercase;">${issueLabel}</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                    <h1 style="margin:0 0 10px 0;font-size:26px;font-weight:800;color:#FFFFFF;letter-spacing:-0.025em;line-height:1.2;">${headline}</h1>
                    <p style="margin:0 0 18px 0;font-size:14.5px;line-height:1.6;color:#CBD5E1;">${intro}</p>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding:7px 14px;border-radius:999px;background-color:#1E293B;border:1px solid #334155;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;font-weight:600;color:#F8FAFC;">
                          &#10024;&nbsp; ${summaryLine}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Tool Sections -->
          ${sectionsHtml}
          ${emptyStateHtml}

          <!-- Bottom Primary CTA Card -->
          <tr>
            <td style="padding:20px 28px 28px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;background-color:#FFF7ED;border:1px solid #FED7AA;border-radius:14px;">
                <tr>
                  <td align="center" style="padding:24px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                    <div style="font-size:16px;font-weight:800;color:#0F172A;margin-bottom:6px;">Discover 2,700+ Vetted AI, Dev &amp; Editing Tools</div>
                    <div style="font-size:13.5px;color:#475569;line-height:1.5;margin-bottom:18px;">Browse by category, filter free &amp; open-source picks, or ask our free AI Career Advisor for a custom stack.</div>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" style="border-radius:10px;background-color:#FF6B00;">
                          <a href="${ctaUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;">${ctaLabel} &rarr;</a>
                        </td>
                      </tr>
                    </table>
                    <div style="margin-top:14px;font-size:12.5px;">
                      <a href="${SITE_URL}/chat" target="_blank" rel="noopener noreferrer" style="color:#EA580C;font-weight:600;text-decoration:none;">Try the Free AI Career Advisor &amp; ATS CV Builder &rarr;</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:22px 28px;text-align:center;">
              <a href="${SITE_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-block;margin-bottom:8px;">
                <img src="${logoUrl}" alt="AIHubTools" width="56" height="28" style="display:block;margin:0 auto;width:56px;height:28px;object-fit:contain;border:0;" />
              </a>
              <p style="margin:4px 0 10px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12.5px;font-weight:600;color:#334155;">
                <a href="${SITE_URL}/tools" style="color:#334155;text-decoration:none;">AI Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/dev-tools" style="color:#334155;text-decoration:none;">Dev Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/edittools" style="color:#334155;text-decoration:none;">Editing Tools</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/courses" style="color:#334155;text-decoration:none;">Courses</a> &nbsp;&middot;&nbsp;
                <a href="${SITE_URL}/chat" style="color:#334155;text-decoration:none;">AI Advisor</a>
              </p>
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11.5px;color:#64748B;">
                &copy; ${new Date().getFullYear()} AIHubTools (AI Hunt) &middot; Curated in Morocco for builders worldwide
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
    `# ${opts.headline.trim() || 'Freshly Curated AI, Dev & Editing Tools'}`,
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
  appendSection('Editing Tools', opts.editTools)

  lines.push(
    `---`,
    `[${opts.ctaLabel.trim() || 'Explore AIHubTools'}](${safeHttpUrl(opts.ctaUrl || `${SITE_URL}/tools`)})`
  )
  return lines.join('\n')
}
