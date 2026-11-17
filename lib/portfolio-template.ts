export type PortfolioExperienceItem = {
  company: string
  role: string
  meta: string
  dates: string
  url?: string
}

export type PortfolioProjectItem = {
  name: string
  description: string
  tags: string[]
  liveUrl?: string
  codeUrl?: string
  imageUrl?: string
}

export type PortfolioAchievementItem = {
  title: string
  date: string
  note: string
}

export type PortfolioProfileData = {
  fullName: string
  brandMark: string
  roles: string[]
  email?: string
  phone?: string
  location?: string
  githubUrl?: string
  linkedinUrl?: string
  websiteUrl?: string
  twitterUrl?: string
  aboutBullets: Array<{ text: string; highlights?: string[] }>
  experiences: PortfolioExperienceItem[]
  projects: PortfolioProjectItem[]
  skills: string[]
  achievements: PortfolioAchievementItem[]
  vennLabels: [string, string, string, string]
  ctaText?: string
  ctaButtonText?: string
  cursorGreeting?: string
  activityScoreHint?: number
}

const DEVICON_MAP: Record<string, { icon: string; color: string }> = {
  typescript: { icon: 'typescript/typescript-original.svg', color: '#3178c6' },
  ts: { icon: 'typescript/typescript-original.svg', color: '#3178c6' },
  javascript: { icon: 'javascript/javascript-original.svg', color: '#f7df1e' },
  js: { icon: 'javascript/javascript-original.svg', color: '#f7df1e' },
  html: { icon: 'html5/html5-original.svg', color: '#e34f26' },
  html5: { icon: 'html5/html5-original.svg', color: '#e34f26' },
  css: { icon: 'css3/css3-original.svg', color: '#1572b6' },
  css3: { icon: 'css3/css3-original.svg', color: '#1572b6' },
  react: { icon: 'react/react-original.svg', color: '#61dafb' },
  'react.js': { icon: 'react/react-original.svg', color: '#61dafb' },
  'react native': { icon: 'react/react-original.svg', color: '#61dafb' },
  nextjs: { icon: 'nextjs/nextjs-original.svg', color: '#000000' },
  'next.js': { icon: 'nextjs/nextjs-original.svg', color: '#000000' },
  tailwind: { icon: 'tailwindcss/tailwindcss-original.svg', color: '#06b6d4' },
  'tailwind css': { icon: 'tailwindcss/tailwindcss-original.svg', color: '#06b6d4' },
  tailwindcss: { icon: 'tailwindcss/tailwindcss-original.svg', color: '#06b6d4' },
  nodejs: { icon: 'nodejs/nodejs-original.svg', color: '#339933' },
  'node.js': { icon: 'nodejs/nodejs-original.svg', color: '#339933' },
  node: { icon: 'nodejs/nodejs-original.svg', color: '#339933' },
  express: { icon: 'express/express-original.svg', color: '#64748b' },
  'express.js': { icon: 'express/express-original.svg', color: '#64748b' },
  postgresql: { icon: 'postgresql/postgresql-original.svg', color: '#336791' },
  postgres: { icon: 'postgresql/postgresql-original.svg', color: '#336791' },
  mongodb: { icon: 'mongodb/mongodb-original.svg', color: '#47a248' },
  redis: { icon: 'redis/redis-original.svg', color: '#dc382d' },
  prisma: { icon: 'prisma/prisma-original.svg', color: '#2d3748' },
  git: { icon: 'git/git-original.svg', color: '#f05032' },
  github: { icon: 'github/github-original.svg', color: '#64748b' },
  docker: { icon: 'docker/docker-original.svg', color: '#2496ed' },
  figma: { icon: 'figma/figma-original.svg', color: '#f24e1e' },
  python: { icon: 'python/python-original.svg', color: '#3776ab' },
  java: { icon: 'java/java-original.svg', color: '#ea2d2e' },
  c: { icon: 'c/c-original.svg', color: '#555555' },
  'c++': { icon: 'cplusplus/cplusplus-original.svg', color: '#00599c' },
  'c#': { icon: 'csharp/csharp-original.svg', color: '#239120' },
  go: { icon: 'go/go-original.svg', color: '#00add8' },
  golang: { icon: 'go/go-original.svg', color: '#00add8' },
  rust: { icon: 'rust/rust-original.svg', color: '#dea584' },
  php: { icon: 'php/php-original.svg', color: '#777bb4' },
  laravel: { icon: 'laravel/laravel-original.svg', color: '#ff2d20' },
  vue: { icon: 'vuejs/vuejs-original.svg', color: '#4fc08d' },
  'vue.js': { icon: 'vuejs/vuejs-original.svg', color: '#4fc08d' },
  angular: { icon: 'angularjs/angularjs-original.svg', color: '#dd0031' },
  svelte: { icon: 'svelte/svelte-original.svg', color: '#ff3e00' },
  vite: { icon: 'vitejs/vitejs-original.svg', color: '#646cff' },
  mysql: { icon: 'mysql/mysql-original.svg', color: '#4479a1' },
  sqlite: { icon: 'sqlite/sqlite-original.svg', color: '#003b57' },
  supabase: { icon: 'supabase/supabase-original.svg', color: '#3ecf8e' },
  firebase: { icon: 'firebase/firebase-original.svg', color: '#ffca28' },
  aws: { icon: 'amazonwebservices/amazonwebservices-original-wordmark.svg', color: '#ff9900' },
  linux: { icon: 'linux/linux-original.svg', color: '#fcc624' },
  kubernetes: { icon: 'kubernetes/kubernetes-original.svg', color: '#326ce5' },
  graphql: { icon: 'graphql/graphql-plain.svg', color: '#e10098' },
  django: { icon: 'django/django-plain.svg', color: '#092e20' },
  fastapi: { icon: 'fastapi/fastapi-original.svg', color: '#009688' },
  flask: { icon: 'flask/flask-original.svg', color: '#64748b' },
  spring: { icon: 'spring/spring-original.svg', color: '#6db33f' },
  'spring boot': { icon: 'spring/spring-original.svg', color: '#6db33f' },
  flutter: { icon: 'flutter/flutter-original.svg', color: '#02569b' },
  dart: { icon: 'dart/dart-original.svg', color: '#0175c2' },
  kotlin: { icon: 'kotlin/kotlin-original.svg', color: '#7f52ff' },
  swift: { icon: 'swift/swift-original.svg', color: '#f05138' },
  pytorch: { icon: 'pytorch/pytorch-original.svg', color: '#ee4c2c' },
  tensorflow: { icon: 'tensorflow/tensorflow-original.svg', color: '#ff6f00' },
  pandas: { icon: 'pandas/pandas-original.svg', color: '#150458' },
  numpy: { icon: 'numpy/numpy-original.svg', color: '#013243' },
  vercel: { icon: 'vercel/vercel-original.svg', color: '#64748b' },
  sass: { icon: 'sass/sass-original.svg', color: '#cc6699' },
  redux: { icon: 'redux/redux-original.svg', color: '#764abc' },
}

