# Social Media Tools

The local integration adds 17 tools to `/kits/social-media`. The separate `/kits/social` category keeps its existing image and caption tools. The new tools require internet access and a server-side provider. The release is disabled by default. On December 13, 2026, all 17 authenticated inspections returned HTTP 200 and a zero USD per-call price. The application passed `pnpm verify:monid` for every endpoint. Real execution outputs and hosted Redis behavior still need review. Only inspection was performed against live Monid.

## Contracts

The [Free Social API listing](https://monid.ai/lp/free-social-api) publishes these destinations and a shared allowance of 50 hourly and 200 daily social calls. The total free-tool allowance is 300 per day. The daily window rolls over at 00:00 UTC. [Monid's YouTube guide](https://monid.ai/free-youtube-api) identifies the provider as `sft`. Review the [agent skill](https://monid.ai/SKILL.md), [REST overview](https://docs.monid.ai/api/overview.html), [inspect contract](https://docs.monid.ai/api/inspect.html) and [run contract](https://docs.monid.ai/api/run.html) when updating the adapter.

| Kit | Allowed endpoint | TTL group | Required body field | Max items |
| --- | --- | --- | --- | --- |
| YouTube Transcript Extractor | `/free/youtube/transcript` | `transcript` | `video` | — |
| YouTube Video Search | `/free/youtube/search` | `search` | `query` | 10 |
| YouTube Video Analytics | `/free/youtube/video` | `metadata` | `video` | — |
| YouTube Comments Extractor | `/free/youtube/comments` | `comments` | `video` | 20 |
| YouTube Channel Analytics | `/free/youtube/channel` | `profile` | `channel` | — |
| YouTube Channel Video Explorer | `/free/youtube/channel-videos` | `search` | `channel` | 10 |
| TikTok Video Search | `/free/tiktok/search` | `search` | `query` | 20 |
| TikTok Profile Analytics | `/free/tiktok/profile` | `profile` | `handle` | — |
| TikTok Video Analytics | `/free/tiktok/video` | `metadata` | `video` | — |
| TikTok Transcript Extractor | `/free/tiktok/transcript` | `transcript` | `video` | — |
| TikTok Comments Extractor | `/free/tiktok/comments` | `comments` | `video` | 20 |
| TikTok Profile Video Explorer | `/free/tiktok/videos` | `search` | `handle` | 10 |
| Reddit Search | `/free/reddit/search` | `search` | `query` | 10 |
| Subreddit Explorer | `/free/reddit/subreddit-posts` | `search` | `subreddit` | 25 |
| Reddit Post Analyzer | `/free/reddit/post` | `metadata` | `post` | — |
| Reddit Comments Extractor | `/free/reddit/comments` | `comments` | `post` | 25 |
| Reddit Profile Explorer | `/free/reddit/user` | `profile` | `handle` | — |

## Data flow

- The dynamic workbench submits only `slug` and `value` to `POST /api/kits/social-media`. The site validates origin, bot guard, body size, platform identifiers and signed visitor/session information. Browser requests cannot pass a provider, destination, credential, limit or arbitrary input object.
- The server resolves the destination from `lib/server/monid/endpoints.ts`. Its Redis script checks the stop switch, personal burst limits, cached results, duplicate requests, breaker, concurrency and budgets before granting an expiring owner token. All keys share the same Redis hash tag. The reservation is conservative and counts even if inspection or execution fails.
- Each owner sends a bearer-authenticated `POST /v1/inspect` to the fixed Monid host. A matching provider and path, a zero USD price with no extra fees, a compatible schema and validation of all outgoing properties are required. The live schema is under `input.body`. Execution wraps validated fields in `input.body` as directed by the inspection response. The adapter requires a JSON POST, the Free tier offer and an explicit `price.amount.value` of zero in USD. It accepts a restricted subset of JSON Schema. Unrecognized required fields or unsupported validation constraints stop execution. It checks ownership and the stop switch again before calling `POST /v1/run` at most once. There is no paid path, fallback, redirect, async job polling or automatic provider retry.
- The adapter only accepts completed synchronous results. It checks the returned price, billing and provider status, selects bounded text and numeric metrics, and restricts outbound links to the corresponding platform. Text previews avoid third-party embeds, tracking pixels and additional media calls. No result goes to an AI service. The brand SVGs are the files served by the [Monid product page](https://monid.ai/lp/free-social-api) under `/logos/brands/`.
- Successful normalized results are signed and cached in Redis. Cache data is shared across visitors, so only public content belongs here. The cache identifier is a SHA-256 digest of the endpoint and normalized inputs. Browser responses use `private, no-store`. Downloads and filtering happen locally. CSV cells are protected against spreadsheet formulas. The verified endpoints serve a single batch. The workbench paginates non-transcript results in groups of ten without further provider calls. Filters, sorting, copy and exports cover the whole filtered batch. Empty results, including a completed provider 404, are cached for at most 45 seconds.
- [Reddit search results](https://monid.ai/free-reddit-mcp) can omit the author, body, date or counts. Reddit Search and Subreddit Explorer fill gaps from signed post details in a single Redis `MGET` when available. This preserves the search order, existing values and each cache entry’s own expiry. For an incomplete post, **Load post details** runs the existing Reddit Post Analyzer for that post alone. A cache miss uses one additional lookup under the same limits. Filtering, sorting and exports include the details as soon as they appear.

## Configuration

Keep the API key server-side in `.env.local` or the hosting platform's secret store. Restrict the API key to `runs:create`. This also permits catalog inspection. It does not limit the credential itself to free endpoints. Use a dedicated Monid workspace with paid usage disabled or otherwise blocked at the account level. Do not share that workspace with other callers if the application must enforce the full allowance. Counters are local estimates of reservations. They cannot capture external usage or guarantee the provider will keep a price unchanged between inspection and execution.

| Variable | Default | Behavior |
| --- | --- | --- |
| `MONID_ENABLED` | `false` | Only the exact value `true` enables lookups after review |
| `MONID_API_KEY` | unset | Server credential from the [API key dashboard](https://app.monid.ai/access/api-keys) |
| `MONID_HOURLY_LIMIT` | 45 | Rolling hour, capped at 50 |
| `MONID_DAILY_LIMIT` | 180 | UTC day, capped at 200 |
| `MONID_ALL_FREE_DAILY_LIMIT` | 300 | UTC day, capped at 300 |
| `MONID_TTL_SEARCH` | 1800 | Search results and lists, seconds |
| `MONID_TTL_METADATA` | 21600 | Video and post details, seconds |
| `MONID_TTL_COMMENTS` | 3600 | Public replies, seconds |
| `MONID_TTL_PROFILE` | 43200 | Public profiles, seconds |
| `MONID_TTL_TRANSCRIPT` | 604800 | Transcripts, seconds |

Each TTL defaults to its maximum. Zero disables the associated group. Review provider-specific storage and reuse rules before activation. [Monid terms, sections 3 and 7](https://monid.ai/legal/terms) address standalone access, permitted use and retention. These TTLs are application limits, not a grant of storage rights. Disable affected lookups and remove matching cached results if deletion is required.

Use the existing `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` with a persistent Redis database that supports [atomic Lua evaluation](https://upstash.com/docs/redis/sdks/ts/commands/scripts/eval). Avoid eviction of quota keys. Every production instance must use the same database. Set `VISITOR_HMAC_SECRET` or the existing `AUTH_SECRET` with at least 32 characters. Keep the existing bot guard enabled. Configure `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and expected hostname together for Turnstile.

## Verification and rollout

1. Leave `MONID_ENABLED=false`. Set the server key, then run `pnpm verify:monid` with Node 20.12 or newer. It calls inspection only, prints matched field names and exits unsuccessfully on incompatible contracts. It never performs a social lookup.
2. Run `pnpm test:monid` and `MONID_TEST_REDIS=1 pnpm test:monid` with Redis 7 binaries in PATH. The latter creates an isolated, nonpersistent Unix socket and mocks Monid. The tests never connect to a deployed Redis database. Run the existing test suites, `pnpm typecheck`, `pnpm lint` and `pnpm build`.
3. Review Monid's current prices, terms, account restrictions and redacted real sample shapes for each operation. Validate the Redis pipeline in a staging database. Confirm the switch in **Admin → Security → Monid** and verify errors, pagination and exports before release. A real run consumes the free allowance.
4. After explicit review and approval, configure production secrets, enable the feature and deploy using the usual GitHub and Vercel workflow. Confirm initial counters against the provider dashboard. No additional runtime service or CLI is required.

## Operations

The route has a 60-second budget. Contract inspection allows 7.5 seconds. Reddit Search allows 30 seconds for the single execution and other tools allow 10.5 seconds. Redis holds the owner token for up to 55 seconds, checks remaining time before execution and releases it on completion. Identical requests wait for the same result. Local deadline warnings identify the tool, phase and time budget without logging the query or credentials.

Each IP, device and signed-in user is limited to 12 attempts per minute. Daily reservations are capped at 20 per IP and 8 per device or user. At most three different lookups may run simultaneously. Duplicate callers share an expiring Redis reservation, with bounded waits. Cache hits remain available during a shared quota block. A provider quota response opens the breaker for an hour. An unverified contract or three consecutive failures opens it for five minutes.

The admin panel shows UTC usage, remaining application budgets, platforms, tools, cache hits, blocked admissions, provider errors, average lookup time and the breaker. The emergency stop persists in Redis and blocks new lookups, including cache hits. An already transmitted request cannot be recalled. To keep the feature off across deployments, set `MONID_ENABLED=false` as well. Never clear the entire Redis database to reset counters.
