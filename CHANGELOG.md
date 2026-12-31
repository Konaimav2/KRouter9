# v3.6.0 (2026-12-31)

Feature release with fork-inspired Playground and key-governance features, dashboard authentication hardening, and UI/engine fixes. CLI remains at 1.1.0.

## Features
- **Playground message actions**: Copy, Edit with Save / Save & submit, Regenerate, Resend and Delete; failed replies render Retry / Edit prompt / Delete actions.
- **Playground reasoning + inspector**: streamed reasoning blocks with duration, per-message Inspect panel with role/model/status/metrics/raw JSON, generation settings (temperature, top-p, max tokens) persisted per browser, and session history search.
- **Playground persistence**: authenticated chat sessions are stored server-side in SQLite, with local-history import.
- **Per-key rolling limits**: per-hour and per-day admitted-request limits, in-flight concurrency cap held through active streams, rolling 24-hour token cap, and admission activity recorded in SQLite (`keyActivity`). Schema v7 with migration `004-key-limits-and-share-links.js`.
- **Shareable key handoff links**: owner API `/api/keys/:id/share` (strict dashboard/CLI auth, note, expiry, regenerate, revoke), dashboard Share drawer, public `/share/[token]` page, and public-origin resolution from forwarded host/proto headers.
- **Dashboard and landing polish**: refined shell, page surfaces, responsive sizing and public pages, with accessibility target-size fixes.
- **Models**: combos publish the primary backing model's context window, limits, capabilities and modalities instead of the minimum across fallback members; nested combos resolve with cycle guards.
- **Streaming**: committed streaming responses stay alive past the account-rotation deadline; synthesized abort/premature-EOF terminals start on a clean SSE boundary.
- **Docs**: README and `docs/FEATURES.md` updated with the new features and source provenance (New API clean-room, LiteLLM, ZRouter).