const FALLBACK_PROJECT_COVERS = [
  'https://images.unsplash.com/photo-1551650975-87deedd944c3?w=800&h=500&fit=crop',
  'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800&h=500&fit=crop',
  'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&h=500&fit=crop',
  'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=800&h=500&fit=crop',
]

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeHref(raw: string | undefined, fallback = '#'): string {
  const s = (raw || '').trim()
  if (!s) return fallback
  if (s.startsWith('#') || s.startsWith('mailto:')) return escapeHtml(s)
  if (/^https?:\/\//i.test(s)) return escapeHtml(s)
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return escapeHtml(`https://${s}`)
  return fallback
}

function isValidImageDataUrl(raw: string | undefined): raw is string {
  return Boolean(raw && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(raw.trim()))
}

function initialsFrom(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'ME'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] || ''}${parts[parts.length - 1]![0] || ''}`.toUpperCase()
}

function buildIllustratedAvatarDataUri(name: string): string {
  const initials = initialsFrom(name)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#18181b"/>
      <stop offset="100%" stop-color="#27272a"/>
    </linearGradient>
    <pattern id="d" width="12" height="12" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" fill="rgba(255,255,255,0.14)"/>
    </pattern>
  </defs>
  <rect width="160" height="160" fill="url(#g)"/>
  <rect width="160" height="160" fill="url(#d)"/>
  <circle cx="80" cy="64" r="24" fill="#fafafa" opacity="0.92"/>
  <path d="M36 144c4-26 24-38 44-38s40 12 44 38" fill="#fafafa" opacity="0.92"/>
  <text x="80" y="72" text-anchor="middle" font-family="monospace" font-weight="700" font-size="20" fill="#18181b">${escapeHtml(initials)}</text>
</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function buildPhotoFallbackDataUri(name: string): string {
  const initials = initialsFrom(name)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f97316"/>
      <stop offset="100%" stop-color="#ea580c"/>
    </linearGradient>
  </defs>
  <rect width="160" height="160" fill="url(#bg)"/>
  <text x="80" y="92" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="48" fill="#ffffff">${escapeHtml(initials)}</text>
</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function lookupDevicon(skill: string): { iconUrl: string | null; color: string } {
  const key = skill.trim().toLowerCase()
  const exact = DEVICON_MAP[key]
  if (exact) {
    return {
      iconUrl: `https://cdn.jsdelivr.net/gh/devicons/devicon/icons/${exact.icon}`,
      color: exact.color,
    }
  }
  for (const [k, v] of Object.entries(DEVICON_MAP)) {
    if (key.includes(k) && k.length >= 3) {
      return {
        iconUrl: `https://cdn.jsdelivr.net/gh/devicons/devicon/icons/${v.icon}`,
        color: v.color,
      }
    }
  }
  const palette = ['#f97316', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6']
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return { iconUrl: null, color: palette[h % palette.length]! }
}

function renderAboutBullet(item: { text: string; highlights?: string[] }): string {
  let html = escapeHtml(item.text)
  const highlights = (item.highlights || []).filter((h) => h.trim().length > 1)
  for (const h of highlights.slice(0, 3)) {
    const escapedH = escapeHtml(h.trim())
    const idx = html.toLowerCase().indexOf(escapedH.toLowerCase())
    if (idx !== -1) {
      const originalSlice = html.slice(idx, idx + escapedH.length)
      html = `${html.slice(0, idx)}<b>${originalSlice}</b>${html.slice(idx + escapedH.length)}`
    }
  }
  return `      <li>${html}</li>`
}

function computeSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function renderPortfolioHtml(
  profile: PortfolioProfileData,
  options: { photoDataUrl?: string | null } = {}
): string {
  const fullName = profile.fullName.trim() || 'Your Name'
  const brandMark = (profile.brandMark || fullName.split(/\s+/)[0] || 'PORTFOLIO').toUpperCase().slice(0, 14)
  const roles = profile.roles.length > 0 ? profile.roles.slice(0, 4) : ['Software Engineer']
  const mailHref = profile.email ? `mailto:${escapeHtml(profile.email.trim())}` : '#contact'
  const githubHref = safeHref(profile.githubUrl, '#contact')
  const linkedinHref = safeHref(profile.linkedinUrl, '#contact')
  const websiteHref = safeHref(profile.websiteUrl || profile.twitterUrl, '#contact')
  const hasRealPhoto = isValidImageDataUrl(options.photoDataUrl ?? undefined)
  const illustratedSrc = buildIllustratedAvatarDataUri(fullName)
  const photoSrc = hasRealPhoto ? options.photoDataUrl! : buildPhotoFallbackDataUri(fullName)
  const vennAvatarSrc = hasRealPhoto ? options.photoDataUrl! : illustratedSrc

  const aboutHtml = (
    profile.aboutBullets.length > 0
      ? profile.aboutBullets
      : [
          {
            text: `I'm ${fullName.split(/\s+/)[0]} — a builder focused on clean engineering, reliable architecture, and crisp user experiences.`,
            highlights: ['clean engineering', 'reliable architecture'],
          },
        ]
  )
    .slice(0, 4)
    .map(renderAboutBullet)
    .join('\n')

  const experiencesHtml = (
    profile.experiences.length > 0
      ? profile.experiences
      : [
          {
            company: 'Independent Builder',
            role: roles[0] || 'Engineer',
            meta: `${roles[0] || 'Engineer'} · Remote`,
            dates: 'Present',
          },
        ]
  )
    .slice(0, 6)
    .map((exp) => {
      const mono = escapeHtml(initialsFrom(exp.company))
      const compUrl = safeHref(exp.url, '#projects')
      return `    <div class="exp-row">
      <div class="exp-logo">${mono}</div>
      <div class="exp-main">
        <div><a href="${compUrl}"${exp.url ? ' target="_blank" rel="noopener noreferrer"' : ''} class="exp-company">${escapeHtml(exp.company)}</a><div class="exp-meta">${escapeHtml(exp.meta || exp.role)}</div></div>
        <div class="exp-date">${escapeHtml(exp.dates)}</div>
      </div>
    </div>`
    })
    .join('\n')

  const projectsHtml = (
    profile.projects.length > 0
      ? profile.projects
      : [
          {
            name: 'Featured Project',
            description: 'End-to-end application engineered with clean architecture and responsive design.',
            tags: profile.skills.slice(0, 4),
          },
        ]
  )
    .slice(0, 4)
    .map((proj, idx) => {
      const thumb = safeHref(proj.imageUrl, FALLBACK_PROJECT_COVERS[idx % FALLBACK_PROJECT_COVERS.length]!)
      const liveHref = proj.liveUrl ? safeHref(proj.liveUrl) : ''
      const codeHref = proj.codeUrl ? safeHref(proj.codeUrl) : githubHref !== '#contact' ? githubHref : ''
      const tagsHtml = (proj.tags || [])
        .slice(0, 5)
        .map((tag) => {
          const d = lookupDevicon(tag)
          const iconHtml = d.iconUrl
            ? `<img src="${d.iconUrl}" width="10" height="10" alt="" />`
            : `<span style="width:6px;height:6px;border-radius:99px;background:${d.color};display:inline-block"></span>`
          return `            <span class="tag">${iconHtml}${escapeHtml(tag)}</span>`
        })
        .join('\n')

      return `      <div class="proj-card">
        <div class="proj-thumb"><img src="${thumb}" alt="${escapeHtml(proj.name)} preview" loading="lazy" /></div>
        <div class="proj-body">
          <div class="proj-head"><span class="proj-name">${escapeHtml(proj.name)}</span>
            <div class="proj-links">${liveHref ? `<a href="${liveHref}" target="_blank" rel="noopener noreferrer" class="link-pill">Live</a>` : ''}${codeHref ? `<a href="${codeHref}" target="_blank" rel="noopener noreferrer" class="link-pill">Code</a>` : '<a href="#contact" class="link-pill">Details</a>'}</div>
          </div>
          <p class="proj-desc">${escapeHtml(proj.description)}</p>
          <div class="tag-row">
${tagsHtml}
          </div>
        </div>
      </div>`
    })
    .join('\n')

  const skillItemsJson = JSON.stringify(
    (profile.skills.length > 0 ? profile.skills : ['TypeScript', 'React', 'Next.js', 'Node.js'])
      .slice(0, 24)
      .map((s) => {
        const d = lookupDevicon(s)
        return { name: s, iconUrl: d.iconUrl, color: d.color }
      })
  )

  const achievementsHtml = (
    profile.achievements.length > 0
      ? profile.achievements
      : [
          {
            title: 'Engineering & Continuous Learning',
            date: String(new Date().getFullYear()),
            note: 'Delivering production software and expanding core technical foundations.',
          },
        ]
  )
    .slice(0, 6)
    .map(
      (a) => `      <li class="ms-item">
        <div class="ms-row">
          <span class="ms-dot"></span>
          <div style="flex:1; min-width:0;">
            <div class="ms-head">
              <h3 class="ms-title">${escapeHtml(a.title)}</h3>
              <span class="ms-date">${escapeHtml(a.date)}</span>
            </div>
            <p class="ms-note">${escapeHtml(a.note)}</p>
          </div>
        </div>
      </li>`
    )
    .join('\n')

  const venn = profile.vennLabels || [
    'System Architecture',
    'Product Engineering',
    'UI / Craft',
    'Problem Solving & Delivery',
  ]
  const ctaText = profile.ctaText || "Still reading? That means something clicked. Let's talk."
  const ctaBtn = profile.ctaButtonText || 'Book a free call'
  const cursorGreeting = (profile.cursorGreeting || 'hi').slice(0, 12)
  const heatSeed = computeSeed(`${fullName}|${profile.skills.join(',')}`) + (profile.activityScoreHint ?? 0)
  const year = new Date().getFullYear()

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(fullName)} — Portfolio</title>
<link rel="preconnect" href="https://api.fontshare.com" />
<link rel="preconnect" href="https://cdn.fontshare.com" crossorigin />
<link rel="stylesheet" href="https://api.fontshare.com/v2/css?f%5B%5D=satoshi@variable&display=swap" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@500;700&family=JetBrains+Mono&display=swap" rel="stylesheet" />
<style>
  :root {
    --base: oklch(1 0 0);
    --base-foreground: oklch(0.145 0 0);
    --content-width: 715px;
    --background: var(--base);
    --foreground: var(--base-foreground);
    --muted: color-mix(in oklab, var(--base-foreground) 3.5%, var(--base));
    --muted-foreground: color-mix(in oklab, var(--base-foreground) 52%, var(--base));
    --border: color-mix(in oklab, var(--base-foreground) 9%, var(--base));
    --dot-ink: 115 115 115;
    --contrib-0: color-mix(in oklab, var(--base-foreground) 6%, var(--base));
    --contrib-1: oklch(0.91 0.083 152);
    --contrib-2: oklch(0.83 0.128 152);
    --contrib-3: oklch(0.73 0.155 151);
    --contrib-4: oklch(0.63 0.162 150);
    color-scheme: light;
  }
  html.dark {
    --base: oklch(0.145 0 0);
    --base-foreground: oklch(0.985 0 0);
    --background: var(--base);
    --foreground: var(--base-foreground);
    --muted: color-mix(in oklab, var(--base-foreground) 9%, var(--base));
    --muted-foreground: color-mix(in oklab, var(--base-foreground) 67%, var(--base));
    --border: oklch(from var(--base-foreground) l c h / 12%);
    --dot-ink: 255 255 255;
    --contrib-0: color-mix(in oklab, var(--base-foreground) 8%, var(--base));
    --contrib-1: oklch(0.42 0.087 152);
    --contrib-2: oklch(0.55 0.128 152);
    --contrib-3: oklch(0.68 0.165 151);
    --contrib-4: oklch(0.82 0.185 150);
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0; background: var(--background); color: var(--foreground);
    font-family: "Satoshi", -apple-system, BlinkMacSystemFont, sans-serif; transition: background .2s, color .2s;
  }
  .rail { max-width: var(--content-width); margin: 0 auto; border-left: 1px solid var(--border); border-right: 1px solid var(--border); }
  .px { padding-left: 24px; padding-right: 24px; }
  .line-b { border-bottom: 1px solid var(--border); }
  .line-t { border-top: 1px solid var(--border); }

  header.nav { position: sticky; top: 0; z-index: 40; border-bottom: 1px solid var(--border); background: color-mix(in oklab, var(--background) 85%, transparent); backdrop-filter: blur(8px); }
  .nav-inner { max-width: var(--content-width); margin: 0 auto; padding: 14px 24px; display: flex; align-items: center; justify-content: space-between; }
  .brand { font-family: "Pixelify Sans", monospace; font-weight: 700; letter-spacing: 0.04em; font-size: 17px; text-decoration: none; color: var(--foreground); }
  .nav-right { display: flex; align-items: center; gap: 14px; }
  .nav-links { display: flex; gap: 18px; font-size: 14px; font-weight: 400; color: var(--foreground); }
  .nav-links a { color: inherit; text-decoration: none; text-underline-offset: 5px; }
  .nav-links a:hover { text-decoration: underline; }
  .search-pill { display: flex; align-items: center; gap: 6px; border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; font-size: 12px; color: var(--muted-foreground); background: transparent; cursor: pointer; }
  .icon-toggle-pill { display: flex; align-items: center; gap: 2px; border-radius: 999px; background: color-mix(in oklab, var(--foreground) 5%, transparent); padding: 2px; }
  .icon-btn { width: 28px; height: 28px; border-radius: 999px; border: none; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; color: color-mix(in oklab, var(--foreground) 75%, transparent); }
  .icon-btn:hover { background: color-mix(in oklab, var(--foreground) 6%, transparent); }
  .icon-btn.muted { opacity: 0.45; }

  .dot-band { height: 130px; position: relative; overflow: hidden; }
  .dot-band canvas { width: 100%; height: 100%; display: block; }

  .profile-row { display: flex; align-items: flex-start; gap: 18px; padding: 28px 24px 20px; }
  .avatar-box { border: 1px solid var(--border); border-radius: 8px; padding: 2.7px; width: fit-content; }
  .avatar { position: relative; width: 80px; height: 80px; box-sizing: border-box; border-radius: 7px; border: 1px solid var(--border); overflow: hidden; background: color-mix(in oklab, var(--foreground) 12%, var(--base)); padding: 2px; }
  .avatar img { position: absolute; inset: 2px; width: calc(100% - 4px); height: calc(100% - 4px); object-fit: cover; border-radius: 5px; transition: opacity 300ms; }
  .avatar img.illustrated { transform: scale(1.04); }
  .avatar img.photo { opacity: 0; inset: 4px; width: calc(100% - 8px); height: calc(100% - 8px); }
  .avatar.show-photo img.illustrated { opacity: 0; }
  .avatar.show-photo img.photo { opacity: 1; }
  .avatar-switch-btn { margin-top: 8px; width: 32px; height: 18px; border-radius: 999px; border: 1px solid var(--border); position: relative; cursor: pointer; background: var(--muted); display: block; }
  .avatar-switch-btn.on { background: var(--foreground); border-color: transparent; }
  .avatar-switch-btn::after { content: ""; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: left .2s; box-shadow: 0 1px 2px rgba(0,0,0,0.2); }
  .avatar-switch-btn.on::after { left: 16px; background: var(--background); }
  .name { font-size: 22px; font-weight: 500; letter-spacing: -0.01em; margin: 0; color: color-mix(in oklab, var(--foreground) 88%, var(--muted-foreground)); }
  .role { font-size: 14px; font-weight: 500; color: var(--muted-foreground); opacity: 0.9; margin: 2px 0 12px; min-height: 20px; }
  .btn-row { display: flex; flex-wrap: wrap; gap: 10px; }
  .pill-btn { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 8px 16px; font-size: 13px; font-weight: 500; text-decoration: none; cursor: pointer; border: 1px solid var(--foreground); }
  .pill-btn.solid { background: var(--foreground); color: var(--background); }
  .pill-btn.solid:hover { opacity: 0.85; }
  .pill-btn.outline { background: transparent; color: var(--foreground); }
  .pill-btn.outline:hover { background: var(--muted); }

  .eyebrow { font-size: 24px; font-weight: 400; letter-spacing: -0.01em; margin-bottom: 16px; }
  .py { padding-top: 32px; padding-bottom: 32px; }
  ul.about { list-style: disc; padding-left: 18px; margin: 0; }
  ul.about li { font-size: 14px; line-height: 1.75; color: color-mix(in oklab, var(--foreground) 75%, var(--muted-foreground)); margin-bottom: 10px; }
  ul.about b { font-weight: 500; color: var(--foreground); text-decoration: underline; text-underline-offset: 2px; }

  .connect-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  @media (min-width: 640px) { .connect-row { grid-template-columns: repeat(6, 1fr); } }
  .connect-pill { display: inline-flex; align-items: center; justify-content: center; gap: 6px; background: var(--foreground); color: var(--background); border-radius: 999px; padding: 7px 10px; font-size: 12px; font-weight: 500; text-decoration: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .connect-pill:hover { opacity: 0.85; }

  .exp-row { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 22px; }
  .exp-row:last-child { margin-bottom: 0; }
  .exp-logo { width: 34px; height: 34px; border-radius: 8px; border: 1px solid var(--border); background: var(--muted); flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-family: "JetBrains Mono", monospace; font-size: 11px; font-weight: 700; color: var(--muted-foreground); }
  .exp-main { flex: 1; display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }
  .exp-company { font-size: 14px; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; color: var(--foreground); }
  .exp-meta { font-size: 12px; color: var(--muted-foreground); margin-top: 2px; }
  .exp-date { font-size: 12px; color: var(--muted-foreground); white-space: nowrap; }

  .heatmap-wrap { overflow-x: auto; scrollbar-width: none; -ms-overflow-style: none; }
  .heatmap-wrap::-webkit-scrollbar { display: none; }
  .heatmap-months { display: grid; grid-template-columns: repeat(12, 1fr); font-size: 11px; font-family: "JetBrains Mono", monospace; color: var(--muted-foreground); margin-bottom: 6px; width: max-content; min-width: 100%; }
  .heatmap-grid { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, 9px); gap: 3px; width: max-content; }
  .heat-cell { width: 9px; height: 9px; border-radius: 2px; background: var(--contrib-0); }
  .heatmap-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 11px; font-family: "JetBrains Mono", monospace; color: var(--muted-foreground); }
  .legend-row { display: flex; align-items: center; gap: 4px; }
  .legend-cell { width: 9px; height: 9px; border-radius: 2px; }

  .proj-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
  .proj-card { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
  .proj-thumb { aspect-ratio: 16/10; overflow: hidden; background: var(--muted); }
  .proj-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .proj-body { padding: 14px; display: flex; flex-direction: column; flex: 1; }
  .proj-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .proj-name { font-size: 14px; font-weight: 600; }
  .proj-links { display: flex; gap: 6px; flex-shrink: 0; }
  .link-pill { font-size: 11px; border: 1px solid var(--border); border-radius: 999px; padding: 3px 10px; color: var(--foreground); text-decoration: none; }
  .link-pill:hover { background: var(--muted); }
  .proj-desc { font-size: 12px; color: var(--muted-foreground); line-height: 1.6; margin: 8px 0 10px; flex: 1; }
  .tag-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .tag { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; border: 1px solid var(--border); border-radius: 999px; padding: 3px 8px; color: var(--muted-foreground); }
  .tag img { object-fit: contain; }
  .see-all-wrap { text-align: center; margin-top: 24px; }
  .see-all-btn { display: inline-flex; align-items: center; gap: 6px; background: var(--foreground); color: var(--background); border-radius: 999px; padding: 8px 18px; font-size: 13px; font-weight: 500; text-decoration: none; }

  .pill-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .skill-pill { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; color: var(--foreground); }
  .skill-pill .dot { width: 9px; height: 9px; border-radius: 3px; flex-shrink: 0; }

  .ms-list { list-style: none; margin: 0; padding: 1px 0 0; }
  .ms-item { border-bottom: 1px solid var(--border); }
  .ms-item:last-child { border-bottom: none; }
  .ms-row { display: flex; gap: 12px; padding: 12px; transition: background 0.15s; }
  .ms-row:hover { background: color-mix(in oklab, var(--foreground) 4%, var(--base)); }
  .ms-dot { margin-top: 8px; width: 6px; height: 6px; border-radius: 50%; background: var(--foreground); opacity: 0.7; flex-shrink: 0; }
  .ms-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .ms-title { font-size: 15px; font-weight: 500; margin: 0; }
  .ms-note { font-size: 13px; color: var(--muted-foreground); margin: 2px 0 0; line-height: 1.5; }
  .ms-date { font-size: 11px; color: var(--muted-foreground); white-space: nowrap; font-family: "JetBrains Mono", monospace; }

  .venn-wrap { padding: 32px 20px; }
  .venn-box { position: relative; margin: 0 auto; width: 100%; max-width: 420px; aspect-ratio: 1 / 1; }
  .venn-circle { position: absolute; width: 55%; height: 55%; border-radius: 50%; border: 1px solid color-mix(in oklab, var(--foreground) 10%, transparent); }
  .venn-circle.top { top: 0; left: 50%; transform: translateX(-50%); }
  .venn-circle.left { top: 22%; left: 2%; }
  .venn-circle.right { top: 22%; right: 2%; }
  .venn-circle.bottom { bottom: 0; left: 50%; transform: translateX(-50%); }
  .venn-label { position: absolute; font-size: 13px; color: color-mix(in oklab, var(--foreground) 50%, transparent); text-align: center; white-space: nowrap; }
  .venn-label.top { top: 14%; left: 50%; transform: translate(-50%, -50%); }
  .venn-label.left { top: 50%; left: 15%; transform: translate(-50%, -50%); max-width: 110px; white-space: normal; }
  .venn-label.right { top: 50%; right: 15%; transform: translate(50%, -50%); max-width: 110px; white-space: normal; }
  .venn-label.bottom { bottom: 14%; left: 50%; transform: translate(-50%, 50%); white-space: normal; width: 130px; line-height: 1.3; }
  .venn-avatar { width: 80px; height: 80px; border-radius: 50%; overflow: hidden; border: 4px solid var(--background); box-shadow: 0 0 0 1px var(--border), 0 4px 12px rgba(0,0,0,0.12); position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; background: var(--muted); }
  .venn-avatar img { width: 100%; height: 100%; object-fit: cover; }

  .cta-section { text-align: center; padding: 40px 24px 64px; }
  .cta-text { font-size: 15px; margin: 0 0 16px; }

  footer.site-footer { text-align: center; padding: 28px 24px 8px; font-size: 12px; color: var(--muted-foreground); }
  footer.site-footer a { color: var(--foreground); font-weight: 600; text-decoration: underline; }

  .cmdk-overlay { display: none; position: fixed; inset: 0; z-index: 50; background: rgba(0,0,0,0.55); align-items: flex-start; justify-content: center; padding-top: 120px; }
  .cmdk-overlay.open { display: flex; }
  .cmdk-box { width: 100%; max-width: 420px; background: var(--background); border: 1px solid var(--border); border-radius: 10px; padding: 8px; box-shadow: 0 20px 40px rgba(0,0,0,0.25); margin: 0 16px; }
  .cmdk-input { width: 100%; background: transparent; border: none; outline: none; padding: 10px 12px; font-size: 14px; color: var(--foreground); }
  .cmdk-list { border-top: 1px solid var(--border); margin-top: 8px; padding-top: 8px; }
  .cmdk-item { padding: 8px 12px; font-size: 14px; border-radius: 6px; cursor: pointer; }
  .cmdk-item:hover { background: var(--muted); }

  html.custom-cursor, html.custom-cursor * { cursor: none !important; }
  #user-cursor { position: fixed; inset: 0; pointer-events: none; z-index: 10000; display: none; }
  #user-cursor.active { display: block; }
  #user-cursor .cursor-label {
    position: absolute; top: 0; left: 0; background: var(--foreground); color: var(--background);
    border-radius: 999px; padding: 5px 10px; font-size: 12px; font-weight: 600; white-space: nowrap;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15); opacity: 0; transition: opacity 140ms ease; will-change: transform;
  }
  #user-cursor .cursor-arrow { position: absolute; top: 0; left: 0; opacity: 0; transition: opacity 140ms ease; will-change: transform; }

  @media (max-width: 640px) { .proj-grid { grid-template-columns: 1fr; } .nav-links { display: none; } }
