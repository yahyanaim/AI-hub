<div align="center">

# AIHubTools

**Discover useful tools. Build your skills. Plan your next career step.**

A resource discovery and career development platform built in Morocco for learners, developers, and creators worldwide.

[![CI](https://github.com/yahyanaim/AI-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/yahyanaim/AI-hub/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-14-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)

[Explore the website](https://www.aihubtools.ma) · [Get started](#getting-started) · [Architecture](#architecture) · [Report an issue](https://github.com/yahyanaim/AI-hub/issues)

</div>

![AIHubTools homepage preview](public/og-hero-v2.png)

## Overview

AIHubTools brings a curated resource catalog together with an AI Career Advisor, CV tools, portfolio publishing, learning calendars, and mentoring programs. Users can discover resources by category or describe a goal, then turn their next steps into a structured learning plan.

The application uses **Next.js App Router** for both the web interface and API routes. Catalog content is version-controlled; accounts and supported user workflows use Redis-backed services. English and Arabic catalog content sit alongside multilingual career-advisor interactions.

## Features

| Area | Capabilities |
| --- | --- |
| **Resource discovery** | AI tools, developer tools, editing tools, courses, offers, and scholarships; category and pricing filters; search and a command palette |
| **Kits** | 549 browser tools for images, PDF, text, code, data, design, media, files, business documents and everyday calculations; local favorites and recent tools |
| **Find by Goal** | Natural-language resource matching with catalog-grounded candidates, validated model output, caching, and provider fallbacks |
| **AI Career Advisor** | Streaming conversations, public GitHub profile context, CV assistance and learning guidance |
| **Career artifacts** | ATS CV preview and PDF export, portfolio generation and public sharing, saved learning calendars, rescheduling, and PDF/ICS exports |
| **Accounts** | Registration, sign-in, email verification, password recovery, editable profiles, and chat-history synchronization |
| **Mentoring & scholarships** | Partner programs, application forms, private document uploads, candidate evaluation, mentor management, and encrypted vouchers |
| **Administration** | User management, usage metrics, AI quotas, CV credits, mentoring operations, promotions, newsletters, and push notifications |

### Catalog

The current seed contains **3,590 entries** across five collections:

| Collection | Entries | Route |
| --- | ---: | --- |
| AI tools | 1,343 | `/tools` |
| Developer tools | 967 | `/dev-tools` |
| Editing tools | 699 | `/edittools` |
| Courses | 234 | `/courses` |
| Offers & scholarships | 347 | `/offers` |

Counts describe the seed data, not a live API. Some entries may be hidden by feature flags or card visibility rules. Run `pnpm seed:check` after catalog changes to validate IDs and slugs and print the latest counts.

## Architecture

```mermaid
flowchart TD
    Browser[Browser] --> Web[Next.js pages and client components]
    Web --> Indexes[Server-only catalog indexes]
    Indexes --> Seeds[Typed seed catalog]
    Web --> State[AppProvider]
    State --> Local[localStorage: personal catalog activity]
    State --> Seeds
    Browser --> API[Next.js API routes]
    API --> Services[Server services]
    Services --> Redis[Upstash Redis: accounts, state, quotas, metrics]
    Services --> NVIDIA[NVIDIA: AI inference]
    Services --> Cloudinary[Cloudinary: files and artifacts]
    Services --> Email[Resend and Buttondown: email]
```

- **Catalog rendering:** server-only indexes provide initial cards, metadata, and related resources. Client components add filters and interactions, while `AppProvider` loads catalog slices according to the route.
- **LaTeX editor:** `/kits/text/latex-editor` converts local PDFs into LaTeX projects, edits multi-file sources, and compiles with pdfLaTeX or XeLaTeX in a browser worker. See [LaTeX architecture and limits](docs/LATEX.md).
- **Kits:** an independent tool registry powers `/kits`, category pages and individual workspaces. Processing happens in the browser, with lazy-loaded libraries and workers. Meeting Studio offers optional cloud analysis of transcript text after explicit consent. Audio stays on the device. See [Meeting Studio](docs/MEETING_STUDIO.md). The HTTP client sends only the requests the user explicitly runs. See [Kits architecture and limitations](docs/KITS.md).
- **Application services:** route handlers delegate to modules in `lib/server/` for authentication, storage, quotas, email, analytics, and mentoring.
- **AI workflows:** chat, goal matching, and calendar generation use NVIDIA inference with request limits, bounded inputs, concurrency controls, and response validation.
- **Search visibility:** canonical URLs, structured data, social-preview images, a sitemap, crawler guidance, and middleware redirects support catalog discovery.

Resource detail links share PNG previews of the resource's own icon. General pages share the current homepage hero screenshot. Repaired catalog icons are bundled locally, with their source URLs recorded in [`public/logos/catalog/sources.json`](public/logos/catalog/sources.json).

### How data is stored

| Data | Source or storage | Behavior |
| --- | --- | --- |
| Published catalog | Typed modules in `lib/seed/` | Updated through code changes and deployments |
| Votes, bookmarks, comments, and submissions | Browser `localStorage` | Personal to that browser; not shared with other visitors or automatically synced across devices |
| Accounts, profile fields, and session revocation | Upstash Redis | Shared server-side state when configured |
| LaTeX projects and assets | Browser IndexedDB | Local to that device/account handle; export ZIP for backup |
| Chat sessions and documents | Redis, with Cloudinary offloading for documents when configured | Account-based synchronization; Redis history has a 90-day TTL |
| Learning calendars | Redis | Per-user state with a 180-day TTL |
| Published portfolios | Cloudinary HTML plus Redis metadata and public-slug pointers | Redis metadata and pointers have 180-day TTLs |
| Mentoring records and vouchers | Redis | Shared program operations; voucher codes are encrypted with AES-256-GCM |
| Private mentoring documents | Authenticated Cloudinary assets in production | Access is mediated by application routes |
| Quotas, analytics, and notification subscriptions | Redis | Cross-instance operational state |

Relevant writes refresh expiring records. TTL-backed storage does not guarantee permanent retention. Development and test code includes in-memory fallbacks in several services; those records do not survive process restarts and are not shared between instances. Production AI endpoints fail closed when distributed quota enforcement is unavailable.

> Signing in does not make catalog votes, comments, bookmarks, or submissions shared. Those interactions remain browser-local in the current implementation.

## Tech stack

| Layer | Technologies |
| --- | --- |
| Web framework | Next.js 14, React 18, App Router |
| Language | TypeScript with strict checking |
| Interface | Tailwind CSS, CSS variables, Framer Motion, Lucide, Base UI, cmdk |
| Typography | Plus Jakarta Sans and Noto Kufi Arabic |
| Client state | React Context and localStorage |
| Server persistence | Upstash Redis REST API |
| AI inference | NVIDIA chat-completions API |
| Files and media | Cloudinary |
| Email | Resend for transactional email; Buttondown for newsletter subscriptions |
| Notifications and analytics | Web Push, custom usage metrics, Vercel Analytics, optional Google Analytics and Search Console |
| Tooling | pnpm, ESLint, TypeScript, tsx, GitHub Actions |

## Getting started

### Prerequisites

- Git
- Node.js 20, matching the current CI configuration
- pnpm 9, matching the current CI configuration

The first development/build command downloads a pinned TeX runtime (about 522 MB) and prepares local compiler assets. Browser compilation downloads about 220 MB on first use. See [LaTeX setup and limits](docs/LATEX.md).

### Run locally

```bash
git clone https://github.com/yahyanaim/AI-hub.git
cd AI-hub
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm prebuild
pnpm dev
```

Open [localhost:3000](http://localhost:3000). Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in `.env.local` for local metadata URLs.

Catalog browsing uses the bundled seed data. AI inference, durable shared state, file uploads, and email workflows require their corresponding services. `pnpm prebuild` refreshes catalog counts and legacy redirect maps before a development session; it also runs automatically before `pnpm build`.

### Environment configuration

Start with [`.env.example`](.env.example). The table below also includes supported options that are not currently listed in that template.

| Purpose | Variables | When needed |
| --- | --- | --- |
| Canonical site URL | `NEXT_PUBLIC_SITE_URL` | Set to the deployment's public URL for metadata, sitemap links, and email links |
| Session signing | `AUTH_SECRET` | Use a random secret of at least 32 characters for production sessions |
| Visitor identity | `VISITOR_HMAC_SECRET` | Optional dedicated secret; falls back to `AUTH_SECRET` |
| Shared storage | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Durable account/workflow state and production AI quota enforcement |
| AI inference | `NVIDIA_API_KEY` | Career Advisor, goal matching, and AI-generated calendar content |
| Admin access | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Administrator login, alongside `AUTH_SECRET` |
| File storage | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Required for production portfolio storage and private mentoring uploads |
| Transactional email | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Verification, recovery, and other email workflows; use a sender verified with your provider |
| Newsletter | `BUTTONDOWN_API_KEY` | Newsletter signup |
| Bot challenges | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile integration; optional `TURNSTILE_MODE=always` or `risk` |
| Voucher encryption | `MENTORING_ENCRYPTION_KEY` | Dedicated 64-character hex key or secret of at least 32 characters; otherwise derived from `AUTH_SECRET` |
| Browser notifications | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push subscriptions and broadcasts |
| GitHub context | `GITHUB_TOKEN` | Optional higher API rate limits for public profile snapshots |
| Google Analytics | `NEXT_PUBLIC_GA_ID` | Optional GA4 tracking |
| Search Console | `GSC_SITE_URL`, `GSC_CLIENT_EMAIL`, `GSC_PRIVATE_KEY` | Optional admin search analytics; `GSC_SERVICE_ACCOUNT_JSON` is also supported |

Generate a session secret with:

```bash
openssl rand -hex 32
```

Keep credentials in `.env.local` or the hosting provider's environment settings. `.env.local` is ignored by Git. Only values intentionally exposed to the browser should use the `NEXT_PUBLIC_` prefix. Keep a stable, dedicated voucher encryption key for existing encrypted records.

AI limits are configured through `AI_GLOBAL_*`, `CHAT_*`, `GOAL_*`, and `CV_*` variables. Set `AI_EMERGENCY_DISABLE=true` to stop budget-controlled AI execution. See [`lib/server/budget-config.ts`](lib/server/budget-config.ts) for the implemented defaults.

### Production build

```bash
pnpm build
pnpm start
```

The app includes server API routes and middleware, so it needs a Next.js server runtime rather than static-only hosting. The repository includes Vercel-specific duration and environment handling.

Before enabling production workflows, configure Redis, strong session secrets, and the service credentials for the features you intend to run. Set the canonical site URL and register the production hostname with any enabled bot-challenge provider. The build fetches Google Fonts and requires access to Google's font servers.

## Development commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm prebuild` | Regenerate legacy redirect maps and catalog counts |
| `pnpm build` | Generate metadata files and build the production application |
| `pnpm start` | Serve the production build |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Check TypeScript without emitting files |
| `pnpm seed:check` | Validate catalog IDs and slugs |

### Regression tests

| Command | Coverage |
| --- | --- |
| `pnpm test:goal` | Goal matching, provider output, and fallback behavior |
| `pnpm test:api` | API contracts, upload validation, and authentication guards |
| `pnpm test:cost` | AI budgets, quotas, concurrency, and fail-closed behavior |
| `pnpm test:leak` | Prompt-leak prevention |
| `pnpm test:context` | Conversation context and assistant signatures |
| `pnpm test:chat-output` | Reply validation and client output handling |
| `pnpm test:chat-stream` | Streaming failures, retries, and incomplete output |
| `pnpm test:extraction` | Prompt-extraction and model-identity request detection |
| `pnpm test:sync` | Chat-history synchronization and sanitization |
| `pnpm test:redis` | Redis command optimization and quota behavior |
| `pnpm test:mentoring` | Applications, evaluation, vouchers, and mentoring operations |
| `pnpm test:roadmap` | Scheduling, rescheduling, and catalog-grounded learning plans |
| `pnpm test:social` | Social preview URLs, image decoding, and bundled resource icons |
| `pnpm test:kits` | All 549 registry mappings, text/data/calculation results, encryption round trips, PDF operations and generated exports |
| `pnpm test:meeting` | Meeting transcript, timing, exports, simulated capture and provider controls |
| `pnpm test:kits-media` | 35 real media operations using the pinned WebAssembly engine and generated audio/video fixtures |

Additional account and career-advisor scenarios can be run directly:

```bash
pnpm exec tsx --conditions=react-server scripts/auth-workflow-tests.ts
pnpm exec tsx --conditions=react-server scripts/career-advisor-tests.ts
```

The [CI workflow](.github/workflows/ci.yml) runs seed validation, the goal, leak, context, chat-output, chat-stream, social-preview and Kits suites, lint, TypeScript checks, and a production build. The remaining suites are available for targeted local checks. Live provider and Redis probes in `scripts/` are separate from this mocked/in-memory regression baseline and require the relevant credentials.

## Project structure

```text
AI-hub/
├── app/                    # Pages, metadata routes, and API handlers
│   ├── api/                # Auth, chat, portfolios, roadmaps, mentoring, admin
│   ├── chat/               # Standalone Career Advisor workspace
│   ├── kits/               # Browser toolkit directory, categories and workspaces
│   ├── admin/              # Administrator pages
│   ├── mentoring/          # Public partner and program pages
│   └── my-mentoring/       # Applicant and beneficiary workspace
├── components/             # Feature views, layouts, cards, and UI primitives
├── lib/
│   ├── seed/               # Typed catalog collections and seed/demo records
│   ├── kits/               # 549-tool registry, processors, workers and form settings
│   ├── server/             # Server-only application services
│   │   └── mentoring/      # Storage, evaluation, documents, vouchers, notifications
│   ├── chat/               # Intent detection, streaming, and ATS CV rendering
│   ├── roadmap/            # Schemas, scheduling, rescheduling, PDF/ICS exports
│   ├── client/             # Browser authentication and Turnstile helpers
│   └── store.tsx           # AppProvider, catalog loading, and browser-local deltas
├── types/                  # Catalog and mentoring domain types
├── public/                 # Logos, fonts, illustrations, and static assets
├── scripts/                # Catalog tooling, regression tests, and live probes
├── docs/                   # SEO, performance, and cost-protection reviews
├── middleware.ts           # Legacy redirects and admin request screening
└── .github/workflows/      # Continuous integration
```

## Working with the catalog

Published entries live in [`lib/seed/`](lib/seed/) and are re-exported by [`lib/seed/index.ts`](lib/seed/index.ts). Follow the domain types in [`types/index.ts`](types/index.ts), provide unique IDs and slugs, and use a working logo URL. AI, developer, and editing-tool cards hide entries whose logos are unavailable.

After editing a collection:

```bash
pnpm seed:check
pnpm prebuild
pnpm typecheck
```

The generator updates `lib/legacy-redirects.json` and `lib/seed-counts.json`. Include those changes when the catalog changes, and update the catalog snapshot above when appropriate.

Some internal names come from earlier versions: editing tools still use `Repo` types and `repos.ts`, and the package name and browser storage keys retain `ai-hunt`. Preserve compatibility when changing those identifiers. Paid-guide routes are currently disabled by `GUIDES_ENABLED` in [`lib/guides.ts`](lib/guides.ts).

## Contributing

Open an [issue](https://github.com/yahyanaim/AI-hub/issues) to report a bug or discuss a feature. For a change, branch from `main`, keep the scope focused, and run lint, TypeScript checks, seed validation, and the tests relevant to the affected feature. Build the application when changing routes, metadata, or server/client boundaries.

Catalog contributions should include accurate descriptions, source links, pricing, categories, and working logos. Application changes should preserve browser/server storage boundaries, existing canonical routes, authentication checks, and shared AI quota controls.

---

Built by [Yahia Naim](https://github.com/yahyanaim) · [AIHubTools](https://www.aihubtools.ma)