## Fixes
- **Security (#6379 / #6348)**: CLI tokens are validated against the local machine secret with a UTF-8 byte-length guard and constant-time comparison across the dashboard guard, database export/import, reveal guard and key-management routes; password reset now requires a valid CLI token or a local request carrying a valid dashboard JWT even when `requireLogin=false`; `custom-server.js` strips Next.js preview/middleware bypass headers and drops `x-9r-cli-token` on proxied or non-loopback requests (including h2c replay); database export/import requires a valid dashboard session for non-CLI callers before password verification or body parsing; `/api/settings` and `/api/keys` enforce route-level auth in addition to middleware.
- **Streaming**: non-streaming and streamed translation fixes, including non-SSE upstream status propagation and terminal event boundaries.
- **Database**: backup restore remains authenticated before decompression and bounded for gzip uploads.

# v3.5.0 (2026-12-16)

Follow-up release to 3.4.0 with security hardening, engine reliability fixes and dashboard polish. CLI remains at 1.1.0.

## Features
- **Version check**: `/api/version` now resolves the latest application release from GitHub Releases instead of the npm CLI package version.
- **Dashboard typography**: minimum label size is 11px, standard dashboard pages use 22px/28px headings, provider detail pages use 28px/34px on mobile and 36px/40px on desktop, radii and the 3px focus ring follow design tokens; other pages keep their existing heading sizes.
- **Gateway status**: the header reads `Gateway healthy` with `Last checked`, and stale translated text no longer overwrites live status updates.
- **Usage**: mobile horizontal overflow is fixed; the route activity table fits its panel with sticky controls; the recent requests table fits the desktop panel including `In / out` and `Time` and scrolls inside its region on mobile with the first column pinned; React Flow controls use theme colors with 44px targets.
- **CLI Tools**: the no-snippet message wraps, copy state is clearly disabled when no snippet is declared, and headings use `Client setup` and `Registered clients` with a setup guide link.
- **Accessibility and copy**: one semantic `h1` per page (the ribbon title is no longer an `h1`); Endpoint, ConnectionRow and provider lane labels are truthful; the provider risk notice shows one warning marker; header search uses `Search`; visible em dashes are removed from UI copy.

## Fixes
- **Security**: management GET responses for `/api/settings`, `/api/webhooks`, `/api/automation/ammail` and `/api/automation/codebuddy` mask secret values and expose `has*` presence flags; spawn-capable routes (`/api/pxpipe/*`, `/api/headroom/restart`, `/api/headroom/extras`, `/api/automation/codebuddy*`) are local-only; the ammail webhook accepts signed callbacks and verifies a non-empty secret with constant-time HMAC over the raw body; DNS-resolved loopback SSRF is blocked in provider-node validation and cowork MCP probes; database export/import preserves API-key credit, quota, rate-limit and usage fields.
- **Automation**: CodeBuddy uses real provider-connection helpers, Cloudflare AI setup returns a JSON response, spawn secrets pass through the environment with redacted logs, and delete handlers await the database connection.
- **Usage and budgets**: stream usage accounting uses real upstream usage instead of estimates; prepaid budget reservations settle on zero usage, cache hits and early errors; failed non-chat requests refund their estimate.
- **Streaming and translation**: non-streaming responses are translated to the client format for every supported format, and non-SSE upstream failures return their HTTP status and error.
- **Request handling**: HTTP/2 cleartext downgrade body buffering is bounded with timeouts; oversized request bodies are rejected before buffering; non-chat bodies require authentication.
- **Networking and caching**: provider URL credentials (for example Vertex `?key=`) are masked in request logs, error records and console errors; MITM DNS-bypass requests honor abort signals and connect timeouts, with 502 on DNS failures; provider fetches and retries share timeout signals; fusion reuses a lone panel response and reserves budget per upstream call; response cache keys include all generation-affecting fields; image URL conversion routes through the shared SSRF fetcher.

## Behavior Changes
- Remote unauthenticated calls to spawn-capable routes return 403 `Local only` instead of 401; they remain denied.
- Management GET responses expose `has*` secret-presence flags.

## Known Issues
- On mobile, the Usage start/end date inputs truncate the placeholder to `mm/dd`.
- Opening an LLM combo id on the media-combo detail page can show missing provider icons (404).

# v3.4.0 (2026-12-16)

Major release covering the 2026-11 upstream sync plus gateway security, stream and translator fixes, and dashboard/CLI updates. CLI 1.1.0 is included.

## Features
- **Providers**: added SenseNova and SenseNova Intl, standalone Qwen (`qwen`/`qw`), MiniMax Code (`mm`/`mmg`), Runcrate, TinyFish search/fetch, synthetic.new, dahl/atria/agnes aggregators, qoder-cn (`qdcn`), Command Code `/alpha`, Zed OAuth/auto-import, GitHub Copilot embeddings/catalog, CodeBuddy (-intl/-cn), Cline/ClinePass quota and cline-free tier, Grok CLI 1.0.44/Grok 4.7 500k, and Nous attribution.
- **Codex and OpenAI**: added GPT-6.1 Terra, GPT-6.2 Sol/Astra, 1M variants, GPT Image 2.5/2.6/2/1.5 rows and native `images/edits`, with Codex-only bare slugs, catalog-gated routing, Responses-Lite transport, hosted web_search preservation and single-source Codex CLI identity (0.167.1); retired gpt-5.5 was removed. The fork keeps its 1.05M GPT-6 window and pricing.
- **Claude, Antigravity and Gemini**: Claude parity fixes, cache markers and beta flags; Antigravity hub fingerprint and Gemini 4 Carbon/Argon/Hydrogen/Neon tiers; Gemini 4 pricing; Gemini trailing model-turn and functionCalls guards.
- **OpenCode and Cursor/Kiro**: OpenCode Union Alpha via Messages (`/inference/v1/messages`, `targetFormat: claude`), free-tier diagnostics, glm-5.3-flash reasoning, session-id timestamp encoding, opencode-go deepseek response format handling, free reasoning entries, zen deepseek effort levels, 330k cap for `oc/deepseek-v4.1-flash-free`, Claude reasoning on Messages, x-opencode-session validation, fingerprint tool-collision normalization, terminal-tool aliasing, new Go models and Kimi K3.1 Pro. Cursor AgentService empty-turn recovery, reasoning effort, strictProxy, Auto model and DashboardService quota; Kiro IDE 1.4.154 identity, region host guard, Gemini 4 Hydrogen tiers, `/v1/responses` CreateResponse fallback and Claude Opus 5.5 models.
- **Usage, quota and pricing**: DeepSeek credit display, Ollama `/api/balance` and cached_tokens, Claude reset catch-up with output_tokens in request details, gemini-4 real rate, billion/trillion chart formatting, daily usage masking, dated-build pricing, messages token-budget reserve, no-reserve billing and boot repair.
- **Dashboard**: `/v1/models` lists no-auth free providers; lazy charts/marked rendering; mobile layouts for Endpoint, provider models and CLI Tools; model picker regex/negation search, batch select and provider filtering; portal dropdowns/tooltips; explicit custom model type; named inputs, 44px targets and resolved placeholder keys.
- **CLI 1.1.0**: `connect` command for remote servers (`show`, `--save`, Pi/Oh My Pi), grouped searchable model selector, dynamic CLI-tools configs for Pi/OMP/Crush/ForgeCode/Smelt/CodeWhale, Pi cap/name preservation, faster launcher, PoW module shipping, tray fixes and arm64 packaging.
- **OpenCode Console and Command Code sign-in**: device-flow OAuth and credential storage, `/alpha` credential store, stream guard and loopback relay.
- **Streaming and translation**: streams open with a `: keep-alive` comment heartbeat; unknown models return 404 `model_not_found` instead of routing to a guessed provider; combos may share a real model name with bare names resolving to the combo; custom provider prefixes are validated; custom models whose ids collide with combos remain visible on their provider page.
- **Token Saver and Headroom**: per-stage savings display, dual-stack Headroom connections, DNS-pinned Headroom requests, one-command published Headroom image, installed-state detection and no setup prompt while the service is reachable. CLI Tools adds Auto-detect, per-tool snippets, detected/absent/check-failed/unavailable states, narrow-screen wrapping and explicit key selection before reveal.
- **Dashboard reliability**: failed reads and saves show alerts with Retry instead of empty or successful-looking states; API keys stay masked until an explicit action; setup snippets use the dashboard origin; Pricing lives under Settings; sidebar, breadcrumbs, 404 and Add Provider routes are consistent.
- **Combos**: confirm create/save/delete/strategy changes with toasts; Usage and analytics drop the table under the Trend chart; combo Manage keeps one panel open with inline member editing, save-on-success and mobile-friendly controls.

## Fixes
- **Security**: OAuth exchanges require a server-issued state bound to the provider and PKCE verifier, single-use with a 15-minute lifetime (Cline, ClinePass and Kimchi keep provider-compatible exceptions); production dashboard CSP drops `'unsafe-eval'`; management reads mask the MITM sudo password, provider web cookies, custom headers, proxy URLs and relay deploy responses with keep-masked-on-write; `/api/keys` lists metadata only and reveal is single-record, rate-limited, audited and `no-store`.
- **Security hardening**: the MITM interception listener binds `127.0.0.1` only; the SSRF guard blocks reserved ranges and DNS-resolved reserved addresses (`SSRF_ALLOW_FAKE_IP=1` allows `198.18.0.0/15` for fake-IP DNS); bulk-add keeps `LLM|id|secret` lines opaque; CLI-tools settings/status responses mask secrets (`no-store`) with `0600` config writes and control-character validation; database restore validates the CLI token in constant time, caps uploads, verifies auth before decompression and bounds async gunzip to 256 MiB.
- **Security and access**: model/provider test routes and `/api/providers/test-batch` require authentication regardless of `requireLogin`; model validation and per-IP OAuth login/poll rate limits are enforced; custom headers share a reserved-header blocklist; key update fields are bounded; key-secret rotation uses `/api/keys/[id]/regenerate`; the Zed credential helper is hardened; Qoder chat uses strict proxy handling with anti-replay.
- **Dependencies**: `next` ^16.4.6, `undici` ^7.30.2 (Node < 22.15 stays on 7.x), `node-forge` ^1.4.3; Docker pins `node:22.23.4-alpine`.
- **Streaming and transport**: single `[DONE]` handling; SSE error frames become HTTP errors on non-streaming paths; keep-alive sockets are capped and stale-socket replay is bounded; in-band aborts, zstd advertising and NUL bytes in the database are handled; stream termination writes structured records and an `errors.jsonl` ledger; request-log retention uses `REQUEST_LOG_RETENTION_HOURS` (default 24) and `REQUEST_LOG_MAX_BYTES` (default 2 GB).
- **Translator**: fixes across OpenAI, Claude, Gemini and Responses for whitespace tool deltas, thinking/effort mapping, Gemini tool-result `$ref` sanitization, literal `properties` and keyword-named parameters, and remote image MIME inference.
- **Routing and rotation**: account rotation no longer stops at eight attempts and uses a 75-second deadline; socket resets hand off immediately in combos and advance to the next endpoint without replaying after a response starts; stale keep-alive sockets are replayed once when safe (`FETCH_KEEPALIVE_TIMEOUT_MS`, `FETCH_FRESH_RETRY=off` disables replay).
- **Codex, Qoder and providers**: Qoder stream errors return real HTTP statuses; Codex refreshes tokens 10 minutes before expiry and avoids rotating refresh tokens unnecessarily; entitlement errors lock for 24 hours; gateway address snippets follow the dashboard origin; light/dark contrast, accessible names, 44px targets, switch/input labelling, quota status without emoji, keyboard-focusable scroll regions and custom-provider logo fallbacks were improved.
- **MiMo Free**: the retired upstream free endpoint was removed; `opencode-zen` `mimo-v2.6-flash-free` remains.

## Behavior Changes
- `/v1/models` exposes no-auth free providers (`oc/union-alpha`, `mmf/mimo-auto`).
- SSE streams open with the keep-alive comment frame.
- Non-streaming OpenAI-compatible requests no longer send `stream_options`.
- Reserved auth/hop-by-hop custom headers are rejected at API and runtime.

# v3.3.0 (2026-11-02) — Setup wizard, savings evidence, Headroom sidecar, security hardening

## CLI setup wizard
- The CLI Tools page now has a setup wizard: search tools by name or id, and the selection
  follows the first visible match instead of staying on a filtered-out row
- Snippets are built per tool from its declared steps (`{{baseUrl}}` → the gateway origin), then
  from `envVars.baseUrl`, then the generic `export` line — never a fabricated command
- Four honest states: detected, absent, check-failed, unavailable. A missing status key is not
  "absent"
- Only a declared `settingsFile` is shown; the wizard never invents a config path

## Savings evidence
- The Token Saver savings panel reads `/api/headroom/proxy/stats` and shows Before / After /
  Saved from `summary.compression`
- Explicitly labelled as the Headroom service's own totals, never as this gateway's billing
- A failed request shows "stats unavailable" instead of zeros

## Headroom automation
- Token Saver ships the pinned setup: Dockerfile, run command, loopback-only publish, sample
  payload, and a Test service button through the SSRF-guarded `/api/headroom/proxy/v1/compress`
- The container setup and enablement steps are copy-paste ready; Kompress stays off by default
  because it triples idle memory

## Fixes
- Compose aborts when `INITIAL_PASSWORD` or `JWT_SECRET` is unset, and the dashboard session
  rejects the published placeholder secret
- Endpoint keys are never rendered into a `title` attribute
- Proxy save checks `res.ok`, surfaces failures with `role="alert"`, and re-reads state
- `requireLogin=false` requires confirmation and shows a warning banner
- The Headroom proxy resolves DNS and refuses link-local and public targets (SSRF)
- Next.js 16.3.4 → 16.4.3

## Routing and usage
- Free-lane proxy binding is strict: direct egress is refused while bound or rotating,
  and the failure names the pool and the tried accounts
- Usage zero-gates the selected metric and replaces an all-zero table with an
  explanatory state
- Combo members can be renamed inline, in place, without creating a new combo
- Dead OpenCode free ids are removed from both registries, a guard blocks them at
  request time, `nemotron-3-ultra-free` is restored after verification, and a new status endpoint
  classifies 429 live / 410 retired / 400 unavailable with a 14-day TTL. Dashboard card added

## Notes
- `cli/` stays at 1.0.0
- The Console Log Headroom panel is deferred to a later release

# v3.2.6 (2026-10-27) — Gemini requests no longer end on a model turn

## Antigravity / Gemini translation
- Gemini rejects any conversation whose final turn belongs to the model:
  `400 INVALID_ARGUMENT — Requests ending with a model turn are not supported.`
  Clients that prefill, and agents that replay a trailing assistant message, hit this on
  every request — including subagent dispatch through the gateway
- `normalizeGeminiContents()` now closes such a conversation with a neutral user turn after
  merging consecutive roles, so the request is accepted and the model still answers the real
  last question. Conversations already ending on a user turn are untouched

# v3.2.5 (2026-10-26) — Codex entitlement lock, readable Change Log

## Codex account selection
- One account can be entitled to a plan and still be unable to serve a specific model.
  One plus account could fail every `gpt-6.1-sol` request with `model_not_found` ("not
  supported when using Codex with a ChatGPT account") while another plus account served
  them all
- The model-scoped lock existed but used the 5-minute cooldown, so after every cooldown the
  next request paid the same rejected round trip. Entitlement errors are permanent for the
  account: the lock TTL is now chosen from the error and is **24 hours** for
  `model_not_supported` / `model_not_found` / plan wording. Every other model-scoped failure
  keeps the 5-minute cooldown

## Dashboard — Change Log
- The popup rendered `CHANGELOG.md` through `marked()` with no stylesheet at all. Tailwind's
  preflight strips heading sizes, list markers and paragraph spacing, so every release block
  read as one flat wall of text
- The rendered markdown now has a real reading hierarchy: sized headings, a **sticky version
  heading** per section, restored bullets with token-coloured markers, readable line height
  and spacing, styled inline code and code blocks, and link styling
- The dialog is wider (`max-w-4xl`), declares `role="dialog"`/`aria-modal`, keeps loading and
  error states visible, and uses a contained scroll area

# v3.2.4 (2026-10-26) — Codex streams terminate with [DONE]

## Streaming
- A codex upstream speaks the Responses API while the client asked for OpenAI chat
  completions. The translator emitted `data: [DONE]` only when **both** sides were the
  Responses format, so the translated stream closed with no terminator and clients that
  wait for it hung until their own timeout
- OpenAI to OpenAI also runs in translate mode, where an incoming sentinel was consumed and
  never re-emitted, so a stream could end with zero sentinels
- One rule now drives both paths: `needsDoneSentinel` is true for OpenAI chat completions and
  the Responses API. Claude, Gemini and Ollama streams are untouched (Gemini rejects the
  sentinel)

## Reproduced with
- `cx/gpt-5.6-luna` and `gpt-5.6-terra` (missing sentinel); `deepseek-v4.1-flash`
  (duplicate sentinel)

# v3.2.3 (2026-10-26) — Hotfix: combo self-member picker and provider error text

## Combo member picker
- A combo could be offered as a member of **itself**. The add-model picker runs with
  `includeCombos`, so the combo under edit appeared in its own list; its value resolves
  back to the same combo, which made clicking it either add a cyclic member (dropped
  server-side, so nothing appeared to happen) or toggle nothing at all — reported as
  "the model add with the same name of combo model still happening"
- `ModelSelectModal` gains `excludeComboNames`, and the combo editor excludes its own
  name, so the picker can no longer emit a self-reference. Nested combos remain
  selectable

## Provider cards: the contentless "Provider error" placeholder
- `markAccountUnavailable` wrote the literal `Provider error` as `connection.lastError`
  whenever a handler passed an empty or non-string error, so almost every failing provider
  card showed the same message and the real cause (status, upstream text) was lost
- The lock reason is now derived from whatever the caller supplied: a string is trimmed and
  bounded, an error-like object contributes its `message`, and an empty value falls back to
  `Upstream error <status>`
- Rows already carrying the placeholder are rendered as `Upstream error <errorCode>` without
  mutating stored data; the next successful request clears them through `clearAccountError`


# v3.2.2 (2026-10-24) — Routing correctness: priority, plan-aware accounts, edge timeouts

## Connection priority
- The dashboard stored 1-based priorities but rendered `priority + 1` in the connection
  row while the card rendered the raw value, so a connection stored as `1` displayed as
  `02` on one surface and `#1` on the other. Both now render the stored value
- Reorder handlers sent a 0-based index and fired both priority writes concurrently;
  each PUT renormalizes the provider to 1..N, so a concurrent pair could land in the
  wrong order. Writes now use the 1-based index and are issued sequentially

## Account selection & fallback
- Codex accounts carry `providerSpecificData.chatgptPlanType`, which routing ignored. A
  free ChatGPT plan cannot reach paid-plan models, so every request for one burned a
  round trip and returned
  `400 "The 'gpt-6-sol' model is not supported when using Codex with a ChatGPT account."`
  Account selection now skips accounts whose plan cannot serve the requested model
  (`open-sse/config/codexPlans.js`), and reports "no account on a plan that includes X"
  instead of a generic unavailable
- That same 400 was classified as a client fault because the upstream names the model
  **family** (`gpt-6-sol`) rather than the requested id (`gpt-6.1-sol`), and the
  model-scoped anchor required an exact id match. The anchor now also accepts family +
  descriptor, so one wrong-plan credential rotates to the next account instead of failing
  the whole provider. Request-shaped text (`tool web_search is not supported when using
  streaming`) still does not lock an account
- Account rotation is bounded per request (`ACCOUNT_ROTATION_DEADLINE_MS` 75s,
  `ACCOUNT_ROTATION_MAX_ATTEMPTS` 8, both env-overridable) and the in-flight attempt is
  aborted at the deadline and surfaced as a retry-safe `504`. Previously a provider with
  hundreds of connections could rotate past the
  edge proxy's response window, so Cloudflare answered `524` and the combo never got an
  error to fall back on

## Dashboard
- Usage → Breakdown printed the raw routing id for custom providers whose node had been
  deleted, so one model appeared twice with one row unattributable. Provider labels now
  resolve through a single helper that prefers the node name, names deleted custom nodes
  (`Custom OpenAI provider (6d68d8e0)`), and never renders an empty cell
- Console log pane had no height cap, so its inner `overflow-auto` never engaged: the
  page scrolled instead and the view opened on the oldest lines. The pane is now capped
  and auto-tail works
- The combo model picker documents "click to add, click again to remove" but only removes
  when `onDeselect` is passed. The combo card and the capacity-adapter picker only passed
  `onSelect`, so clicking a member that was already listed silently did nothing. Both now
  pass `onDeselect`

# v3.2.1 (2026-10-20) — Fork merge: Bedrock, request-log retention, resilience

## Ship blocker
- Request-log retention: session logs are now bounded on disk
  (`REQUEST_LOG_RETENTION_HOURS`, `REQUEST_LOG_MAX_SESSIONS`, `REQUEST_LOG_MAX_BYTES`)
  with a throttled, fail-open, oldest-first pruner — a container can no longer fill its
  writable layer with request logs

## New providers
- AWS Bedrock + AWS Bedrock (xAI): SigV4 request signing, EventStream response framing,
  static access keys, profile/SSO via the optional `@aws-sdk/credential-providers`,
  a dedicated AWS credential form (Add + Edit), and masked/redacted provider API responses
- Nous Research (`nous`): OAuth and API-key auth modes
- OpenCode Zen (`opencode-zen`); AgentRouter (`agentrouter`), B.AI (`bai`),
  TokenHarbor (`tkhb`) registry entries

## Resilience & correctness
- Content-policy refusals no longer trigger cooldown, key rotation, or the breaker
- `410` and persistent `403` are request-scoped; distinct `refresh-invalid` error class
- Dated-build pricing fallback (`-MMDD` / `-YYYYMMDD`) for dated model ids
- SSRF guard resolves DNS fail-closed and bounded
- Combo fallback when an upstream returns HTTP 200 with zero content (JSON path)

## Catalog
- Gemini 4 Argon across Gemini/Vertex/Antigravity; Vertex API-key project + location
- Claude Sonnet 5.5 / Opus 5.5 with Antigravity quota + routing; retire Codex `gpt-5.5`
- OpenCode free tier targets `/inference/v1` with the v2 attested fingerprint;
  keyed lanes unchanged

## Other
- RTK (token saver) runs in-process under `open-sse/rtk/`, so it works inside the Alpine
  image without the Headroom proxy (Alpine has no python/pip)

# v3.2.0 (2026-10-08) — Route Matrix recomposition + picker truth

## New UI
- NewAPI-console recomposition: unified overlay system (dialog/confirm/popover/sheet)
  + endpoint, quota, console-log, usage (overview/logs/details/keys), skills rebuilt
  on one grammar; single scroll container (dual-scroll whiteout gone)
- Custom provider slug URLs (`custom-grip`, `custom-gripcla`) with legacy dual-resolve
- Manage-key modal is configuration-only (usage analytics live on Usage page)
- Console Log carries no Headroom setup (Token Saver only); quota axis marker fixed

## Picker truth (live-fetch removed)
- Playground picker no longer probes per-connection `/models`; sources are static
  catalogs + your added models (custom store + aliases), disabled-filter honored
- Quota order proven on real data: rendered cards == server expiring order, no
  provider clustering; usage sort survives repeated clicks (URL-persisted)

## Fixes
- Provider detail 500 (deleted state, dangling refs) — restored, slug-certified
- Console source column overflow; quota reset-axis stray marker

# v3.1.0 (2026-10-04) — Ledger completion: leftover surfaces, blue accent, usage depth

## New surfaces
- Endpoint, MITM, PxPipe, Translator, and dashboard home rebuilt on the route
- Logo-blue glacier accent replaces lichen green; missing `--color-primary-contrast`
  defined (washed-out selectors fixed, AA-compliant both themes)
- Material ligature spans purged repo-wide (405 → 0); Deploy Relay brand icons corrected

## Fixes
- Usage Breakdown zero-token bug: today/24h aggregation falls back to flat columns
- Dedicated Keys tab beside Details; request logs show status, masked key, error rows
- Quota accounts sort globally by expiring reset (pre-pagination, cached)
- Model lists unified on one curated source (combo-tail phantoms gone)
- Profile/CLI/MCP rebranded to KRouter9 identity; docs nav hash-free

# v3.0.0 (2026-10-03) — Switchboard Ledger dashboard + fix pack

## New dashboard
- Whole-app visual replacement: carbon/mineral + lichen tokens, Atkinson Hyperlegible
  Next + Commit Mono (self-hosted), Run/Measure/Configure navigation, signal rows and
  ledger bands, Lucide icons, visible-at-rest controls, focus management, mobile drawer
- Login rebuilt as a matching instrument panel; Settings, CLI Tools, Skills, Media,
  Proxy Pools, Token Saver, Console Log, Quota, and Usage overhauled on the same grammar

## Fixes
- Proxy pool URLs/hosts masked with confirm-to-reveal; usage error excerpts, pool
  `noProxy`/`lastError`, and console lines redacted (provider prefixes, entropy
  fallback, JSON credential forms)
- Model lists unified on one per-connection source: combo-named phantom entries
  (`grip/gpt-5.6-terra` class) no longer advertised under providers
- New-Chat creation cooldown (3s) stops session spam; custom providers pin to top with
  `provider/Name` display slugs
- Request logs show status code, masked key, and error rows; new per-key usage section
  with today-to-60d ranges
- Quota accounts sort globally by expiring reset instead of clustering by provider page
- Headroom one-click setup status (guidance only); console refresh-spam filter with
  1000-line buffer; CLI guided setup; 23/23 endpoints gain request/response examples
- Combos collapsed-by-default with drag reorder; docs section nav without URL hashes

# v2.1.0 (2026-10-02) — smarter combo limits, long tool names, eligibility handling

## Fixes
- Combo entries in `/v1/models` now advertise the smallest member context window
  (nested combos included), so agentic clients no longer overshoot a small member's limits
- Tool names longer than 64 characters no longer break requests or come back renamed:
  responses restore the exact names your client sent, on OpenAI, Claude, and Gemini paths
- Antigravity no longer silently drops tools whose names share a long prefix
- Capacity-adapter fallback model updated to `oc/mimo-v2.6-flash-free` (v2.5 retired upstream)

## Features
- Accounts rejected for Antigravity / Gemini Code Assist eligibility are parked for
  12 hours instead of retried every 2 minutes; other accounts keep serving. See
  `docs/ANTIGRAVITY-ELIGIBILITY.md` for how to fix the underlying account

# v2.0.0 (2026-10-01) — 1.1.1 series + playground/analytics/UI overhaul + own cache

## Fixes
- Combo resolution order + resolution-aware pre-filter (provider members kept)
- Account rotation on model-scoped 4xx with per-model locks + id anchoring
- Registry↔node id collisions resolved (tokenharbor/bai-api/agentrouter + slug aliases)
- Providers-page errorClass crash; proxy no-auth query/fragment masking
- Mid-stream SSE failures recorded as error; failed requests logged with status codes
- Disabled-model toggle honored; model-scoped 4xx combo fall-through

## Features
- Playground: Combos group, picker search, thinking variants, +upload menu, fresh landing, per-chat delete
- Analytics: unified Tokens/Costs state, quota email censor, per-key deep link, RPM/TPM locks
- Providers: agentrouter/bai-api/tokenharbor wiring, key-aware suggested models, connection test fallback, icons
- Combos: expandable chips, max-member context limits, configurable fallback delay
- UI: newapi-derived blue tokens, Public Sans, docs quickstart/copy buttons
- Own response cache (exact-match, identity-bound, default OFF)
- /v1/models: no blanket bulk-import; codex conservative catalogs

# v1.1.1 (2026-09-28) — combo routing order, opencode free-tier cloak, 4xx fall-through, disabled-toggle, 3 providers

## Fixes
- **Combo no longer skips members that share its name**: `provider/comboName`
  references now resolve to the provider instead of recursing into the combo,
  so every member is actually tried in order
- **Opencode free-tier 403 gone on CLI-shaped traffic**: the gateway now sends the
  expected client fingerprint (exact-case tool cloaking on both endpoints), so
  free-tier requests are no longer rejected as unidentified clients
- **Combo advances past unusable members**: model-scoped 4xx errors (unentitled model,
  retired slug) move to the next member instead of failing the whole combo; terminal
  errors name every model that was tried
- **Disabled-model toggle honored at request time**: dashboard toggles take effect
  immediately; account sticky-fallback behavior unchanged
- **Build**: fixed a stray syntax error in the dashboard providers page

## Features
- **Three providers wired**: AgentRouter, B.AI, and TokenHarbor, with key-aware
  suggested models, connection testing, and icons

# v1.1.0 (2026-09-21) — combo hot-loop fix + provider-level user agent + stop-reason fix

## Fixes
- **Combo hot-loop fixed**: self-referencing members are filtered before routing
  instead of recursing; cyclic combos now fail fast (~30ms) instead of wedging
  the gateway
- **User-Agent is provider-level only**: per-key UA fields removed from the
  Add-Key/Edit-Connection dialogs (the Add-Key dialog crashed on render); the 12
  presets merged into the connection-level list; a startup migration clears orphans
- **Database migrations run reliably again**: registry versions re-based above
  historically-stamped schema versions, plus a loud warning if a stored version
  ever exceeds the registry again
- **Responses `incomplete` no longer mislabeled as stop**: providers that burn output
  tokens on reasoning with zero content now translate to `finish_reason: "length"`
  with usage, instead of a dead empty `stop` turn that ended runs on tool tasks
- **Disabled accounts stay disabled**: re-adding or re-logging in can only
  deactivate, never reactivate; re-enable only via the explicit toggle. Bulk
  provider disable asks for confirmation with the affected count

## Features
- **Playground picker per-provider**: group headers show the provider name + key
  count, never key names; request routing unchanged
- **Docs button**: header menu gains Docs next to Change Log, serving the local
  `/docs` API reference
- **AgentRouter UA**: the configured user agent is sent as expected; no code change needed


# v1.0.0 (2026-09-20) — first complete release

## Features
- **Playground model picker**: live + static catalogs merge into canonical
  `alias/model` ids (re-rooted per connection, deduped), connected-but-empty
  providers show a typeable placeholder, 401 surfaces the sign-in message.
- **Key model policy picker**: whitelist/blacklist edited as chips + "Pick from
  catalog" (`ModelSelectModal` multi-toggle, placeholders rejected) with manual
  `provider/model-id` entry fallback.
- **Quota card states**: 30s client fetch timeout (no more forever-spinners),
  "No quota reported" empty state, "Quota depleted" banner.
- **Capacity-adapter combo pools**: pools accept combo names of any kind;
  server expands them to members (`getCapacityAdapterModels`/`augment…` take
  combosData, loaded lazily only when a pool entry is slash-less) and checks
  capability per member. Adapter picker lists combos with a capability note.
- **Local changelog**: `GET /api/changelog` serves this deployment's own
  CHANGELOG.md; dashboard modal uses it instead of a hardcoded upstream URL.
- **Brand/links**: real KRouter9 logo in sidebar/login/landing; all repo links
  point at `Konaimav2/KRouter9` (the old `decolua/krouter9` URLs 404);
  Cursor provider page links to `status.cursor.com`.
- **Thinking nearest-match clamp**: requested reasoning level is clamped to the
  model's supported set (above max → model max, below min → model min, exact
  hits pass through; `none`/`off`/`minimal` stay distinct; `ultra`→`max`
  alias). Dashboard `auto` passes the client's own value through and sends
  nothing when absent; 9router never overrides request thinking.
- **Combo swap announce**: model swaps log a warning naming the combo and the
  failure; terminal combo errors list every tried model. Mid-stream
  stall/abort now emits a shaped terminal error event (OpenAI/Claude/Responses)
  instead of a silent truncation.
- **Relay hardening**: 25 MB entry body limit wired at `/v1`; ~4 MB relay
  egress cap with a clear 413; 413 exempt from account/model fallback.
- **Stream decoding**: shared streamed UTF-8 decoder (no more split-multibyte
  mojibake) in Responses transformer, Ollama transform, and Kiro inspector.
- **Wenyan opt-in**: classical-Chinese caveman levels require explicit opt-in;
  otherwise fall back to `ultra` so replies keep the user's language.
- **Upstream backports**: DeepSeek v4.* effort/vision flags, 4xx-no-cooldown,
  Kiro tool-result placeholder + underscore preservation, tool-result image
  forwarding, Kiro thinking display preservation, opencode stable session +
  403 UA fix, Zen `delta.reasoning` + declared-caps honoring.

## Fixes
- **Invalid reasoning level**: unknown thinking strings now fail with
  `400 invalid reasoning level` instead of being forwarded as invalid enums.
- **Non-empty errors**: every error path guarantees a non-empty
  `error.message` (no more `<none>` in client retry banners).
- **Hot path**: token estimates skip full `JSON.stringify`; settings cached
  with 2s TTL; policy/budget helpers hoisted to static imports.

## Security
- Third-party fork `allxd9router` (npm-only, no public source, sole
  maintainer, closed-source billing layer in minified output) evaluated and
  **rejected**: do not install; no routing features worth mining. See
  `docs/FEATURES.md` "Rejected forks" section.

# v0.5.78 (2026-09-12)

## Features
- **Custom providers**: per-node request timeout + custom headers ("curl-like"),
  and a curated 5-choice User-Agent selector (9Router default `krouter9/<ver>`,
  OpenCode, Claude Code, Browser, Custom) on Add/Edit Compatible modals.
- **Playground**: dashboard chat playground (`POST /api/dashboard/chat/completions`)
  with TTFT/total/token metrics, exposed as the first sidebar item; saved
  sessions in localStorage.
- **API keys**: credit/token-quota budgets with usage display and enforcement
  (402 credit exhausted, 429 token quota exhausted) on every billable endpoint.
- **API docs**: browsable `/docs` reference page plus an OpenAPI 3 spec at
  `GET /api/docs/openapi.yaml`; footer links fixed.
- **Upstream v0.5.75 backports**: codex Version header + image models,
  deepseek Anthropic tool types, cline/clinepass/airforce envelope + catalog
  fixes, antigravity weekly quota + free-tier tracking, stale-lock clearing,
  Claude Fable weekly limit parsing.

## Fixes
- **Streaming**: every streaming chat request returned 500
  ("reading 'pipeThrough'") in combo routing — `pipeWithDisconnect`
  now accepts a bare ReadableStream.
- **Combo mid-stream 200 trap**: `comboName` was never threaded into
  `handleChatCore`, so the first-chunk check never ran. Combos now advance on
  upstream 200-then-error/death.
- **Non-stream 200 trap**: upstream 200 with an error/empty body is rejected
  (502) so fallback advances.
- **Smarter rotation**: client-fault errors (400/406/422, validation) no longer
  lock a healthy account; provider-fault text still wins.
- **Auth**: dashboard playground always requires a session/CLI token (the
  `requireLogin=false` bypass can no longer expose free inference).
- **Secrets**: request-log masking restored (authorization/cookie/api-key);
  custom header values never logged.
- **Provider section at ~3000 connections**: paginated `/api/providers`
  (`?mode=full` for legacy callers), server-side stats, bulk toggle endpoint,
  incremental detail render, single shared cooldown clock. CLI uses
  `?mode=full` so its connection list is not truncated.
- **Header hardening**: custom headers lowercased/validated at parse, persist,
  read and use; reserved auth/cookie/host headers refused.

## Performance
- Observability bodies truncated at push + byte-capped buffer; `allTime`
  aggregated in SQL; stream accumulation bounded (UTF-8 aware); circuit
  breaker / antigravity / rate-limit maps bounded; request-log writes queued.
  Caps configurable in Settings → Observability.

## Notes
- DB schema v3 → v4 (additive `reservedCost`/`reservedTokens` on `apiKeys`).
- Deferred: kiro wire-format rewrite, Claude cache-budget cap, video
  (OpenRouter/Vertex) providers — need dedicated ports.

# v0.5.69 (2026-09-05)

> Ported into KRouter9 from decolua/9router v0.5.69 (19 commits) with Zen-superset
> merges preserved. kiro slug remains `kiro` (upstream alias `kr` kept back-compat).


## Features
- **Codex**: add GPT 6.0 Astra (`gpt-6-astra`) with vision, thinking and search capabilities
- **Usage**: add Claude Fable quota tracker support with weekly window normalization (`weekly fable (7d)`)
- **Dashboard**: group Antigravity Gemini and Claude quotas in Quota Tracker, prune stale hidden keys
- **OpenCode Go**: add `muse-spark-1.3-contributor` model and support parallel tool calls on Responses path (#3819)
- **Providers & Models**: align CodeBuddy-CN catalog/capabilities with server config; add GPT-5.6 Sol, Terra, Luna image aliases on Codex (#3806); refresh Qoder catalog with capability mapping and image pass-through
- **CLI tools**: replace Copilot MITM with VS Code extension setup guide
- **Gemini**: persist and replay `thoughtSignature` scoped by session namespace

## Fixes
- **Claude**: normalize adaptive auto effort (`output_config.effort`) (#3792)
- **Antigravity**: prevent Google anti-abuse rate limits during multi-account refresh (#3813)
- **Anthropic-compatible**: forward Claude beta flags to nodes fronting Anthropic (#3797)
- **Dashboard**: dynamic mode label for local/remote detection (#3801)
- **Codex**: format reset credit API errors cleanly (#3778)
- **Security**: guard cowork MCP tools probe against SSRF (#3783)
- **OpenCode Go**: track OpenCode Go quota (#3791) and send stable session headers (#3800)
- **Logger**: suppress noisy background token refresh logs
- **CLI**: export packed `.tgz` directly into workspace root instead of parent directory

# v0.5.65 (2026-09-03)

## Features
- **Fetch**: add Ollama Cloud web fetch provider
- **Gemini / Antigravity**: add Gemini 3.8 Flash support and bump IDE fingerprint to 2.11.0
- **Claude**: add Claude Fable 5.1 support (adaptive thinking with `output_config.effort`), bump Claude Code fingerprint to 2.1.258 for new-model access
- **Providers**: add client-side status filter (All / Active / Inactive / No connection) on the Providers dashboard; add max height and scroll for connection list
- **Providers & Models**: streamline tokenrouter model catalog down to 22 flagship/newest models and add missing provider icons; refresh Codebuddy-CN catalog (add hy4-preview/hy3/glm-5.3/kimi-k3-1, drop EOL glm-5.0/glm-4.7)
- **Models**: capability toggles (vision, reasoning) when adding custom models with upsert and live caps refresh
- **CLI tools**: support saving and managing custom API key presets
- **Quota**: add usage and rate-limit tracking for Groq via `x-ratelimit-*` headers
- **i18n**: complete Indonesian translation (1391 keys)

## Fixes
- **Security**: close SSRF guard bypasses in `ssrfGuard.js` (alternate IPv6 encodings, hostname trailing dots, wildcard DNS resolution check, safe redirect handling) (#3714)
- **Model markers**: strip the `[1m]` context marker Claude Code appends to model names (`claude-opus-5[1m]`) preventing model resolution failures (#3690)
- **Claude**: drop `server_tool_use` blocks carrying foreign IDs to avoid Anthropic 400 rejections; never anchor cache breakpoints on `defer_loading` tools (#3567)
- **Antigravity**: strike-break optimistic quota readings that keep 429ing by blocking the connection+model pair for 15m after 3 strikes (#3681); preserve client identity on model catalog requests (#3414)
- **Auth**: protect root `/responses` rewrite requiring API key validation in dashboardGuard
- **Chat & Docker**: return 503 Service Unavailable when all credentials are rate-limited; explicitly bundle `node-machine-id` into standalone Docker runtime image
- **OpenCode**: route Muse Spark models to `/zen/v1/responses` and declare vision support; filter inactive free model
- **Kiro**: preserve inline images as OpenAI-compatible `image_url` parts in OpenAI MITM; remove redundant top-level `systemPrompt` from payload
- **Usage**: read Responses-shape `cached_tokens` in `extractUsageFromResponse` for non-streaming traffic
- **Models**: support single model lookup with provider-prefixed IDs (e.g. `cc/claude-sonnet-5`)
- **Translator**: route Gemini thinking through `reasoning_effort` on OpenAI-compatible wire; convert `prefixItems` and ensure array items in Gemini schema sanitizer
- **UI**: apply persisted theme before first paint to prevent flash on reload; translate combo vision adapter label

# v0.5.59 (2026-08-29)

## Features
- **Search**: new web search providers — Antigravity (Google Search grounding
  on the existing OAuth account pool, citations keyed and merged by URL) and
  Xquik (X search with `x-api-key` auth, cursor pagination, credit-based
  usage), both on `POST /v1/search`. Based on #3437 by @Nautilaceae
- **Search**: ollama-search and zai-search borrow a chat provider's API key
  instead of requiring their own connection, driven by a new
  `credentialFallback` registry field. zai-search later folded into the `glm`
  provider itself so the web search page shows the shared connection
- **Models**: daily background sync of model capabilities from models.dev —
  modalities keyed by model id (majority of sources must declare one),
  context/output limits keyed by provider + model, strictly additive and
  sitting below the hand-written tables. ETag + mtime cache, 60s startup
  delay, `MODEL_CATALOG_SYNC=off` to disable
- **Models**: add GLM-5.3-Flash (1M context, natively multimodal), DeepSeek
  V4 Vision, Grok 4.5/4.6 (500k context); correct glm-4.6v/4.5v video input
  and output limits, backfill glm-4.6v on glm-cn
- **Usage**: show the Zed plan quota on the dashboard — plan, edit
  predictions, hosted model requests and billing-cycle reset; unlimited rows
  render as "N used · Unlimited"
- **Usage**: track GPT-5.3-Codex-Spark quota windows (spark_session /
  spark_weekly) from the Codex usage response (#3431)
- **Antigravity**: quota-aware routing — on 409/429 fetch live quota for the
  exact per-model resetAt and skip only the exhausted account/model pair;
  report the earliest reset when every account is blocked (#3561)
- **Antigravity**: map image `size` to the aspect-ratio model suffix (-WxH);
  add the Gemini 3.7 Flash tiers to MITM defaultModels so they show up in
  the dashboard model-mapping table
- **Dashboard**: bulk import Grok CLI accounts from JSON — paste an array or
  drag-drop multiple .json files, all OAuth connections created in a single
  call, mirroring the codex flow
- **CLI tools**: endpoint presets shared across every tool card through one
  live-resyncing store, instead of per-card localStorage copies that never
  saw each other's saved endpoints
- **Token Saver**: configurable compression timeout (`headroomTimeoutMs`) —
  the fixed 3000 ms made busy machines time out and send inconsistently
  compressed bodies, hurting prompt caching
- **i18n**: pt-BR expanded to 1132 terms

## Fixes
- **Claude Code**: add Claude Fable 5.1 and advertise Claude Code 2.1.258 in
  both the request header and billing identity; use its permanent adaptive-thinking
  mode with `output_config.effort`
- **Stream**: record usage when a client closes on the terminal event — the
  Responses API has no [DONE] sentinel, so codex closed the socket on
  `response.completed` and cancelled the reader before flush() ran its usage
  side effects; the tail now lives in a once-guarded finalizeStream(). Also
  stop logging a disconnect for every completed Responses call
- **Stream**: parse the trailing NDJSON line an Ollama stream leaves behind
  without a closing newline — the final chunk carrying `done_reason` and the
  token counts was dropped
- **Session**: read the Claude Code session id from the
  `x-claude-code-session-id` header — `metadata.user_id` is dropped by
  Responses translation, splitting one conversation across several
  `prompt_cache_key` values and missing the upstream prefix cache
- **Usage**: preserve nested `cached_tokens` — the top-level-only read
  persisted `cached_tokens: 0` for every Responses-format provider (codex,
  grok-cli, …), billing cache hits at the full input rate
- **Usage**: GLM quotas accept CREDIT_LIMIT plans and multi-interval windows
  (5h session / 7d weekly) instead of overwriting a single "session" key
- **Models**: the catalog sync no longer erases its own output — deltas were
  measured against the previous run's writes (the second run cut `providers`
  from 20 entries to 5); one vote per provider in the modality tally, ETag
  restored from file on startup, and the worker thread dropped after the
  bundler rewrote its path into a module-not-found error
- **Executor**: CommandCode returns errors as a `type:"error"` event inside
  an HTTP 200 NDJSON stream — peek the first events before committing, abort
  and return a real 4xx/5xx so combo/account fallback triggers instead of
  streaming the error text as content
- **Search**: scope failure locks on the credential-fallback path — a failing
  search locked `modelLock___all` and took the shared glm key offline for
  chat as well; locks are now attributed to the connection's owner and
  scoped to `websearch:<provider>`
- **Providers**: connection tests get a 15s AbortSignal timeout instead of
  hanging and exhausting the browser socket pool; guard undefined provider
  names on the providers page
- **Antigravity**: sanitize competing-client branding via a config-driven
  rule table (Zed's Claude-agent prompt, opencode → antigravity) — upstream
  answers 429 Quota Exhausted. Applied in the executor so the shared
  openai-to-gemini translator leaves gemini/vertex/zed untouched
- **MiniMax**: preserve images on the sourceFormat-matched OpenAI transport
  — MiniMax-M3 resolved a Claude-shaped body posted to the OpenAI endpoint,
  silently dropping `image_url` blocks (#3418)
- **Claude**: decloak tool names in same-format streaming passthrough —
  OAuth-cloaked names (CLAUDE_TOOL_SUFFIX) leaked to the client and every
  tool call was rejected as unknown
- **Tools**: default a missing `tools[].type` to "custom" on Claude-format
  requests — strict Anthropic-compatible gateways (MiniMax) reject the
  request with 400 otherwise
- **Translator**: zai thinkingFormat sends the top-level `reasoning_effort`
  object GLM-5.2+ requires — every GLM-5.x request ran at the model default
  (max); gated on GLM-5.2+ since older GLM does not read it (#2721)
- **RTK**: system prompt injection matches each target wire format
  (Chat/Responses/Claude/Gemini/Kiro) and is exact-idempotent across retries,
  so distinct prompts sharing a long prefix are no longer collapsed (#3202).
  Also set the diagnostic before the silent null return on Responses
  translation failure so the panel is no longer blank
- **OpenCode**: route muse-spark through /zen/v1/responses (it 500s on
  chat/completions), normalizing the Chat fields the Responses API rejects
  and clamping max/ultra effort to xhigh
- **CLI**: install better-sqlite3 without build tools on Node 22+ (N-API
  13.0.3 ships per-platform prebuilds, `--ignore-scripts` skips the implicit
  node-gyp build); Node < 22 stays on 12.6.2, working installs untouched
- **CLI tools**: send the API key Codex actually reads —
  `[model_providers.9router.http_headers]` instead of auth.json (which left
  every request 401 and clobbered an existing ChatGPT login); subagent model
  moved to `agents.default_subagent_model`
- **OAuth**: refresh Cline tokens with the extension JSON contract
- **Dashboard**: clamp the API key mask length — keys shorter than 8 chars
  threw RangeError and crashed the media-provider detail page
- **UI**: wait for the Material Symbols font itself before revealing icons —
  `document.fonts.ready` resolved before the 4MB woff2 even started loading,
  leaving icons blank until a second load

# v0.5.55 (2026-08-14)

## Features
- **Auth**: native SAML 2.0 SSO alongside OIDC — AuthnRequest generation, ACS
  assertion handling, SP metadata export, admin config test, replay-protected
  via a `saml_state` cookie matched against `InResponseTo`
- **Providers**: add Alibaba Token Plan (`token-plan.ap-southeast-1`) — the
  fourth Alibaba key type, Singapore-only and OpenAI-compatible transport only
- **Providers**: add `glm-5.3` to GLM Coding and GLM (China)
- **Providers**: Kimchi accepts API keys as well as OAuth (dual auth), with a
  working Test Connection for both modes
- **Antigravity**: add Gemini 3.7 Flash and its tiered high/medium/low variants
  (also in the Gemini registry) with pricing and quota tracking
- **TTS**: add Fish Audio — model id travels in an HTTP `model` header, voice
  is a `reference_id` (preset or cloned voice model)
- **OpenCode-Go**: route by request format via declared transports instead of
  forcing every client into `/messages` — Codex/OpenAI clients no longer pay a
  lossy Responses→OpenAI→Claude double translation. Per-model `supportedFormats`
  guard; the bespoke executor is gone (its shared `_lastModel` cache could cross
  auth headers between concurrent requests)
- **Usage**: dedup + cache Claude quota calls (120s TTL keyed by access token,
  in-flight promise dedup, last-good read on soft failure) to stop multiple
  tabs tripping 429; manual refresh (↻) sends `force=1` to bypass the cache

## Fixes
- **Docker**: ship `sql.js` in the image so the pure-JS DB fallback can start —
  file tracing carried the package's JS without `dist/sql-wasm.wasm`, so a
  container with no native driver aborted with ENOENT and never got a database
  (#3248)
- **Usage**: read Gemini `usageMetadata` out of the antigravity `{ response }`
  envelope — every non-streaming antigravity request logged `IN 0 | OUT 0`
  (#3260)
- **Claude**: re-anchor passthrough cache breakpoints — the client's own
  `cache_control` markers point at pre-normalization offsets, so the tail was
  re-cached every request. Last system block and last tool pinned at 1h TTL,
  last assistant turn at 5m, mid-conversation system messages folded into the
  neighbouring user turn instead of hoisted into `body.system`
- **Combos**: detect images from Hermes and attachment payloads (`images[]`,
  `experimental_attachments`, message-level `image_url`/`audio_url`, inline
  `data:` URIs) so the Vision Adapter auto-switch fires for Hermes/Ollama/
  Vercel AI SDK shapes
- **Kiro**: intercept chat via `x-amz-target` — Kiro IDE 1.0.228+ moved
  `GenerateAssistantResponse` to `POST /` + header, bypassing MITM. Also emit
  the now-mandatory initial-response frame and map the `auto` model slot
- **Kiro**: report real output tokens and stop discarding usable turns
- **Qoder**: detect billing blocks at stream start and return a synthetic 403
  so combo/account fallback triggers instead of leaking the error into chat
- **Antigravity**: strip competitive system prompts (Zed IDE's Claude-agent
  prompt) that Antigravity flags with a 429 Quota Exhausted
- **OpenCode**: send the official client fingerprint on free-tier requests so
  the Console stops classifying traffic as unidentified and rate-limiting it;
  session id resolves conversation-stable to preserve prompt caching
- **Responses**: don't close the message on an empty `tool_calls` array — some
  providers attach one to every chunk, and the truthy check ended the message
  on the first content token (#3234)
- **Translator**: preserve `prompt_cache_key` when converting chat to responses
- **Models**: expose snake_case token limits on `/v1/models`
- **Combos**: strip `stream_options` from the Fusion panel fan-out to avoid a
  DeepSeek 400 (#3024); raise the dashboard model-test probe budget to 1024 and
  soft-pass reasoning-only responses (#3010)
- **Headroom**: the toggle reflects the `headroomEnabled` setting even when the
  proxy is down — it previously showed OFF while the engine kept calling
  `/v1/compress`; proxy status stays visible via the status chip
- **Hermes**: add the `api_key` parameter to the model block in YAML config
- **Providers**: add llm7 to provider test support

## Docs
- **i18n**: add Spanish, French, and Brazilian Portuguese README translations

## Security
- **Real IP**: `x-9r-real-ip` and the Host fallback were trusted from
  client-controlled headers whenever `custom-server.js` was not in the request
  path (`npm run start`, `start:bun`), letting a remote caller pose as local to
  skip API key auth and reach `LOCAL_ONLY_PATHS` (`/api/mcp/*`,
  `/api/tunnel/enable`, `/api/auth/reset-password`). The server now stamps a
  per-process `x-9r-peer-token` on every request it sanitizes and only trusts
  `x-9r-real-ip` behind it — falling back to Host in development and failing
  closed in production (GHSA-pjm4-8fpg-f9p6). Also fixes IPv6 loopback
  detection (`::1`, `::ffff:127.0.0.1`) and routes `npm run start` /
  `start:bun` through `custom-server.js`
- **Search**: `resolveBaseUrl()` rejects client-supplied non-public baseUrls
  (SSRF guard on `/v1/search`)
- **Login**: fresh-install remote login with the default password returns 403
  without issuing a JWT
- **Usage**: `/api/usage/request-details` redacts request/response payloads

# v0.5.50 (2026-08-05)

## Features
- **Providers**: add TokenRouter (300+ models via OpenAI-compatible gateway) with
  exact per-model pricing for 110 models and `reasoning_effort` thinking config
- **Providers**: add Self-hosted STT / TTS / Embedding — point 9Router at your own
  OpenAI-compatible speech and embedding servers (whisper.cpp, faster-whisper,
  Kokoro-FastAPI, llama-server, vLLM, Infinity). Unlike the named cloud providers
  these read `baseUrl` per connection, so one provider can front several machines
- **Combos**: default-enable vision/audio capacity adapter (auto-routes to a
  vision/audio-capable model when the target lacks that capability, falling back
  to `oc/mimo-v2.5-free`), wired into chat handler routing
- **Endpoint**: auto-provision a "Default Key" for first-time users so `/v1`
  works without a manual dashboard step
- **Codex**: support GPT-5.6 Max/Ultra reasoning-level overrides (cx/ routes only)
- **Qoder**: support PAT (Personal Access Token) connections end-to-end, alongside
  OAuth device flow
- **CLI tools**: add OpenDesign (manalkaff/opendesign) support
- **Headroom**: report effective payload savings (tool schema/history bytes broken
  out, byte-savings % reflects actual outbound reduction)
- **Ollama**: Cloud quota tracker (session + weekly) + proactive background OAuth
  token refresh scheduler for all providers

## Fixes
- **Providers**: remove Qwen (OAuth flow stopped working reliably)
- **Passthrough**: detect codex-tui/Codex Desktop as native Codex client — they
  were falling through to the translator and losing fields like `reasoning.summary`
- **OAuth**: scope antigravity header fixes to loadCodeAssist/onboardUser only
- **OAuth**: keep `open` external in the build so xAI/Grok token refresh works on
  Windows
- **OAuth**: declare missing `searchParams` in register-session handler (was a
  500 instead of JSON on error)
- **DB**: `ENABLE_REQUEST_LOGS` env var now overrides the UI setting correctly;
  observability defaults to off (opt-in)
- **Translator**: preserve Codex Responses Lite tool use across chat-native
  OpenAI-compatible providers
- **Translator**: don't drop image-only user messages in `prepareClaudeRequest`
- **Translator**: drop JSON Schema keywords Gemini rejects (`uniqueItems`,
  `contains`, `multipleOf`, `unevaluatedProperties`, `unevaluatedItems`,
  `contentSchema`)
- **Claude**: remove global header cache that leaked one client's identity
  headers onto another client/account sharing the server; gate `anthropic-beta`
  by model instead
- **Antigravity**: drop retired Gemini 3.0 quota tiers, show Gemini 3.6 Flash
  usage bars
- **Cloudflare AI**: declare API key authentication (dashboard showed "No
  connections" despite an active key)
- **GitHub Copilot**: hold monthly-exhausted accounts until UTC month reset
  instead of only cooling down 120s
- **CodeBuddy**: dodge Tencent CN content filter, add usage tracking, normalize
  codebuddy-intl messages
- **Usage**: stop losing cached prompt tokens in the forced-SSE→JSON path
- **Grok CLI**: display the public subscription tier from the OAuth token claim
- **Providers**: count apikey connections for Ollama free-tier card; free-tier/
  apikey providers without `authModes` now default to apikey (were treated
  oauth-only)
- **Build**: include static/public assets in standalone output (login page hung
  on 404s when run via PM2)
- **Server**: support IntelliJ IDEA OpenAI-compatible clients over HTTP (h2c
  upgrade handling)
- **Auth**: redirect already-logged-in sessions away from `/login`
- **CLI tools**: enable Apply button for dynamic OpenAI/Anthropic-compatible
  provider connections
- **CLI**: include complete API artifacts in the CLI package
- **TTS**: a bare self-hosted model name is the MODEL, not the voice — `kokoro`
  was parsed as a voice against a default model, 404ing or synthesising with the
  wrong one
- **Embeddings**: self-hosted embeddings no longer fall back to `api.openai.com`
  when a connection has no `baseUrl` — that silently sent the input text and API
  key to OpenAI under a provider named "Self-hosted"
- **Embeddings**: an adapter that rejects a misconfigured connection now returns
  400 with the reason instead of escaping the handler uncaught
- **Embeddings**: bound the upstream fetch with `FETCH_CONNECT_TIMEOUT_MS` — an
  endpoint that drops packets never returns headers, so the request previously
  hung indefinitely

## Docs
- **i18n**: fix port typo, add RTK Token Saver feature descriptions

# v0.5.45 (2026-07-30)

## Features
- **TTS**: add Xiaomi MiMo text-to-speech (preset voices 冰糖/茉莉/苏打/白桦/Mia/Chloe/Milo/Dean, style control, language hint dropdown with Auto-detect, i18n for Style label/placeholder)
- **Providers**: add Poolside (OpenAI-compatible)
- **Providers**: add api-airforce, baidu, bazaarlink, bluesminds, kilo-gateway, llm7, morph, sambanova, tencent
- **OAuth**: zed / trae / windsurf providers + harden callback proxies
- **CLI tools**: set Claude Code max context tokens
- **Qoder**: PAT auth + refresh model list
- **Gemini**: Gemini 3.6 Flash tier routing + Gemini 3.5 Flash Lite
- **Claude**: bump default Opus to `claude-opus-5`
- **Kiro**: add Claude Opus 5 models
- **Usage**: Kimi and DeepSeek usage handlers
- **Usage**: SuperGrok weekly pool via gRPC-web

## Fixes
- **Refresh**: rotate `refresh_token` between retry attempts
- **Kiro**: canonicalize tool history and route API keys correctly
- **Kiro**: normalize dashboard thinking intensity models
- **Cursor**: stop leaking agent tool errors as text
- **Gemini**: fill empty tool schemas after `$ref` strip
- **Antigravity**: strip `stream_options` from non-stream requests
- **Jina-reader**: recover after transient errors, use JSON POST API
- **Usage**: record exact embedding tokens
- **Tunnel**: preserve successor cloudflared PID
- **Console-log**: initialize capture at server boot + prevent SSE proxy buffering
- **Dashboard**: count dual-auth, free-tier OAuth and API-key connections correctly
- **Dashboard**: flex quota rows, thin global scrollbars, no hidden-row overflow

## Docs
- **i18n**: expand pt-BR translation to 986 terms
- README: Indonesian translation

# v0.5.40 (2026-07-20)

## Features
- **i18n**: add Khmer (km) translations
- **CLI tools**: configure Grok Build subagent models
- **Kimi**: merge OAuth into dual-auth provider, add K3 / K2.7 models
- **Dashboard**: ProviderTopology flow animation

## Fixes
- **DB**: resolve better-sqlite3 parameter binding crash
- **Translator**: pass `service_tier` through OpenAI → Responses conversion
- **Kiro**: map GPT-5.6 reasoning effort fields
- **Kiro**: validate terminal streams before emitting output
- **Kiro**: map GPT reasoning effort fields
- **Codex**: current `client_version` + refresh-aware model sync
- **Alicode-intl**: split into Coding Plan + Model Studio providers
- **Cursor**: HTTP/2 AgentService support + version bump 3.12.17
- **Dashboard**: cut duplicate API/icon spam, lazy-load provider assets


# v0.5.35 (2026-07-16)

## Features
- **xAI**: Grok Imagine video generation (`/v1/videos`) + CLI
- **CLI tools**: Grok Build setup — choose separate main/general-purpose/explore/plan models and preserve each model's context window
- **GitHub Copilot**: route Claude models through Copilot's native `/v1/messages`
- **Kiro**: add GPT-5.6 model family (#2596)
- **RTK**: `X-9Router-Token-Saver` header to bypass token savers per request
- **Providers**: quota visibility settings
- **Translator**: drop temperature for all Claude models
- **i18n**: Thai (th) + Persian (fa) translations / README

## Fixes
- **Providers**: bulk-add API keys no longer overwrite existing keys (gap-fill `Key N`)
- **Anthropic**: lowercase `anthropic-version` header to prevent duplication on `/v1/messages`
- **Alicode-intl**: use DashScope compatible-mode endpoint so standard keys work
- **Grok CLI**: align Grok Build with current subscription protocol (#2590)
- **Grok CLI**: surface `expiresAt` so proactive token refresh fires (#2546)
- **Kiro**: improve direct session cache reuse
- **Models**: populate capabilities for live-catalog LLM models
- **Models**: list compatible provider models in `/v1/models`
- **Thinking**: send explicit `thinking:{type:adaptive}` alongside `output_config.effort`
- **Translator**: strip `client_metadata` when converting openai-responses → openai

## Improvements
- **Perf**: skip inactive background services on startup

## Docs
- README: Persian YouTube tutorial

# v0.5.30 (2026-07-10)

## Features
- **Perplexity**: add Agent API provider (#2492)
- **Grok CLI**: add Grok CLI / Grok Build provider with OAuth device-code flow (#2502)
- **Featherless**: add OpenAI-compatible provider presets
- **SearXNG**: configure endpoint via SEARXNG_URL env (#2499)
- **Providers**: add max thinking level for gpt-5.6-sol (#2500)
- **Headroom**: add extras detection and install UI (#2403)
- **Headroom**: activate/uninstall extras + fix interpreter detection
- **PXPipe**: PXPIPE token saver — multimodal prompt compression (#2465)
- **Proxy-Pools**: auto-rotate strategy for no-auth providers (#2409)

## Fixes
- **Cloudflare-AI**: support accountId in bulk key import (#2449)
- **DB**: backup on schema change, MCP child cleanup, codex models, usage providers OOM
- **Codex**: avoid bare-email OAuth dedup (#2477)
- **CLI**: allow staged app bundle builds (#2479)
- **Headroom**: compress Kiro conversation state (#2488)
- **Gemini-CLI**: raise output floor for thinking and add validated toolConfig (#2486)
- **GitHub**: label Copilot profiles by account identity (#2498)
- **OpenAI-to-Claude**: unwrap bare {function:{…}} tools without parent type (#2473)
- **Translator**: clamp thinking effort max->xhigh for OpenAI format (#2466)
- **RTK/find**: detect and group Windows backslash-style find output (#2448)
- **Codex**: handle fast tier and capacity SSE (#2452)
- **Volcengine-ark**: clamp Kimi max_tokens to 32768 endpoint cap
- **Antigravity**: align provider fingerprint with IDE Desktop 2.1.1 (#2389)
- **Pricing**: update Claude/Codex model rates and add new models

## Improvements
- **i18n(zh-CN)**: complete Chinese translations for all UI strings (#2436)
- **API**: caching for tunnel and version status endpoints
- **Perf**: faster dev startup and lighter bundle

# v0.5.20 (2026-07-07)

## Features
- **Thinking**: per-model thinking level picker on provider page — appends `(level)` suffix to copied model names for forced reasoning effort across all formats (openai, claude, gemini, deepseek, kimi, qwen, zai, minimax, hunyuan, step)
- **RTK**: add JS-native git-log filter (#2423)
- **Caveman**: add targeted upstream-aligned style rules (#2424)
- **i18n**: add Farsi (fa) language support (#2385)

## Fixes
- **Thinking**: strip `(level)` suffix from upstream `body.model` so providers no longer reject requests
- **Translator**: preserve developer instructions in openai-responses conversion (#2434)
- **count_tokens**: count structured Anthropic blocks (#2419)
- **Volcengine-ark**: clamp GLM-5 max_tokens to model output ceiling (#2428)
- **Kimi**: normalize reasoning_effort to backend enum (#2427)
- **Claude**: reconcile max_tokens vs thinking budget and lift per-model ceiling (#2381)
- **Kiro**: deliver system prompt natively, add Opus 4.5/4.7/4.8, tolerate dash version ids (#2366)
- **Headroom**: proxy dashboard through app (#2372)
- **MITM**: recover from stale lock file on server start

# v0.5.18 (2026-07-03)

## Features
- **Usage**: track cached tokens + correct input/output/cache cost (#2209) — hodtien
- **Codex**: show reset credit expiry details (#2290) — Rafli Ahmad Zulfikar
- **NVIDIA**: add new models and capabilities — decolua
- **ClinePass**: add provider support — sternelee

## Fixes
- **Usage**: dedupe streaming request-details log entries — Qin Li
- **Claude**: drop foreign thinking signatures in passthrough — decolua
- Prevent non-SSE stream pipe crash and cross-IdP account overwrites (#2244) — KunN-21
- **Kiro**: route IdC auth to regional CodeWhisperer surface (#2297) — Volodymyr Saakian
- **Kiro**: add Claude Sonnet 5 model support (#2264) — Edison42
- **Xiaomi-tokenplan**: region selector, key validation, multi-connection (#2251) — MiQieR
- **Translator**: strict Anthropic content block compliance (#2225) — Sahrul Ramadhan Hardiansyah
- **Kimchi**: strip reasoning_content echo to bound multi-turn input tokens — KunN-21
- **Kimchi**: bump User-Agent to kimchi/0.1.40 (#2256) — Ansh7473
- **Codebuddy-cn**: strip empty tool_calls arrays to preserve reasoning — zmf
- **Antigravity**: preserve Claude tool delta index (#2223) — Sutarto Jordan Chrisfivo
- **MITM**: generate root CA on server startup (#2228) — Sutarto Jordan Chrisfivo

# v0.5.15 (2026-06-29)

## Features
- Add Kimchi OAuth provider — Nant361
- Refine Qwen vision/video + thinking model patterns — decolua
- Opt-in Codex auto-ping quota keep-alive — Emirhan

## Fixes
- **Responses**: handle response.done terminal events (#2142) — rifuki
- **Headroom**: skip unsafe responses tool history (#2132) — Sutarto Jordan Chrisfivo
- **Translator**: map mid-conversation system message to user (claude→openai) — decolua
- **Gemini**: normalize contents to prevent 400 invalid_argument (#2192) — warelik
- **Gemini**: backfill thoughtSignature + suppress stream done sentinel — WARELIK
- **Alicode**: preserve cache_control for DashScope providers (#2069) — Rex
- **Antigravity**: strip deprecated/readOnly/writeOnly from tool schemas — iletai, Yudhistira-Official
- **CodeBuddy CN**: show bonus packs as one-time, not monthly-replenishing — whale9820
- **Kiro**: strip leaked <thinking> tags from content stream (#2158) — hamsa0x7
- **Tray**: make Windows context menu DPI-aware — Emirhan
- **Kilocode**: expose full gateway catalog in combo model picker — jellylarper
- **OpenCode**: fix Go GLM — decolua

# v0.5.12 (2026-06-26)

## Features
- Add token-saver dashboard page — decolua
- Add bulk delete for provider connections — teddytkz
- Resolve GitHub Copilot model catalog from upstream — caiqinzhou
- Add Venice AI provider — Brokenc0de
- Add Kiro external_idp import for Microsoft SSO (CLIProxyAPI) — Stevanus Pangau
- Overhaul Blackbox provider catalog + WebUI test support — suryacagur

## Fixes
- Provider thinking compatibility (DeepSeek/Gemini) — Mink Nguyen
- Stop double-counting streaming usage at source — decolua
- Usage logging dedupe to reduce stats churn — Mink Nguyen
- Prevent non-JSON SSE lines / duplicate [DONE] from breaking clients (PR #2046) — qianze
- Resolve Gemini TTS models from catalog — nguyenha935
- Support Kiro IDC (organization) token import — quanturbo
- Preserve forced streaming for JSON clients (#2031) — Joseph Yaksich
- Preserve Responses text format (Codex) — tenglong
- Support Gemini native TTS generateContent endpoint — nguyenha935
- Add missing zh-CN endpoint key label (i18n) — weimaozhen
- CodeBuddy: only send reasoning params when client requests reasoning (#2071) — Rex
- CodeBuddy CN: show one-shot bonus packs as expiring, not monthly-replenishing
- Show custom provider models in combo picker — Sapto
- Docker: add docker-compose.yml with headroom enabled by default — nitsuahlabs
- Clarify token diagnostics vs provider billing (headroom, #1998) — Sutarto Jordan Chrisfivo
- Translate openai-responses input through OpenAI for compression (#1998) — Ankit
- Kiro: report 1M context window for claude-opus-4.8 — EdisonPVE
- Avoid stale redirects after auth changes (#2100) — Emirhan
- Mark Claude Opus 4.7 (dashed id) as 1M context — Brokenc0de
- Preserve reasoning effort through Codex translations — ntdung6868
- Token-saver: full width card layout — decolua
- Antigravity: retry transient upstream failures — Sutarto Jordan Chrisfivo
- Param-support: handle strip rules without match/drop (#1960) — Joseph Yaksich
- Translator: resolve custom provider prefix in debug endpoint (#1083) — hamsa0x7

# v0.5.8 (2026-06-21)

## Features
- **Antigravity**: native image generation support (image models tagged kind:image, hiển thị trong media-providers UI)
- **CodeBuddy CN**: API key auth + credit quota tracker
- **CodeBuddy CN**: short model prefix alias "cbcn"

## Fixes
- **MiniMax-M3**: enable vision capability
- **Headroom**: support Docker sidecar proxy
- **Antigravity**: image executor fixes
- **mimo-free**: Chrome User-Agent rotation to bypass anti-abuse gate
- **cloudflare-ai**: flatten content-part arrays to string to avoid oneOf 400 (#1926)
- **Translator**: normalize tools to Anthropic-native shape for non-Anthropic providers
- **CLI**: handle Next.js 16 nested standalone output path (#1940)
- **Codex**: preserve custom tools during request normalization
- **next.config**: add new route for responses endpoint to API

# v0.5.6 (2026-06-20)

## Features
- **Ponytail**: minimalist code generation feature
- **Headroom**: proxy lifecycle management + dashboard UI (one-click start/stop, install detection, status probing, token saver, claude↔openai shape conversion)
- **CodeBuddy CN**: new OAuth provider (copilot.tencent.com) — 15-model catalog, /v2 inference, forced streaming, OpenAI-style reasoning
- **OpenCode-Go**: align models with official endpoints; route Qwen 3.7 MiniMax via /v1/messages, GLM/Kimi/DeepSeek/MiMo via /chat/completions

## Fixes
- **Anthropic-compatible validation**: use POST /v1/messages (GET /models not spec, false "invalid" for valid keys)
- **CLI tools**: tolerate JSONC configs in all 8 settings routes (opencode, openclaw, kilo, droid, cowork, copilot, claude, cline)
- **Gemini/Antigravity**: preserve 'pattern' in tool schema translation (glob/grep)
- **Combo/Fusion**: flatten Anthropic-style tool messages in panel calls (prevent 503)
- **Models**: store provider custom models by provider scope
- **Perplexity**: use /v1/models endpoint for key validation

# v0.5.4 (2026-06-18)

## Fixes
- **Kiro**: honor thinking effort budgets
- **AG/Kiro/Xiaomi**: provider fixes
- **Combo/Fusion**: flatten tool history in panel calls to prevent 503
- **LLM selector**: show custom vision models in selector and model list
- **Image**: prevent compatible nodes from shadowing provider aliases

# v0.5.2 (2026-06-17)

## Features
- **Combo Fusion strategy** — fans the prompt out to all member models in parallel, then a configurable judge model synthesizes one final answer (quorum-grace, anonymized sources, graceful degradation)
- **Per-combo strategy selector** — pick `fallback` / `round-robin` / `fusion` / `capacity` per combo (replaces the old round-robin toggle), with a judge picker for fusion
- **Capacity auto-switch** — reorders models per request so images/PDFs route to capable models first
- **Kiro headless API-key auth** (`ksk_`) + direct `claude↔kiro` route that avoids the lossy OpenAI two-hop pivot
- **Claude auto-ping** — warms the 5h quota window right after reset so a fresh window starts immediately (per-connection toggle)

## Fixes
- **Claude 429**: stop hammering the OAuth usage endpoint — cache resetAt, throttle quota refresh to 3 min, cool down after a 429 (chat unaffected)
- **Usage logs always empty**: missing `await` on `getAdapter()` in `getRecentLogs` made `/api/usage/logs` & `/api/usage/request-logs` return nothing
- **Executors**: strip params unsupported by the provider/model (drops deprecated `temperature` for claude-opus-4 → Anthropic 400)
- **Translator**: derive deterministic tool_call ids for gemini/antigravity → OpenAI so function call/response pair correctly (fixes tool-pairing 400s)
- **Antigravity**: strip `optional` from tool schemas before sending to Gemini
- **Claude-to-OpenAI**: handle OpenAI-format responses in the non-streaming path (e.g. xiaomi-tokenplan)
- **Usage views**: show edited connection names consistently across Providers & Quota Tracker
- **Security**: hardened reverse-proxy local-access trust
- **Security**: SSRF hardening on web fetch

## Internal
- Large **open-sse / translator refactor** (~40 commits): unified provider/model registry (LiteLLM-style `models[]` + `kind` field, 100 co-located registry files), single-sourced media/OAuth/refresh/token URLs, registry-based dispatch for usage & token-refresh, DRY translator concerns (buildUsage, encodeDataUri, finishReasonMap, chunkBuilder, reasoningDelta…), ESM-safe registry init, large-file splits, dead-code removal, and golden/no-regression test gates

# v0.4.80 (2026-06-13)

## Features
- Vercel AI Gateway: support embeddings, images and credit usage (#1183)
- Add MiMo Free no-auth provider (#1789)
- Vertex: support ADC `authorized_user` credential
- Cowork: re-enable Claude Cowork with preset-only stdio MCP
- Codex: bulk add accounts via JSON (#1719)
- Kiro: enable multi-endpoint failover for GenerateAssistantResponse (#1722)

## Fixes
- Security: re-auth on DB export/import + SSRF guard on web fetch
- Auth: real client IP rate-limiting + remote default-password guard
- Cerebras/Mistral: strip unsupported `client_metadata` from downstream requests (#1742)
- SiliconFlow: update baseUrl `.cn` -> `.com` + curate verified model list (#1760)
- Gemini-to-OpenAI: route unsigned thought parts to `reasoning_content` (#1752)
- Claude-to-OpenAI: strip Anthropic billing header from system prompt (#1765)
- Anthropic-compatible: send Bearer auth for third-party gateways (#1795)
- Usage-stats: avoid partial stats on initial SSE race (#1767)
- Proxy: use `export default` in proxy.js for Next.js 16 middleware detection
- Claude passthrough: add body normalization
- GitHub Copilot: refresh missing/expired token on models discovery (#1727) + add mappable gpt-5-mini/gpt-5.4-nano slots for Copilot MITM (#1653)
- Kiro: auto-resolve profileArn to prevent 403 on IDC login, enhance profile ARN resolution, update endpoint to `runtime.us-east-1.kiro.dev` (#1713)
- Tunnel: detect system-installed Tailscale via dual-socket probe (#1723) + non-blocking probes to prevent UI freeze
- CommandCode: force `stream=true` in transformRequest (#1706)
- Qoder: increase timeouts for reasoning models and improve stream handling
- Dashboard: show provider node name instead of connection name in topology (#1770) + show explicit `kind="llm"` combos on combos page (#1684)

## Docs
- README: add Indonesian 9Router tutorial video (#1709)

# v0.4.71 (2026-06-06)

## Features
- Caveman: add wenyan classical Chinese levels and sync upstream prompts; locale-based visibility on endpoint page
- i18n: endpoint exposure notice across multiple languages + Russian README
- Antigravity: add gemini-3.5-flash-extra-low (Low) model
- xiaomi-tokenplan: add Claude-native MiMo V2.5 Pro alias via dedicated executor
- Qoder: fetch latest model + dashboard import-model button (#1642)
- MiniMax: add MiniMax-M3 + update Quota Tracker coding/CN (#1631)

## Fixes
- Codex: harden streaming timeouts (stall/connect raised to 60s, configurable per-provider), accept `response.done` event, and always emit a terminal `response.failed` + `[DONE]` for Responses passthrough when a stream closes, stalls, or aborts before a terminal event — prevents codex clients from hanging (#1648, #1680, #1688, #1618)
- Codex: durable OAuth refresh lifecycle (#1664)
- Tunnel: skip virtual interfaces to prevent false netchange watchdog
- Claude: fix forced tool_choice 400 on cc/ OAuth route (#1592)
- Proxy: raise Next client body limit to 128MB via `NINEROUTER_PROXY_CLIENT_MAX_BODY_SIZE` (#1529, #1572)
- MiniMax: echo `reasoning_content` on follow-up turns to avoid 400 (#1543)
- Kiro: handle 400 on tool-bearing history without client tools; add mappable "auto" model slot; fix binary EventStream crash + add models & TTS tool filtering
- Antigravity: passthrough tab-autocomplete + mark default agent slot mandatory
- Qoder: allow `qmodel_latest` model key (#1638)
- Providers: restore one-connection guard for compatible/embedding nodes
- Model-test: route image/STT probes to their real endpoints, harden STT ping; add opencode-go + xiaomi-tokenplan to connection test (#1576, #1628)

## Improvements
- Dashboard: reorganize menu actions across sidebar/header/profile

# v0.4.66 (2026-05-29)

## Features
- Add Qoder provider: device-flow OAuth, COSY signing, WAF-bypass body encoding, live model catalog, dashboard quota tracker, 11 models (#1372)
- Add new models: Claude Opus 4.8 (Claude Code), GPT 5.4 Mini (Codex)

## Fixes
- DeepSeek thinking mode: echo `reasoning_content` back on follow-up/tool-call turns so OpenCode-free and custom providers no longer 400 with "reasoning_content must be passed back" (#1543)
- Reasoning injector: match deepseek/kimi model ids case-insensitively (covers custom providers using capitalized model names)
- OpenCode suggested-models: include free models without the `-free` suffix, e.g. `big-pickle` (#1535)

## Improvements
- Codex: trim sunset models, keep gpt-5.5 / gpt-5.4 / gpt-5.3-codex family, add gpt-5.4-mini
- volcengine-ark: refresh model list (add DeepSeek-V4-Flash/Pro, drop EOL entries)
- Lower stream stall timeout 35s → 30s for faster hang detection

# v0.4.63 (2026-05-26)

## Fixes
- GitHub Copilot: never route Gemini/Claude models to the `/responses` endpoint; prevents misleading "does not support Responses API" 400s (#1062)
- proxyFetch: restore missing `Readable` import causing runtime `ReferenceError` in DNS-bypass fetch path

## Improvements
- Lower stream stall timeout from 60s → 35s for faster hang detection

# v0.4.62 (2026-05-26)

## Fixes
- Codex: auto-retry when upstream drops mid-stream (no more hangs)
- Codex: fix random 400/404 errors, tool-calling failures, and unstable prompt cache
- MITM: support Antigravity 2.x 
- Sanitize Read tool args to prevent retry loops from non-Anthropic models (#1144)
- Implement json_schema fallback for OpenAI-compatible providers without native Structured Output (#1343)
- Strip empty Read pages argument in OpenAI-to-Claude translator (#1354)
- Forward Gemini output dimensions for embeddings (#1366)
- Resolve setState-in-effect errors in dashboard components (#1362)
- Gemini CLI: reuse stored OAuth project IDs for quota checks and show clearer setup guidance when the project is missing (#1271, #1428)

## Features
- Add Cloudflare Workers proxy deployer and pool integration (#1360)
- Add Deno Deploy relays support and improved proxy pools dashboard layout (#1437)

## Improvements
- Refactor Tunnel into dedicated Cloudflare and Tailscale manager modules
- Refactor tokenRefresh service with in-flight dedup to prevent refresh_token_reused errors

# v0.4.59 (2026-05-21)

## Fixes
- OAuth: fix login flow on Windows

# v0.4.58 (2026-05-21)

## Features
- xAI Grok provider (OAuth, API key, image)
- Provider limits: paginated accounts with page size controls

## Fixes
- Tailscale: fix connection status on Windows (#1300)
- Tunnel: fix false "checking" when tunnel URL is reachable
- Stream: fix pipe errors on client disconnect/abort

# v0.4.55 (2026-05-18)

## Features
- Xiaomi MiMo Token Plan: region selector (Singapore / China / Europe) — keys are cluster-specific
- Antigravity: risk confirmation dialog before first connection
- Gemini CLI: surface upstream retry delay on 429 errors

## Fixes
- MITM: cannot kill process on macOS under sudo (lsof not found in PATH)
- Stream: false-positive stall timeout on Claude reasoning / Kiro responses
- Tunnel: cannot re-enable after disable (stuck state)
- Tunnel: cloudflared error messages now include log tail for easier debugging
- Language switcher: applies selected locale immediately on close (#1234)
- Antigravity OAuth: metadata now matches the official client

## Improvements
- Gemini CLI: bump engine to 0.34.0
- Re-hide `qwen` (OAuth EOL) and `iflow` (not ready) providers

# v0.4.52 (2026-05-17)

## Features
- Add Vercel AI Gateway provider support (#1183)
- rtk: Kiro format tool result compression — handle conversationState.history & currentMessage, preserve error results, ~13.6% savings (#1194)

## Fixes
- openclaw: normalize agent.model object form `{primary, fallbacks}` before .startsWith → fix TypeError & 'not configured' status (#1216)
- Usage Details pagination: stay inside mobile viewport <640px (#1218)
- Fix test model error
- Fix MIMO provider in Codex
- Disable log file creation when using MITM AG

# v0.4.50 (2026-05-16)

## Fixes
- Fix duplicate tray icon on macOS when hiding to tray
- Fix tray not showing in background mode on macOS
- Fix hide to tray broken on Windows/Linux
- Fix Shutdown button in web UI not working

# v0.4.49 (2026-05-16)

## Features
- Add Kiro provider support: full request/response translation, live model listing, reasoning content support
- Add `buildOutput` RTK filter with autodetect for npm/yarn/cargo build logs
- Add MITM warning notification in tray and dashboard

## Improvements
- Add modalities (input/output) to model configuration for OpenCode
- Fix tray hide-to-tray: keep current process alive instead of spawning detached child (fixes macOS NSStatusItem ghost icon)
- Fix tray kill: graceful shutdown with SIGTERM/SIGKILL escalation
- Fix SIGHUP handling so macOS terminal close doesn't kill tray process
- Hide deprecated providers (qwen, iflow, antigravity)
- Update i18n across 32 languages

## Fixes
- Fix model check (test-models) blocked by dashboardGuard: pass machineId-based CLI token in internal self-calls

# v0.4.46 (2026-05-15)

## Breaking Changes
- Tunnel public URL changed — old tunnel links no longer work, please reconnect to get the new URL