</style>
</head>
<body>

<header class="nav">
  <div class="nav-inner">
    <a href="#" class="brand">${escapeHtml(brandMark)}</a>
    <div class="nav-right">
      <nav class="nav-links"><a href="#projects">Projects</a><a href="#experience">Experience</a><a href="#contact">Contact</a></nav>
      <button class="search-pill" type="button" onclick="openCmdk()">Search <span style="opacity:.6">&#8984;K</span></button>
      <div class="icon-toggle-pill">
        <button class="icon-btn" type="button" id="sound-btn" title="Toggle click sound" onclick="toggleSound()">&#9834;</button>
        <button class="icon-btn" type="button" onclick="toggleTheme(event)" id="theme-btn" title="Toggle theme (D)">&#9789;</button>
      </div>
    </div>
  </div>
</header>

<main class="rail">
  <div class="dot-band"><canvas id="dots"></canvas></div>

  <div class="profile-row line-b">
    <div>
      <div class="avatar-box">
        <div class="avatar${hasRealPhoto ? ' show-photo' : ''}" id="avatar-el">
          <img class="illustrated" src="${illustratedSrc}" alt="${escapeHtml(fullName)} illustrated avatar" />
          <img class="photo" data-portfolio-photo src="${photoSrc}" alt="${escapeHtml(fullName)} photo" />
        </div>
      </div>
      <button class="avatar-switch-btn${hasRealPhoto ? ' on' : ''}" type="button" id="avatar-switch" role="switch" aria-checked="${hasRealPhoto ? 'true' : 'false'}" aria-label="Toggle photo" onclick="toggleAvatar()"></button>
    </div>
    <div>
      <h1 class="name">${escapeHtml(fullName)}</h1>
      <div class="role" id="role-cycle"></div>
      <div class="btn-row">
        <a href="${mailHref}" class="pill-btn solid"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>Book a call</a>
        <a href="${mailHref}" class="pill-btn outline"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>Send an email</a>
      </div>
    </div>
  </div>

  <section id="about" class="py px line-b">
    <div class="eyebrow">About</div>
    <ul class="about">
${aboutHtml}
    </ul>
  </section>

  <section class="py px line-b">
    <div class="eyebrow">Connect</div>
    <div class="connect-row">
      <a href="#experience" class="connect-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm0 1.5L18.5 8H14V3.5zM8 13h8v1.5H8V13zm0 3h8v1.5H8V16zm0-6h4v1.5H8V10z"/></svg>Resume</a>
      <a href="#contact" class="connect-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z"/></svg>Contact</a>
      <a href="${githubHref}"${githubHref !== '#contact' ? ' target="_blank" rel="noopener noreferrer"' : ''} class="connect-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.5v-1.75c-2.78.62-3.37-1.36-3.37-1.36-.46-1.2-1.11-1.52-1.11-1.52-.9-.63.07-.62.07-.62 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.34 1.12 2.91.85.09-.67.35-1.12.63-1.38-2.22-.25-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05a9.3 9.3 0 0 1 5 0c1.9-1.32 2.74-1.05 2.74-1.05.56 1.41.21 2.45.1 2.71.65.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9v2.82c0 .28.18.61.69.5A10.26 10.26 0 0 0 22 12.25C22 6.58 17.52 2 12 2z"/></svg>GitHub</a>
      <a href="${linkedinHref}"${linkedinHref !== '#contact' ? ' target="_blank" rel="noopener noreferrer"' : ''} class="connect-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14zM8.34 18v-8.4H5.67V18h2.67zM7 8.48c.86 0 1.4-.57 1.4-1.28-.02-.73-.54-1.28-1.38-1.28-.84 0-1.4.55-1.4 1.28 0 .71.54 1.28 1.36 1.28H7zM18.34 18h.01v-4.7c0-2.5-1.34-3.67-3.12-3.67-1.44 0-2.08.79-2.44 1.35v-1.16H10.1c.03.75 0 8.18 0 8.18h2.67v-4.57c0-.24.02-.49.1-.66.2-.49.66-1 1.42-1 1 0 1.4.76 1.4 1.87V18h2.65z"/></svg>LinkedIn</a>
      <a href="${websiteHref}"${websiteHref !== '#contact' ? ' target="_blank" rel="noopener noreferrer"' : ''} class="connect-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm6.93 6h-3.17a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a8.26 8.26 0 0 1 0-4h3.38a16.52 16.52 0 0 0-.14 2c0 .68.05 1.35.14 2H4.26zm.81 2h3.17a15.65 15.65 0 0 0 1.38 3.56A8.03 8.03 0 0 1 5.07 16zM8.24 8H5.07a8.03 8.03 0 0 1 4.55-3.56A15.65 15.65 0 0 0 8.24 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.35 14.35 0 0 1-.16-2c0-.68.06-1.35.16-2h4.68c.1.65.16 1.32.16 2s-.06 1.35-.16 2zm.04 5.56A15.65 15.65 0 0 0 15.76 16h3.17a8.03 8.03 0 0 1-4.55 3.56zM16.36 14c.09-.65.14-1.32.14-2s-.05-1.35-.14-2h3.38a8.26 8.26 0 0 1 0 4h-3.38z"/></svg>Website</a>
      <a href="${mailHref}" class="connect-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z"/></svg>Email</a>
    </div>
  </section>

  <section id="experience" class="py px line-b">
    <div class="eyebrow">Experience</div>
${experiencesHtml}
  </section>

  <section class="py px line-b">
    <div class="eyebrow">Activity</div>
    <div class="heatmap-wrap">
      <div class="heatmap-months" id="heat-months"></div>
      <div class="heatmap-grid" id="heat-grid"></div>
    </div>
    <div class="heatmap-footer">
      <span id="contrib-count"></span>
      <span class="legend-row">Less
        <span class="legend-cell" style="background:var(--contrib-0)"></span>
        <span class="legend-cell" style="background:var(--contrib-1)"></span>
        <span class="legend-cell" style="background:var(--contrib-2)"></span>
        <span class="legend-cell" style="background:var(--contrib-3)"></span>
        <span class="legend-cell" style="background:var(--contrib-4)"></span>
      More</span>
    </div>
  </section>

  <section id="projects" class="py px line-b">
    <div class="eyebrow">Projects</div>
    <div class="proj-grid">
${projectsHtml}
    </div>
    ${githubHref !== '#contact' ? `<div class="see-all-wrap"><a href="${githubHref}" target="_blank" rel="noopener noreferrer" class="see-all-btn">See all projects &rarr;</a></div>` : ''}
  </section>

  <section id="skills" class="py px line-b">
    <div class="eyebrow">Skills</div>
    <div class="pill-row" id="skills-row"></div>
  </section>

  <section class="py px line-b">
    <div class="eyebrow">Achievements &amp; Education</div>
    <ul class="ms-list">
${achievementsHtml}
    </ul>
  </section>

  <section class="venn-wrap line-b">
    <div class="venn-box">
      <div class="venn-circle top"></div>
      <div class="venn-circle left"></div>
      <div class="venn-circle right"></div>
      <div class="venn-circle bottom"></div>
      <div class="venn-label top">${escapeHtml(venn[0])}</div>
      <div class="venn-label left">${escapeHtml(venn[1])}</div>
      <div class="venn-label right">${escapeHtml(venn[2])}</div>
      <div class="venn-label bottom">${escapeHtml(venn[3])}</div>
      <div class="venn-avatar"><img data-portfolio-venn-photo src="${vennAvatarSrc}" alt="${escapeHtml(fullName)}" /></div>
    </div>
  </section>

  <section id="contact" class="cta-section">
    <p class="cta-text">${escapeHtml(ctaText)}</p>
    <a href="${mailHref}" class="pill-btn solid">${escapeHtml(ctaBtn)}</a>
  </section>

  <footer class="site-footer line-t">
    Designed and developed for <a href="#">${escapeHtml(fullName)}</a><br />
    &copy; ${year}. Built with AI Hunt Portfolio Generator.
  </footer>

  <div class="dot-band" style="height:80px;"><canvas id="dots2"></canvas></div>
</main>

<div class="cmdk-overlay" id="cmdk-overlay" onclick="if(event.target===this) closeCmdk()">
  <div class="cmdk-box">
    <input class="cmdk-input" id="cmdk-input" placeholder="Jump to a section or toggle theme..." oninput="filterCmdk(this.value)" />
    <div class="cmdk-list" id="cmdk-list">
      <div class="cmdk-item" onclick="jumpTo('#about')">About</div>
      <div class="cmdk-item" onclick="jumpTo('#experience')">Experience</div>
      <div class="cmdk-item" onclick="jumpTo('#projects')">Projects</div>
      <div class="cmdk-item" onclick="jumpTo('#skills')">Skills</div>
      <div class="cmdk-item" onclick="jumpTo('#contact')">Contact</div>
      <div class="cmdk-item" onclick="toggleTheme(); closeCmdk();">Toggle theme (D)</div>
    </div>
  </div>
</div>

<div id="user-cursor">
  <div class="cursor-label" id="cursor-label">${escapeHtml(cursorGreeting)}</div>
  <svg class="cursor-arrow" id="cursor-arrow" width="27" height="27" viewBox="0 0 28 28" fill="none">
    <path d="M5 3 L23 14 L14 16 L11 24 Z" fill="var(--foreground)" stroke="rgba(0,0,0,0.18)" stroke-width="0.6" stroke-linejoin="round" />
  </svg>
</div>

<script>
  const roles = ${JSON.stringify(roles)};
  let ri = 0;
  const roleEl = document.getElementById("role-cycle");
  function paintRole() { if (roleEl) roleEl.textContent = roles[ri]; }
  paintRole();
  if (roles.length > 1) {
    setInterval(() => { ri = (ri + 1) % roles.length; paintRole(); }, 2400);
  }

  let soundEnabled = true;
  function playClick() {
    if (!soundEnabled || !window.AudioContext) return;
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.03, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.05);
    } catch {}
  }
  function toggleSound() {
    soundEnabled = !soundEnabled;
    const btn = document.getElementById("sound-btn");
    if (btn) btn.classList.toggle("muted", !soundEnabled);
    if (soundEnabled) playClick();
  }

  function toggleAvatar() {
    playClick();
    const avatar = document.getElementById("avatar-el");
    const btn = document.getElementById("avatar-switch");
    if (!avatar || !btn) return;
    const showPhoto = !avatar.classList.contains("show-photo");
    avatar.classList.toggle("show-photo", showPhoto);
    btn.classList.toggle("on", showPhoto);
    btn.setAttribute("aria-checked", String(showPhoto));
  }

  function toggleTheme(evt) {
    playClick();
    const doToggle = () => {
      const dark = document.documentElement.classList.toggle("dark");
      const btn = document.getElementById("theme-btn");
      if (btn) btn.innerHTML = dark ? "&#9728;" : "&#9789;";
      drawDots(); drawDots2();
    };
    if (!document.startViewTransition || !evt) { doToggle(); return; }
    const btn = evt.currentTarget || document.getElementById("theme-btn");
    const rect = btn.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const transition = document.startViewTransition(doToggle);
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [\`circle(0px at \${x}px \${y}px)\`, \`circle(\${endRadius}px at \${x}px \${y}px)\`] },
        { duration: 450, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" }
      );
    });
  }

  function openCmdk() {
    const o = document.getElementById("cmdk-overlay");
    if (o) o.classList.add("open");
    const inp = document.getElementById("cmdk-input");
    if (inp) { inp.value = ""; filterCmdk(""); inp.focus(); }
  }
  function closeCmdk() {
    const o = document.getElementById("cmdk-overlay");
    if (o) o.classList.remove("open");
  }
  function jumpTo(sel) {
    closeCmdk();
    const el = document.querySelector(sel);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  }
  function filterCmdk(q) {
    const items = document.querySelectorAll("#cmdk-list .cmdk-item");
    const lq = q.trim().toLowerCase();
    items.forEach((el) => {
      el.style.display = !lq || el.textContent.toLowerCase().includes(lq) ? "block" : "none";
    });
  }
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      const o = document.getElementById("cmdk-overlay");
      if (o && o.classList.contains("open")) closeCmdk(); else openCmdk();
    }
    if (e.key === "Escape") closeCmdk();
    const typing = ["INPUT","TEXTAREA"].includes(document.activeElement && document.activeElement.tagName);
    const o = document.getElementById("cmdk-overlay");
    if (!typing && e.key.toLowerCase() === "d" && (!o || !o.classList.contains("open"))) toggleTheme();
  });

  const skillItems = ${skillItemsJson};
  const skillsRow = document.getElementById("skills-row");
  if (skillsRow) {
    skillItems.forEach((s) => {
      const el = document.createElement("span");
      el.className = "skill-pill";
      if (s.iconUrl) {
        const img = document.createElement("img");
        img.src = s.iconUrl;
        img.width = 14;
        img.height = 14;
        img.alt = "";
        img.style.objectFit = "contain";
        el.appendChild(img);
      } else {
        const dot = document.createElement("span");
        dot.className = "dot";
        dot.style.background = s.color || "#888";
        el.appendChild(dot);
      }
      el.appendChild(document.createTextNode(s.name));
      skillsRow.appendChild(el);
    });
  }

  function makeDotDrawer(canvasId) {
    const canvas = document.getElementById(canvasId);
    const ctx = canvas ? canvas.getContext("2d") : null;
    function draw() {
      if (!canvas || !ctx) return;
      const rect = canvas.parentElement.getBoundingClientRect();
      canvas.width = rect.width; canvas.height = rect.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const ink = getComputedStyle(document.documentElement).getPropertyValue("--dot-ink").trim();
      const spacing = 9;
      for (let x = spacing/2; x < canvas.width; x += spacing) {
        for (let y = spacing/2; y < canvas.height; y += spacing) {
          ctx.fillStyle = \`rgba(\${ink}, 0.35)\`;
          ctx.beginPath(); ctx.arc(x, y, 1.3, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    return draw;
  }
  const drawDots = makeDotDrawer("dots");
  const drawDots2 = makeDotDrawer("dots2");
  window.addEventListener("resize", () => { drawDots(); drawDots2(); });
  drawDots(); drawDots2();

  const monthsEl = document.getElementById("heat-months");
  const gridEl = document.getElementById("heat-grid");
  const months = ["Sep","Oct","Nov","Dec","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug"];
  if (monthsEl && gridEl) {
    months.forEach((m) => { const s = document.createElement("span"); s.textContent = m; monthsEl.appendChild(s); });
    let s = ${heatSeed} || 1337;
    function nextRand() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    let total = 0;
    for (let w = 0; w < 53; w++) {
      for (let d = 0; d < 7; d++) {
        const cell = document.createElement("div");
        const r = nextRand();
        const level = r < 0.4 ? 0 : Math.ceil(nextRand() * 4);
        total += level > 0 ? Math.round(nextRand() * 6) + level : 0;
        cell.className = "heat-cell";
        cell.style.background = level === 0 ? "var(--contrib-0)" : \`var(--contrib-\${level})\`;
        gridEl.appendChild(cell);
      }
    }
    const countEl = document.getElementById("contrib-count");
    if (countEl) countEl.textContent = total + " contributions in the last year";
  }

  (function () {
    const isCoarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (isCoarse) return;
    document.documentElement.classList.add("custom-cursor");
    const wrap = document.getElementById("user-cursor");
    const label = document.getElementById("cursor-label");
    const arrow = document.getElementById("cursor-arrow");
    if (!wrap || !label || !arrow) return;
    wrap.classList.add("active");

    let targetX = -9999, targetY = -9999;
    let arrowX = -9999, arrowY = -9999;
    let labelX = -9999, labelY = -9999;
    let visible = false;

    document.addEventListener("mousemove", (e) => {
      targetX = e.clientX; targetY = e.clientY;
      if (!visible) { visible = true; label.style.opacity = 1; arrow.style.opacity = 1; }
    });
    document.addEventListener("mouseleave", () => {
      visible = false; label.style.opacity = 0; arrow.style.opacity = 0;
    });

    function tick() {
      arrowX += (targetX - arrowX) * 0.32;
      arrowY += (targetY - arrowY) * 0.32;
      labelX += (targetX - labelX) * 0.18;
      labelY += (targetY - labelY) * 0.18;
      arrow.style.transform = \`translate(\${arrowX}px, \${arrowY}px)\`;
      label.style.transform = \`translate(\${labelX + 24}px, \${labelY + 12}px)\`;
      requestAnimationFrame(tick);
    }
    tick();
  })();
</script>
</body>
</html>`
}

export function injectPortfolioPhoto(html: string, photoDataUrl: string): string {
  if (!isValidImageDataUrl(photoDataUrl)) return html
  let next = html.replace(
    /(<img\b[^>]*data-portfolio-photo[^>]*src=")[^"]*(")/i,
    `$1${photoDataUrl}$2`
  )
  next = next.replace(
    /(<img\b[^>]*data-portfolio-venn-photo[^>]*src=")[^"]*(")/i,
    `$1${photoDataUrl}$2`
  )
  next = next.replace(
    /<div class="avatar(?:\s+show-photo)?" id="avatar-el">/i,
    '<div class="avatar show-photo" id="avatar-el">'
  )
  next = next.replace(
    /<button class="avatar-switch-btn(?:\s+on)?" type="button" id="avatar-switch" role="switch" aria-checked="(?:true|false)"/i,
    '<button class="avatar-switch-btn on" type="button" id="avatar-switch" role="switch" aria-checked="true"'
  )
  return next
}
