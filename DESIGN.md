# KRouter9 Design System: Warm Relay v2

Status: Canonical, build-ready design specification. Full rewrite, direction preserved.
Supersedes: The v1 Warm Relay specification (archived at
`.trash/ui-scrape-20261227/DESIGN.md`) and every file archived alongside it under
`.trash/ui-scrape-20261227/` (old shell, old components, old globals.css, old UI tests,
old visual baselines, old QA scripts).
Scope: Every KRouter9 UI surface is rebuilt from scratch against this document: dashboard
shell + all dashboard routes, landing, login, docs, callback, root/not-found/global-error,
and route error boundaries. No API, schema, authentication, provider registry, gateway
engine, or data-contract changes. Route URLs and existing API responses stay intact; the
UI is the only thing being replaced.
Why a rewrite: the owner asked for the UI scraped out and rebuilt with a more detailed,
concrete, build-ready specification — not a redecoration of the old files. This document
is written so an implementer never has to guess a pixel value, a state, or a flow.

---

## 1. Design Read

Reading this as: a self-hosted AI gateway control room, used daily by one technical
operator and occasionally by a new self-hoster setting it up for the first time. Warm
editorial operator language: calm paper/charcoal surfaces, one deliberate ember accent,
dense truthful data, no decoration for its own sake.

Dials (1-10 scale): **ENERGY 2/10 · RHYTHM 2/10 · MOTION 2/10**.

- Dashboard density: 7/10 — fast scanning, aligned numbers, compact rows, calm surfaces.
- Landing density: 4/10 — one focused story, generous rhythm, real product evidence.
- Variance: modest. The shell is predictable; pages vary only by content need.
- Motion: state transitions and functional feedback only, never decorative loops.

## 2. Product Context and Users

- **Operator (primary):** runs KRouter9 on a self-hosted host, often behind Cloudflare,
  with many provider connections and live coding-agent traffic. Works in dark mode at a
  desk; needs fast answers, dense aligned data, and states that match reality exactly.
- **New self-hoster (secondary):** just started the gateway, wants to connect Claude Code,
  Codex CLI, Cursor, Cline, or OpenCode to one `/v1` endpoint quickly, from a laptop or a
  phone while standing at a rack.
- Product truth: KRouter9 routes coding-agent and general AI traffic through one
  OpenAI/Anthropic-compatible endpoint, with provider connections, combos (routing rules),
  endpoint keys, usage analytics, quota tracking, media providers, CLI client setup, a
  chat playground, and supporting system tools (MITM proxy, token saver, translator,
  pxpipe, skills, pricing).

## 3. Reference Synthesis (unchanged direction)

| Reference | What Warm Relay takes | What it rejects |
|---|---|---|
| 9router | Warm surfaces, ember/coral energy, approachable rounded cards, human dark mode. | Traffic-light chrome, blurred sidebar, duplicated heading hierarchy. |
| 9router-v3 | Consistent warm dual theme, lean single-service dashboard shell. | Legacy styling carried from upstream, duplicated page-context chrome. |
| SRouter | Collapsible rail, strict token hierarchy, uniform operator grid, calm motion. | Pure monochrome neutrality, generic Inter styling. |
| OmniRoute | Polished metric composition, clear surface hierarchy, soft elevation. | Graph-paper wallpaper, dual-accent system, dense box-in-box nesting. |

## 4. Principles

1. **Truth over polish.** Every number, badge, and state comes from real data. Failed
   reads never look empty; failed saves never look saved; nothing is fabricated.
2. **Warm, not cute.** Warmth comes from paper/charcoal surfaces, soft rounding, ember
   emphasis. No mascots, no playful emoji, no decorative gradients in the shell.
3. **Operator speed first.** Common routes are one click away. Tables scan cleanly.
   Actions sit next to the data they affect.
4. **One accent, deliberate use.** Ember marks primary actions, active navigation, focus,
   and chart series one. Status colors always carry a text label, never color alone.
5. **Quiet chrome.** Navigation and page context stay subordinate to the work surface.
6. **No fake screens.** Any product visual on a public page is a real capture of the
   built UI, or a real live component. AI-generated imagery may only supply non-UI
   texture/backplate art — never a fake dashboard.
7. **Every pixel in this document is load-bearing.** A value written here (236px, 44px,
   120ms, `#A23C20`) is the value the implementation ships. If an implementer must change
   one, that change is logged in the Section 14 deviation log with a reason — it is never
   silently substituted.

---

## 5. Design Tokens

All tokens live in `src/app/globals.css` as CSS custom properties on `:root` (light) and
`html.dark` (dark). Both themes are first-class; neither is a filter applied to the other.

### 5.1 Color Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F7F3EC` | `#141110` | Page canvas |
| `--surface` | `#FFFCF7` | `#1D1815` | Panels, cards, fields |
| `--surface-raised` | `#FFFFFF` | `#27211D` | Menus, modals, elevated rows |
| `--surface-muted` | `#EFE8DD` | `#302923` | Section wells, table headers |
| `--surface-hover` | `#F2ECE2` | `#332C26` | Row/control hover |
| `--border-subtle` | `#EDE5DA` | `#2B2520` | Hairlines inside panels |
| `--border` | `#E2D7C7` | `#3B312A` | Standard dividers (never button/input boundaries) |
| `--border-strong` | `#8C7D6C` | `#8A7968` | Control boundaries; 3:1 on all five surfaces |
| `--text` | `#1E1814` | `#F7EFE5` | Primary text |
| `--text-muted` | `#5F544B` | `#C8B8A8` | Secondary text |
| `--text-subtle` | `#73665B` | `#A99A8B` | Metadata, captions (never inside a wash) |
| `--input-placeholder` | `#73665B` | `#A99A8B` | Placeholder text only |
| `--accent` | `#A23C20` | `#F78A68` | Primary action, links, active text, focus ring |
| `--accent-hover` | `#8B3219` | `#FFA183` | Accent hover, hovered links |
| `--accent-active` | `#752910` | `#E06746` | Filled accent backgrounds only; never text on dark |
| `--on-accent` | `#FFF9F3` | `#1B110D` | Text/icon on accent fills |
| `--accent-wash` | `color-mix(in srgb, var(--accent) 10%, transparent)` | `color-mix(in srgb, var(--accent) 12%, transparent)` | Non-stacked active-nav / selected-row background |
| `--accent-pill-bg` | `color-mix(in srgb, var(--accent) 10%, var(--surface))` | `color-mix(in srgb, var(--accent) 12%, var(--surface))` | Opaque selected chip/active badge background |
| `--success` | `#236B4E` | `#62D3A7` | Healthy, connected, saved |
| `--warning` | `#7A4B0A` | `#F2B65C` | Degraded, pending, near limit |
| `--danger` | `#9F2F2B` | `#F58F8A` | Error text, offline, destructive label |
| `--info` | `#2F5C78` | `#84BADB` | Informational status |
| `--success-wash` | `color-mix(in srgb, var(--success) 10%, transparent)` | `color-mix(in srgb, var(--success) 12%, transparent)` | Non-stacked success callout |
| `--warning-wash` | `color-mix(in srgb, var(--warning) 10%, transparent)` | `color-mix(in srgb, var(--warning) 12%, transparent)` | Non-stacked warning callout |
| `--danger-wash` | `color-mix(in srgb, var(--danger) 10%, transparent)` | `color-mix(in srgb, var(--danger) 12%, transparent)` | Non-stacked danger callout |
| `--info-wash` | `color-mix(in srgb, var(--info) 10%, transparent)` | `color-mix(in srgb, var(--info) 12%, transparent)` | Non-stacked info callout |
| `--success-pill-bg` | `color-mix(in srgb, var(--success) 10%, var(--surface))` | `color-mix(in srgb, var(--success) 12%, var(--surface))` | Opaque success pill |
| `--warning-pill-bg` | `color-mix(in srgb, var(--warning) 10%, var(--surface))` | `color-mix(in srgb, var(--warning) 12%, var(--surface))` | Opaque warning pill |
| `--danger-pill-bg` | `color-mix(in srgb, var(--danger) 10%, var(--surface))` | `color-mix(in srgb, var(--danger) 12%, var(--surface))` | Opaque danger pill |
| `--info-pill-bg` | `color-mix(in srgb, var(--info) 10%, var(--surface))` | `color-mix(in srgb, var(--info) 12%, var(--surface))` | Opaque info pill |
| `--danger-fill` | `#9F2F2B` | `#F58F8A` | Filled destructive button background |
| `--danger-fill-hover` | `#8A2724` | `#FFA6A2` | Filled destructive hover |
| `--danger-fill-active` | `#751F1D` | `#E67A76` | Filled destructive active |
| `--on-danger` | `#FFF9F3` | `#2A1210` | Text/icon on danger fills |
| `--code-bg` | `#1B1613` | `#0F0C0B` | Code/log surfaces, both themes |
| `--code-fg` | `#F7EFE5` | `#F7EFE5` | Code/log text |
| `--code-muted` | `#C8B8A8` | `#C8B8A8` | Code labels/prompts |
| `--tooltip-bg` | `#1E1814` | `#F7EFE5` | Tooltip background |
| `--tooltip-fg` | `#FFF9F3` | `#1E1814` | Tooltip text |
| `--tooltip-border` | `#3B312A` | `#C8B8A8` | Tooltip border |
| `--overlay` | `rgba(36,25,18,.45)` | `rgba(8,6,5,.68)` | Modal/sheet scrim |
| `--focus-ring-color` | `#A23C20` | `#F78A68` | Solid 2px focus outline, never a halo |
| `--focus-ring-width` | `2px` | `2px` | |
| `--focus-ring-offset` | `2px` | `2px` | |
| `--chart-1` | `#A23C20` | `#F78A68` | Series 1 (accent) |
| `--chart-2` | `#3F7A72` | `#6FC4B8` | Series 2 |
| `--chart-3` | `#8F5B0F` | `#E3B35C` | Series 3 |
| `--chart-4` | `#4C6F9A` | `#8EB7E8` | Series 4 |

Rules:

- `.code-surface` and `.log-surface` (code blocks, Console Log, payload viewers) reuse
  the **entire dark `html.dark` token block** in both themes, via a shared scope class
  (for example `.dark-scope`), plus `color-scheme: dark`. Every control inside them (Copy,
  Load older, filter chips, follow toggle) uses dark-scope tokens including the dark
  focus ring `#F78A68`.
- Charts never rely on hue alone: each series has a distinct marker shape (circle,
  square, triangle, diamond) and line style (solid, dashed, dotted, long-dash), plus
  direct labels or a legend.
- Never use pure `#000000` or `#FFFFFF` as a page background.
- `--text-subtle` is never placed on an accent/status wash or inside a hovered/selected
  row — use `--text-muted` or `--text` there instead.
- `--border-strong` is the only boundary color for interactive controls on plain
  surfaces. Inside a wash/hover/selected row, controls (secondary buttons, checkboxes,
  switches, inputs) switch their boundary to `--text-muted`.
- Contrast requirement: every pair in this table meets WCAG AA — 4.5:1 for normal text,
  3:1 for large text and non-text UI boundaries — on every surface it is used against.
  `node scripts/verify-design-tokens.mjs` is the automated gate (Section 13); it must
  assert every declared pair, not a sample.

### 5.2 Typography

- **UI and headings:** Geist Variable, self-hosted via `@fontsource-variable/geist@5.3.1`
  (already an installed dependency — no new install needed). Fallback: Geist, ui-sans-serif,
  system-ui.
- **Data, code, keys, URLs, logs, metrics:** Commit Mono via `@fontsource/commit-mono@5.3.0`
  (already installed). Always `font-variant-numeric: tabular-nums slashed-zero`.
- **Icons:** Material Symbols Outlined via the `material-symbols` package (already
  installed). Wrap in an `Icon` component; 18px inline, 20px navigation; filled variant
  only for the active rail/dock item.

| Token | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| `micro` | 11px / 16px | 500 | `0.04em` | Metadata, chart labels, tiny status |
| `xs` | 12px / 16px | 500 | `0.01em` | Compact labels, helper text, captions |
| `data` | 13px / 18px | 400 | `0` | Dense table cells, numeric columns, code, breadcrumb |
| `sm` | 14px / 20px | 400 | `0` | Default UI body, form controls |
| `md` | 16px / 24px | 400 | `-0.01em` | Reading text, public body |
| `lg` | 18px / 26px | 600 | `-0.01em` | Section headings, card titles |
| `xl` | 22px / 28px | 600 | `-0.02em` | Panel display values, compact headings |
| `2xl` | 28px / 34px | 600 | `-0.02em` | Major section heading |
| `3xl` | 36px / 42px | 650 | `-0.02em` | Public section display |
| `title` | `clamp(1.5rem, 1.2rem + 0.8vw, 1.875rem)` / 1.2 | 600 | `-0.02em` | One page h1 per route |
| `display` | `clamp(2.5rem, 1.8rem + 2.8vw, 4rem)` / 1.1 | 650 | `-0.03em` | Landing hero only |

Rules:

- Exactly one visible h1 per route, using `.page-title` (the `title` token), owned inside
  the content surface — never in the shell top bar or rail.
- Top-bar context text is `data` 13px muted, never a second page title.
- All dense table headers/cells use `data` 13px Geist; numeric columns use Commit Mono
  `data` 13px. Body copy and form controls use `sm` 14px. No other table font size exists.
- Body copy is sentence case. Uppercase is reserved for `micro` metadata/status labels at
  `0.04em` tracking — never an uppercase section heading.
- Action labels use Geist, never monospace. Code, keys, URLs, metric values use Commit
  Mono; a Copy button inside a code panel still uses a Geist label.
- Text-bearing containers use `min-height`, never fixed `height`, so translated text
  (up to 40% longer) wraps instead of clipping.

### 5.3 Shape, Borders, Elevation

- Radius tokens: `--radius-surface: 16px` (panels, cards, modals, code blocks),
  `--radius-control: 10px` (inputs, buttons, selects, menus), `--radius-compact: 8px`
  (chips, count badges, inline `<code>`), `--radius-pill: 999px` (status pills).
- One border style everywhere: 1px solid token border.
- Shadows (per theme):

| Token | Light | Dark |
|---|---|---|
| `--shadow-panel` | `0 1px 2px rgba(46,31,20,.05)` | `0 1px 2px rgba(18,10,6,.28)` |
| `--shadow-menu` | `0 12px 32px -12px rgba(46,31,20,.24), 0 2px 6px rgba(46,31,20,.08)` | `0 14px 36px -12px rgba(18,10,6,.55), 0 2px 8px rgba(18,10,6,.32)` |
| `--shadow-modal` | `0 24px 64px -20px rgba(46,31,20,.32)` | `0 28px 72px -18px rgba(18,10,6,.68)` |

- Panels use `--shadow-panel`, menus `--shadow-menu`, modals/drawers `--shadow-modal`.
  No shadow on flat table rows or inline controls.
- Shell surfaces are opaque. No backdrop blur anywhere (rail, top bar, cards, modals,
  menus).
- No nested cards. Dense tables/lists use panels with dividers, not repeated boxes.
- No inline-start colored stripe decoration on selected rows; use ember wash, accent
  text, and a small indicator dot or underline instead.

### 5.4 Space, Layout, Motion, Z-Index

- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px.
- Page padding: `clamp(1rem, 0.55rem + 1.8vw, 2.5rem)`.
- Dashboard content max-width: **1400px**, centered. Public content max-width: **1240px**.
  Reading max-width: **46rem**.
- Shell dimensions (exact, load-bearing):
  - Rail expanded: **236px**. Rail collapsed: **72px**.
  - Desktop top bar: **64px**. Mobile top bar: **56px**. Mobile bottom dock: **56px**.
  - Short-landscape mobile top bar: **48px**; bottom dock hidden in that mode.
- Breakpoints: **640, 768, 1024, 1280, 1536**. Rail is the desktop shell at 1024px+; it
  defaults expanded at 1280px+ and collapsed at 1024-1279px. Mobile shell (top bar + dock)
  below 1024px.
- Touch targets: `@media (pointer: coarse), (any-pointer: coarse)` decides target size —
  never viewport width alone. Visual control height may be 40px on fine pointers, but
  every interactive control exposes a **44x44px effective hit area** on coarse pointers
  and on every touch-capable device (a `.hit-target` pseudo-element pattern is allowed to
  extend the hit area beyond the visual box).
- Fluid sizing uses bounded `clamp()`; no runtime JS resize logic for visual layout. A
  `ResizeObserver` may publish measured shell chrome height as CSS variables
  (`--shell-top-offset`, `--dock-offset`) for scroll padding.
- Motion tokens: `--duration-instant: 120ms`, `--duration-fast: 180ms`,
  `--duration-standard: 240ms`, `--duration-considered: 320ms`. Easing:
  `--ease-enter: cubic-bezier(.16,1,.3,1)`, `--ease-standard: cubic-bezier(.22,1,.36,1)`.
- Motion rule: animate only `color`, `background-color`, `border-color`, `opacity`,
  `transform`. No decorative looping/pulsing/floating/scroll-hijack. A functional
  progress indicator (saving spinner, gateway check) is allowed while a request is
  active, and becomes a static text/state indicator under
  `prefers-reduced-motion: reduce`. Loading skeletons are static blocks, never pulsing.
- Z-index scale: `--z-base: 0`, `--z-sticky: 20`, `--z-drawer: 60`, `--z-modal: 70`,
  `--z-popover: 80`, `--z-toast: 100`, `--z-tooltip: 120`.
  - All dropdowns/menus/popovers/tooltips portal to `document.body`, outside any
    modal/drawer DOM, at `--z-popover` — even when invoked from inside a modal or drawer,
    so they render above their owner and never clip.
  - Only one owning overlay root (a modal or a drawer) is open at a time; any number of
    popovers register as children of it for focus-trap purposes.
  - `Escape` closes only the topmost layer (popover first, then its owning modal/drawer)
    and restores focus to the trigger. Body scroll lock remains until the last layer
    closes.
  - Toasts live outside the focus trap: the toast-stack container is
    `pointer-events: none`, each toast is `pointer-events: auto`. Error toasts stay
    clickable/dismissible above a modal scrim; an error that originates *inside* a modal
    renders inline in that modal instead of as a toast.

### 5.5 Theme and Native Chrome

- Light and dark are both designed, not inverted. Default is system preference,
  persisted via the existing `themeStore` (`localStorage['theme']`); `html.dark` drives
  tokens.
- `viewport.themeColor` provides both modes:
  `[{ media: "(prefers-color-scheme: light)", color: "#F7F3EC" }, { media: "(prefers-color-scheme: dark)", color: "#141110" }]`.
  Keep the no-flash persisted-theme boot script in `src/app/layout.js` (`<head>` inline
  script reading `localStorage['theme']` and applying `.dark` before first paint).
- Native chrome follows `color-scheme: light` / `html.dark { color-scheme: dark }`:
  select options, date pickers, scrollbars, form controls use themed surfaces. Scrollbar
  thumb `--border-strong` on transparent track (WebKit `::-webkit-scrollbar-thumb`,
  Firefox `scrollbar-color: var(--border-strong) transparent`).
- Autofill fields: `-webkit-text-fill-color: var(--text)`,
  `box-shadow: inset 0 0 0 1000px var(--surface-muted)`, `caret-color: var(--accent)`.

### 5.6 Forced Colors / High Contrast

`@media (forced-colors: active)` block, `forced-color-adjust` auto for text/icons, with
explicit fallbacks:

- Active nav, tabs, selected rows: `background-color: Highlight; color: HighlightText`
  plus a 1px `Highlight` border/outline (color-mix washes disappear in this mode). Never
  set `HighlightText` without a `Highlight` background.
- Focus visible on `Canvas` surfaces: `outline: 2px solid Highlight; outline-offset: 2px`.
  On elements whose background is already `Highlight` (active nav/tabs/selected rows),
  use `outline: 2px solid HighlightText; outline-offset: -2px` so focus stays visible.
- Cards, panels, inputs, toasts, tooltips: `border: 1px solid CanvasText`, surfaces
  `Canvas`/`CanvasText`; buttons `ButtonFace`/`ButtonText` with `ButtonText` border.
- Status dots and chart series: border/pattern/shape plus system colors — never hue alone.
- Links use `LinkText`; visited links keep underline. No information is lost in this mode.

---

## 6. Shell and Navigation

### 6.1 Desktop Shell (≥1024px)

- **Rail:** 236px expanded / 72px collapsed. Collapse state persists in
  `localStorage['krouter9.railCollapsed']`. Toggle sits in the rail footer with a 44px
  hit area. No global single-character keyboard shortcut (WCAG 2.1.4); any future
  shortcut must be modifier-based and opt-in in Settings.
- **Rail layout (top to bottom):** sticky brand header → independently scrolling nav
  middle (`min-height: 0; overflow-y: auto`) → sticky footer (version/update, collapse
  toggle, Shutdown). At 1280x800 and shorter heights the nav scrolls internally while
  brand and footer stay pinned; the rail itself never overflows the viewport.
- **Rail brand:** logo mark (32x32, `/krouter9.png`) + "KRouter9" + "Gateway" subtitle
  when expanded; icon only when collapsed. Links to `/dashboard`.
- **Rail groups (exact labels, order, routes):**

  | Group | Item | Route | Icon |
  |---|---|---|---|
  | Operate | Endpoint & keys | `/dashboard` (alias `/dashboard/endpoint`) | `api` |
  | Operate | Providers | `/dashboard/providers` | `dns` |
  | Operate | Combos | `/dashboard/combos` | `account_tree` |
  | Operate | Media | `/dashboard/media-providers/web` | `perm_media` |
  | Operate | Playground | `/dashboard/basic-chat` | `chat` |
  | Operate | CLI Tools | `/dashboard/cli-tools` | `terminal` |
  | Operate | Proxy Pools | `/dashboard/proxy-pools` | `lan` |
  | Observe | Usage | `/dashboard/usage` | `query_stats` |
  | Observe | Quota | `/dashboard/quota` | `data_usage` |
  | Observe | Console Log | `/dashboard/console-log` | `monitor` |
  | Observe | Translator (gated) | `/dashboard/translator` | `translate` |
  | Observe | Token Saver | `/dashboard/token-saver` | `bolt` |
  | Observe | PXPIPE | `/dashboard/pxpipe` | `image_search` |
  | System | Settings | `/dashboard/profile` | `settings` |
  | System | Pricing | `/dashboard/settings/pricing` | `savings` |
  | System | Skills | `/dashboard/skills` | `extension` |
  | System | MITM | `/dashboard/mitm` | `security` |

  Translator is hidden unless `GET /api/settings` returns `enableTranslator === true`.
  Docs is never in the rail; it lives once in the top bar.
- **Active state:** ember wash background, accent text, weight 600, filled icon,
  `aria-current="page"`. `/dashboard` and `/dashboard/endpoint` both mark Endpoint & keys
  active (no redirect added — both paths render the same page).
- **Collapsed rail (72px):** labels become hover/focus tooltips; every label still has a
  `title` + accessible name for translation overflow.
- **Rail footer:** version/update status, collapse toggle, Shutdown (reuses the existing
  confirm-modal contract — type-to-confirm if that contract already requires it).
  - Expanded: version text + update dot, collapse icon button, Shutdown icon button.
  - Collapsed: version text replaced by a 44px target with a package icon and a tiny
    status dot (accent = update available, muted = current); tooltip reads "Version
    vX.Y.Z" or "Version vX.Y.Z, update available".
- **Top bar (64px), 3 grid zones `minmax(0,1fr) auto minmax(0,1fr)`, 8px column gap,**
  inline padding = the fluid page-padding token (≈27px at 1024px):
  - **Start zone:** truncated breadcrumb/page context, `data` 13px muted.
  - **Center zone:** the gateway health pill (see contract below) — non-interactive,
    truly centered, `role="status" aria-live="polite"`. Capped `max-width: 220px` at
    1024-1279px, `240px` at 1280px+; label truncates with ellipsis, dot + version stay.
  - **End zone:** Docs, Change Log, Theme toggle, Language menu, Account menu. Docs/Change
    Log show icon+label at 1440px+, icon-only with `aria-label`+tooltip at 1024-1439px.
    All five controls are 40px visual / 44px effective hit area, each separated by at
    least 8px so hit areas never touch.
  - Top bar is opaque, no blur.

- **Gateway health pill — state machine (exact contract):**
  - Poll `GET /api/health` every 15s while the tab is visible; guard stale responses by
    request sequence number (ignore an older response that resolves after a newer one).
  - `checking` — initial check in flight. Spinner dot, label "Checking gateway", version
    shown.
  - `healthy` — last successful response within the last 30s. Success dot, "Gateway
    healthy", version shown. Never shows a "last checked" timestamp.
  - `stale` — the last success is older than 30s, or the tab resumed after missed polls.
    Warning dot, "Gateway status stale". A previously healthy state is never displayed as
    current once it goes stale.
  - `degraded` — health endpoint responded non-OK. Warning dot, "Gateway degraded".
  - `unreachable` — fetch error or timeout. Danger dot, "Gateway unreachable".
  - `stale` / `degraded` / `unreachable` each trigger the service banner (Section 6.3)
    with a Retry action. The pill itself never contains an interactive child.

### 6.2 Mobile Shell (<1024px)

- **Top bar (56px):** explicit 12px inline padding (not the fluid token). 44px menu
  button at inline-start, centered gateway pill, balanced 44px spacer at inline-end so
  the pill stays visually centered.
  - 320-420px width: pill shows dot + short label only ("Checking"/"Healthy"/"Stale"/
    "Degraded"/"Unreachable"); version hidden. Capped `max-width: calc(100vw - 120px)`.
  - 421-1023px: pill shows dot + state + version, truncated with ellipsis if needed.
  - Full state + version always present in the pill's accessible name/`title`.
- **Bottom dock (56px, safe-area aware):** Endpoint, Providers, Combos, Usage, More.
  Each item: 44px minimum target, `aria-current` on the active route, truncated label
  with full accessible name. More opens the navigation sheet.
- **More sheet:** full grouped nav (Operate / Observe / System) + a utility section
  (Docs, Change Log, Theme toggle, Language menu, Account menu, version/update status,
  Shutdown). Escape and backdrop dismiss; focus returns to the trigger.
- **Short landscape** (`orientation: landscape` and `max-height: 500px`): hide the bottom
  dock, compress the top bar to 48px, keep the menu button/sheet reachable, reduce page
  padding. Shell loses at most 48px of vertical space total.
- All touch targets 44x44px under `pointer: coarse` / `any-pointer: coarse`.

### 6.3 Page Header, Content, Service Banner

- Every route renders its own page header inside the content surface: h1 (`.page-title`),
  optional one-line description, primary/secondary actions. Any page-level search field
  (e.g. Providers search) lives in this header/action band, never in the shell top bar.
- No duplicate title in top bar or rail.
- `#dashboard-main` is the single main landmark and skip-link target on every dashboard
  route.
- **Service/offline banner:** shown directly below the top bar whenever
  `navigator.onLine === false`, or the gateway pill state is `stale`/`degraded`/
  `unreachable` (never during `checking`/`healthy`). Sticky with the top bar (top bar +
  banner form one sticky stack at block-start). `min-height: 40px` desktop, `48px`
  mobile, wrapping allowed. Plain non-modal flex container; only the message text node
  carries `role="status" aria-live="polite"` — Retry is a sibling button outside that
  live region.
  - Browser offline: *"No internet connection. Data may be stale."* + Retry.
  - Gateway unreachable (browser online): *"Gateway unreachable. Check the local server,
    then retry."* + Retry.
  - Gateway degraded: *"Gateway is running with errors. Some requests may fail."* + Retry.
  - Gateway stale: *"Gateway status is stale. The last check did not finish."* + Retry.
  - Retry (44px) triggers an immediate health check, updates both the banner and the
    pill, and the banner disappears automatically once the condition clears.
- **Focus not obscured (WCAG 2.4.11):** main scroll container sets
  `scroll-padding-top: calc(var(--shell-top-offset) + 12px)` and
  `scroll-padding-bottom: calc(var(--dock-offset) + 12px)`. CSS fallback defaults before
  JS runs: `--shell-top-offset: 64px` desktop, `56px` below 1024px, `48px` short
  landscape; `--dock-offset: 0px` desktop/short-landscape, `56px` mobile (plus
  `env(safe-area-inset-bottom)`).
- Page header spacing: 24px below the sticky top stack, 20px to content below the header.

---

## 7. Component Library

### 7.1 Buttons and Links

- **Primary:** accent background, `--on-accent` text, 10px radius, 40px visual
  min-height / 44px effective hit area; hover `--accent-hover`; active `translateY(1px)`
  with `--accent-active` background.
- **Secondary:** surface background, 1px `--border-strong`, `--text`; hover
  `--surface-hover`; active `--surface-muted`.
- **Ghost:** transparent, muted text; hover `--surface-muted` + text color.
- **Danger filled:** `--danger-fill` background, `--on-danger` text/icon; hover
  `--danger-fill-hover`; active `--danger-fill-active`. Danger text/label buttons use
  `--danger` on normal surfaces.
- **Icon buttons:** 40px visual, 44px effective hit target, tooltip + `aria-label`
  required.
- Adjacent controls keep ≥8px gap so 44px hit areas never touch edge-to-edge.
- Focus visible: `outline: 2px solid var(--focus-ring-color); outline-offset: 2px`.
  Inside clipped scroll containers (rail labels, table cells, code/log panels, chips),
  prefer 4px container clearance so the normal ring isn't clipped; filled accent/danger
  buttons without that clearance use a 2px inset outline in `--on-accent`/`--on-danger`.
- Disabled: muted text, 0.5 opacity, `cursor: not-allowed`, no hover movement.

### 7.2 Fields and Selection

- Input/Select/Textarea: label above, helper below, error below in `--danger`; 40px
  visual height / 44px effective touch target; 10px radius; `--border-strong`; focus =
  accent border + solid focus outline. Placeholder uses `--input-placeholder`.
- Checkbox/radio/switch: ember accent, 44px hit area, visible label.
- Segmented controls: 10px radius inside `--surface-muted` track; active = raised
  surface + accent text + subtle shadow; 44px minimum hit area on coarse pointers.
- Date fields: native `date`/`datetime-local`, styled with Warm Relay field tokens,
  explicit `color-scheme`; 44px minimum height on mobile, fluid full width.

### 7.3 Panels, Badges, Data Display

- Panel: `--surface`, 1px `--border`, 16px radius, `--shadow-panel`; header
  `min-height: 56px` with title/count/actions; body padding 16-20px.
- Metric strip: flat cells separated by `--border-subtle`, no individual cards; values
  in Commit Mono or Geist display 22-28px, labels muted.
- Definition/key-value rows: label `xs` muted, value `sm` or Commit Mono `data`; no
  nested boxes.
- Data table: sticky header (`--surface-muted`), `data` 13px cells, rows
  `min-height: 40-48px`, hairline dividers, ember wash for hover/selected; sticky first
  logical column (`inset-inline-start: 0`, `max-width: min(14rem, 36vw)`, truncation),
  disabled below 480px.
- Status pills/count badges: dot or icon + sentence-case label, `--radius-pill`, opaque
  `*-pill-bg`. Never color-only.
- Filter chips: default surface/muted; hover surface-hover; selected = opaque
  `--accent-pill-bg`; disabled muted; count badge 8px radius mono.
- Progress bars: 6-8px track `--surface-muted`, semantic/accent fill, value text
  alongside.
- Tooltips: `--tooltip-bg`/`--tooltip-fg`, 1px `--tooltip-border`, `micro`/`xs` text, 8px
  radius, 240ms fade, portaled, hover+focus triggered, never the only source of
  essential information.

### 7.4 Overlays, Menus, Feedback

- Side sheet/drawer (desktop): anchored inline-end, width `clamp(360px, 32vw, 480px)`,
  height `100dvh`, `--surface-raised`, inline-start border, `--shadow-modal`, `--overlay`
  scrim, 240ms slide. Focus trap, Escape closes, focus restores.
- Mobile dialogs/menus become bottom sheets: full width, `max-height: 92dvh`, 16px top
  radius, `inset-inline: 0`, safe-area padding.
- Centered modal: max width 480/640/800px, 16px radius, `--surface-raised`,
  `--shadow-modal`, scrim, header `min-height: 60px`, scrollable body, footer aligned
  inline-end.
- Dropdown menus: 10px radius, raised surface, `--shadow-menu`, 40px items (44px touch),
  hover `--surface-hover`, accent checkmarks, portaled at `--z-popover`.
- Toasts: desktop block-start/inline-end below the top bar; mobile bottom-center above
  the dock; stack max 3; success/info auto-dismiss 4s, warning 8s, errors persist until
  dismissed; 44px dismiss button; raised surface + status icon + title/message + shadow.
- Destructive confirm dialog: centered modal max 480px, danger icon, explicit
  consequence copy, Cancel is default focus/safe action, destructive confirm uses
  `--danger-fill`/`--on-danger`; Escape cancels.
- Copy button: 44px hit target, Geist `sm` medium label, `aria-label` names what is
  copied, code/value content in Commit Mono. On success: label → "Copied" for 1600ms,
  `aria-live="polite"` announces "Copied to clipboard", no layout shift.

### 7.5 Disclosure, Reordering, Pagination, Long Lists

- Disclosure/accordion: native `<details>` or button + `aria-expanded`/`aria-controls`;
  44px summary target; chevron rotates 180deg.
- Reorderable lists (Combo members): drag handle + always-visible Move up/Move down
  buttons (44px) + keyboard support (Space/Enter pick up/drop, Arrow keys move, Escape
  cancels); live region announces new position. Drag is an enhancement, never the sole
  method (WCAG 2.5.7).
- Pagination: 44px controls, current page/total, disabled boundaries. Long live streams
  (Console Log) use windowed rendering with a bounded visible tail (max 500 rows in DOM)
  and a "Load older" control.

### 7.6 States, Skeletons, Offline

- Loading skeletons: static low-contrast blocks matching final layout shape, no pulsing
  loop, optional single 180ms fade-in. Wrapper `role="status" aria-busy="true"` with
  visually hidden loading text. No animation at all under reduced motion.
- Saving states: disable the mutated action, inline "Saving..." text + optional spinner
  (only with no reduced-motion preference); prior value stays visible until success;
  failed save shows inline error and preserves input.
- Empty states: one icon, one sentence explaining why it's empty, one real action.
- Load-failed states: explicit failure title/message + Retry button; never render
  zero-value data after a failed read.
- Partial states: label which scope loaded; never mislabel a partial count as a total.
- Null table cells: plain text `N/A` (monospace muted for numeric columns); missing
  timestamps: `Not recorded`. No em dash / en dash in UI copy; hyphen reserved for CLI
  flags, negative numbers, code syntax.

### 7.7 Charts and Code

- Charts: `--chart-1..4` with distinct marker/line style per series, `--border-subtle`
  gridlines, muted axis labels, no gradient fills, no decorative shadow. Tooltip values
  in Commit Mono.
- Code/log surfaces: `.code-surface`/`.log-surface`, full dark-scope tokens in both
  themes, `--code-bg`/`--code-fg`, 10px radius, 13px Commit Mono. Inline `<code>` spans
  8px radius. Copy button label stays Geist.

---

## 8. Component Anatomy Reference (new in v2)

This section gives exact structure for the components an implementer will build most
often, so no anatomy decision is left to guesswork.

**PageHeader** — `<header>` inside the content surface, not the shell:
`eyebrow (micro, accent, uppercase, optional) → h1 (.page-title) → description (sm,
muted, max 1 line, optional) → action row (primary button right-aligned on desktop,
full width stacked below description on <640px)`.

**Panel** — `<section className="panel">`: header row
(`title (lg) + count badge (optional) + actions (right-aligned)`, `min-height: 56px`) →
`<div className="panel-body">` (16-20px padding) → optional footer row with a divider
above it.

**DataTable** — `<table>` wrapped in a horizontally-scrollable container:
sticky `<thead>` row (`--surface-muted`, `data` 13px, column sort affordance where
sortable) → `<tbody>` rows (`min-height: 44px`, hover wash, `aria-selected` when
selectable) → first logical column sticky (desktop only) → footer row with Pagination
when the data is server-paginated.

**StatusPill** — `<span role="img"-free, plain span>`: dot (8px, semantic color) or icon
(16px) + sentence-case label text, `--radius-pill`, opaque pill background matching the
semantic color, `aria-label` repeats the full meaning if the dot alone would be
ambiguous out of context.

**Modal** — scrim (`--overlay`, click dismisses unless the action is destructive-only)
→ `role="dialog" aria-modal="true" aria-labelledby` panel (`--shadow-modal`, 16px
radius) → header (`min-height: 60px`: title + close icon button) → scrollable body →
footer (Cancel left/start, primary action right/end on desktop; stacked full-width,
primary on top, on <480px).

**Drawer/side sheet** — same internal structure as Modal, but anchored inline-end,
`clamp(360px, 32vw, 480px)` wide, `100dvh` tall, slides in from inline-end.

**Toast** — icon (status color) + title (sm, semibold) + message (xs, muted) + dismiss
(44px icon button, top-end corner). Raised surface, `--shadow-menu`.

**ServiceBanner** — icon + message (`role="status" aria-live="polite"` on the message
node only) + Retry button (sibling, not inside the live region) + optional dismiss once
resolved automatically (no manual dismiss while the condition is active).

**ComboBox / Model Picker** — trigger button (icon + two-line label: name over
sub-label) → portaled popover/dialog: search input → optional scope list (left rail
inside the popover) → grouped result list (section header + rows) → each row: index or
icon, name (truncate), sub-label (Commit Mono, truncate), trailing badge/check.

---

## 9. Route Inventory and Surface Contracts

### 9.1 Route Inventory

24 dashboard route patterns, 5 public/entry files, 1 OAuth callback, 1 not-found
boundary. Canonical QA matrix: 29 URLs (24 dashboard patterns with representative
dynamic-route fixtures + 4 public routes + the root redirect), plus a separate 404
probe at an unmatched URL.

| Surface | Route pattern | Rail label / page h1 |
|---|---|---|
| Dashboard / Endpoint | `/dashboard`, `/dashboard/endpoint` | Endpoint & keys / Endpoint & API keys |
| Playground | `/dashboard/basic-chat` | Playground / Playground |
| CLI Tools | `/dashboard/cli-tools` | CLI Tools / Client setup |
| CLI Tool detail | `/dashboard/cli-tools/[toolId]` (QA: `claude`) | CLI Tools / tool name |
| Combos | `/dashboard/combos` | Combos / Combos |
| Console Log | `/dashboard/console-log` | Console Log / Console Log |
| Media hub | `/dashboard/media-providers/web` | Media / Web providers |
| Media kind | `/dashboard/media-providers/[kind]` (QA: `tts`) | Media / kind label |
| Media provider detail | `/dashboard/media-providers/[kind]/[id]` (QA: `tts/elevenlabs`) | Media / provider name |
| Media combo detail | `/dashboard/media-providers/combo/[id]` | Media / combo name |
| MITM | `/dashboard/mitm` | MITM / MITM Proxy |
| Settings | `/dashboard/profile` | Settings / Settings |
| Providers | `/dashboard/providers` | Providers / Providers |
| Provider detail | `/dashboard/providers/[id]` (QA: `antigravity`) | Providers / provider name |
| Add provider | `/dashboard/providers/new` | Providers / Add New Provider |
| Proxy Pools | `/dashboard/proxy-pools` | Proxy Pools / Proxy Pools |
| PXPIPE | `/dashboard/pxpipe` | PXPIPE / PXPIPE |
| Quota | `/dashboard/quota` | Quota / Quota |
| Pricing Settings | `/dashboard/settings/pricing` | Pricing / Pricing Settings |
| Skills | `/dashboard/skills` | Skills / Skills |
| Token Saver | `/dashboard/token-saver` | Token Saver / Token Saver |
| Translator | `/dashboard/translator` | Translator / Translation route |
| Usage | `/dashboard/usage` | Usage / Usage |
| Root redirect | `/` → `/dashboard` | — |
| Landing | `/landing` | Public |
| Login | `/login` | Public |
| Docs | `/docs` | Public |
| OAuth callback | `/callback` | Public |
| Not Found | unmatched URL | 404 boundary |

### 9.2 Surface Contracts (what each route must contain)

Every surface uses the Warm Relay shell and page header from Section 6. Keep all
existing route URLs and API behavior; only the UI changes.

- **Endpoint & API keys (`/dashboard`):** local gateway URL panel with Copy button,
  health/security notice, Create key action. Key ledger table: name, masked value,
  scopes, usage/limit, status pill, row actions. Preserve the reveal-confirm /
  rate-limit / no-store contract (`GET /api/keys/[id]/reveal?confirm=true`).
- **Providers:** summary strip (providers, connections, ready/error counts), compact
  search/filter bar, single "Add endpoint" menu, provider lanes as panels with 56px
  connection rows. Pinned custom endpoints collapse above 3 rows (collapsed by
  default); collapsed summary shows total + error count + disabled count as pills.
  Detail and "new" pages reuse the panel grammar and side sheets.
- **Combos:** route rows first (position index, model/connection chain, strategy pill,
  inline actions). Routing-model explainer is a collapsed disclosure. Member editor is
  a reorderable list (Move up/down + drag, Section 7.5). At 360px the member action
  cluster (drag, Move up, Move down, Remove) wraps to a second row below the
  provider/model selects.
- **Usage:** flat metrics strip, View/Range segmented groups + filter chips, fluid date
  grid, chart panel with a truthful freshness label (never "LIVE" while stale), true
  empty state for Breakdown, dense tables with sticky first column and internal scroll.
  Live updates via the existing `EventSource('/api/usage/stream')`.
- **Quota:** provider account cards with quota progress bars, used/limit, reset times,
  status pills, error-class filter chips. No invented limits.
- **CLI Tools / tool detail:** client setup wizard with detector state and a clear next
  step; compact tool rows; detail code panels with copy actions; one guide link.
- **Media providers/combos:** hub grouped by media kind; provider-detail example cards
  with 44px controls; combo pages reuse Combos grammar; resolve provider icons/aliases
  without missing-image placeholders.
- **Token Saver:** toggle/status panels, measured stats, compact explanation.
- **Console Log:** `.log-surface` with full dark token scope in both themes, sticky
  toolbar, level filter chips, follow toggle, windowed tail + Load older, copy/clear
  actions, 44px controls, bounded DOM (max 500 rows). Live tail via
  `EventSource('/api/translator/console-logs/stream')`; bounded reconnect with a
  visible "reconnecting" → "connection lost, reload to retry" progression (never a
  silent infinite retry loop).
- **Translator:** two-pane request/response console, warm frame, Commit Mono payloads;
  gated by `enableTranslator` setting.
- **Proxy Pools:** pool panels with health counts, strict pool-binding explanation,
  add/edit side sheet.
- **Skills:** capability list with install/source state and repository link. Fully
  static (no API calls) — keep it that way.
- **MITM:** semantic warning/danger panels, setup steps, 44px actions.
- **PXPIPE:** compact pipeline status panel and a truthful unavailable state
  (`GET /api/pxpipe/status` failing is a hard load-failed state, not "not installed";
  `stats`/`logs`/`health` failing are soft — render placeholders, fail open).
- **Settings/Pricing:** grouped settings panels with section navigation (this page is
  large — split it into named sections: Account & security, Remote access & tunnel,
  Auto-ping, Appearance & language, Changelog — each its own panel, not one scroll
  wall); pricing override table + readable cost guide; no nested cards.
- **Not Found:** centered warm panel, 404 message, Dashboard link.
- **Shell and route error boundaries:** `src/app/(dashboard)/error.js` and
  `src/app/global-error.js` (plus a public-segment error boundary if useful) use a
  full-page Warm Relay error panel: icon, concise message ("This section could not
  render."), Reset/Retry action (`reset()`), Dashboard link when outside the dashboard.
  `global-error.js` replaces the root `<html>`/`<body>`, so it must import `globals.css`
  and the font CSS itself and apply the persisted theme (reading `localStorage['theme']`)
  so it renders with full tokens in both themes, including dark scrollbars and focus
  rings.

### 9.3 Public Surfaces

- **`/landing`:** sticky opaque warm nav (brand, Features, How it works, Docs, GitHub,
  primary "Open dashboard"). Hero: copy column (headline ≤2 lines, subtext ≤20 words,
  two actions) + real product visual (`public/landing/route-console.png`, reserved
  width/height, `fetchpriority="high"` — this file already exists in the repo, reuse it
  or recapture it against the new UI before shipping). Capabilities: editorial numbered
  list of real capabilities, not three equal cards. Routing model: asymmetric panel
  explaining Fallback / Round robin / Fusion. Quickstart: dark code panel with
  `npx krouter9` copy action + three real setup steps. Closing CTA: "Open dashboard" +
  "Read docs"; warm footer with real links. No invented metrics, customers, badges, or
  "live" claims.
- **`/login`:** centered warm auth panel, max 480px, on the paper/charcoal canvas; brand
  mark, access-state marker, single "Secure access" h1, password/OIDC/SAML modes,
  helper links, 44px controls. Drive from `GET /api/auth/status` and
  `POST /api/auth/login`; lockout countdown from the 401 body's `retryAfter`.
- **`/docs`:** warm documentation layout: sticky header (brand, API Reference,
  Dashboard, OpenAPI YAML actions); three-column desktop (section nav + endpoint panels
  with dark code blocks and copy buttons + on-page note); mobile jump-select; anchors
  offset for the sticky header.
- **`/callback`:** centered warm status card for processing/success/manual states, one
  h1, icon state, clear next action, no raw console noise in the UI. Preserve the
  existing `postMessage`/`BroadcastChannel`/`localStorage` relay behavior exactly — this
  page is pure plumbing and must not change its message contract.

---

## 10. Content, Copy, State Truthfulness

- Voice: plain, specific, operator-literate. Short labels, concrete state messages, no
  dashboard marketing buzzwords.
- Copy rules: no em dash (—) or en dash (–) in UI copy; null cells use `N/A`; missing
  timestamps use `Not recorded`; never "One-Click", "seamless", "powerful", "unlock",
  "supercharge"; no unsupported certifications/uptime/performance numbers; error
  messages name the failed read/action and the next step; success messages state what
  changed.
- Every data surface implements loading, empty, error, partial, saving, and offline
  behavior where applicable. Never replace a failed read with a zero/empty view.
- Gateway health copy is exactly: "Checking gateway", "Gateway healthy", "Gateway status
  stale", "Gateway degraded", "Gateway unreachable". A cached healthy state is never
  shown as current once polling stops or fails.

---

## 11. Playground — Full Requirements (`/dashboard/basic-chat`)

This route gets its own section because it has the most behavioral risk in the
rebuild. All of the following are hard requirements, not suggestions.

### 11.1 Data contract (do not change)

- `GET /api/dashboard/playground/sessions` → `{ sessions: Session[] }`.
- `POST /api/dashboard/playground/sessions` body `{ sessions: Session[] }` (bulk
  import/migration, ≤200) → `{ sessions, count }`.
- `GET /api/dashboard/playground/sessions/[id]` → `{ session }` or 404.
- `PUT /api/dashboard/playground/sessions/[id]` body `{ session }` → `{ session }`.
- `DELETE /api/dashboard/playground/sessions/[id]` → `{ ok: true }` (404 tolerated).
- Session shape: `{ id, title, createdAt, updatedAt, providerId, providerName,
  modelId, modelName, messages: [{ id, role, content, attachments?, createdAt,
  status?, metrics? }] }`.
- Chat streaming: `POST /api/dashboard/chat/completions` with
  `Accept: text/event-stream`, body `{ model, messages, stream: true,
  reasoning_effort? }`; response is a manual `fetch` + `response.body.getReader()` SSE
  parse (not `EventSource`, because the request is a POST with a JSON body).

### 11.2 Server-synced history — no localStorage source of truth

- The server (`/api/dashboard/playground/sessions*`) is the **only** source of truth
  for session history. The UI never reads session history from `localStorage` as its
  live source.
- A one-time migration path reads any pre-existing legacy `localStorage` keys
  (`basic-chat.sessions`, `.activeSessionId`, `.activeProviderId`, `.draft`), imports
  non-empty sessions via the bulk `POST`, then clears those keys. After that import
  completes (or if there was nothing to import), `localStorage` is never consulted
  again for history.
- Active-session/provider/model selection and the in-progress draft text are pure
  in-memory React state for the current tab — not persisted to `localStorage`, not
  needed across reloads beyond what the server-synced session list already gives.
- As soon as the user's message is appended to a session (before the assistant's
  response starts streaming), the session is `PUT` to the server, so a crash or closed
  tab mid-stream still leaves the user's turn recorded. The session is `PUT` again when
  the stream finishes, errors, or is aborted.

### 11.3 Two-browser-context consistency

- Opening the Playground in a second browser context (or a second tab) and sending a
  message in one must make it appear in the other's session list after that context's
  next `GET /api/dashboard/playground/sessions` (manual refresh or re-opening History is
  an acceptable trigger — there is no requirement for live cross-tab push, only that
  the server-synced list is correct and a refresh converges both contexts to the same
  state). This is the real-user test for "server-synced, not localStorage-cached."

### 11.4 Composer — exact sizing and behavior

- **Textarea minimum height: 96px**, on both touch and desktop, at rest (empty or
  short draft) — not just when expanded. This is a hard floor, not a target.
- **Real auto-grow:** the textarea measures its own `scrollHeight` and grows to fit the
  current draft (not a `rows`-by-newline-count approximation). Growth is capped at a
  `max-height` (`35vh` collapsed / `40vh` in the manual "expand" mode) with
  `overflow-y: auto` once the cap is hit, so a very long draft scrolls inside the
  composer instead of pushing the send button offscreen.
- A manual expand/collapse control still exists as a separate affordance for users who
  want a larger fixed working area regardless of draft length; it changes the max-height
  ceiling, not the auto-grow mechanism.
- Enter sends (when not empty and a model is selected); Shift+Enter inserts a newline.
- Composer actions: attach menu (Images / Text files), model name chip, expand/collapse
  toggle, Stop (while streaming), Send. All 44px targets, ≥8px apart.

### 11.5 Pinned mobile composer

- On mobile widths (<1024px), the composer dock is pinned to the bottom of the
  viewport, **flush above the bottom dock** (56px dock + safe-area inset) — it never
  sits underneath the dock, and it never floats with a visible gap above the dock. Use
  the same `--dock-offset` CSS variable the rest of the shell uses for this, so if the
  dock height ever changes the composer offset updates with it automatically.
- The composer dock has its own `sticky`/`fixed` positioning relative to the viewport
  bottom, independent of message-list scroll; opening the on-screen keyboard must not
  leave the composer behind the keyboard (verify with real keyboard-open measurement on
  device, not just CSS).

### 11.6 Auto-scroll and history navigation

- **During streaming:** the message list auto-scrolls to follow the growing assistant
  response (scroll-to-bottom on every content update while `isSending` is true).
- **Selecting an old session from History lands at that session's last response**, not
  at the top of the conversation — scroll position jumps to the bottom of the message
  list the moment the session's messages are loaded/rendered, for both newly created
  and previously existing sessions, every time a different session is selected.
- Sending a new message when scrolled up (reading history) is allowed to resume
  auto-scroll-following, matching ordinary chat-app behavior.

### 11.7 Other Playground requirements carried over

- Model/provider/combo picker: scoped by provider with a "search all configured"
  toggle; combos appear as their own pickable group; disabled/unpicked models never
  leak a fabricated id.
- New-chat cooldown (3s) prevents accidental double-session creation from rapid
  clicking.
- Empty state: icon, "Start a conversation" message, 3 example prompts that populate
  the draft on click.
- Session rename/delete: rename via inline modal, delete via destructive-confirm
  modal; both operate against the server-synced list.
- Thinking-level selector appears only for models that expose it, with "Auto" meaning
  "send nothing, let the server default apply."
- Message metrics (TTFT, total time, token usage) render under a completed assistant
  message exactly as returned by the stream's final usage payload — never estimated.

---

## 12. Responsive, Internationalization, Accessibility

### 12.1 Required QA viewports (the ten, Section 7.1 of AGENTS.md)

| Class | Viewports (w×h) |
|---|---|
| Mobile | 360×640 · 390×844 · 414×896 |
| Tablet | 768×1024 · 820×1180 · 1024×1366 |
| Desktop | 1280×800 · 1440×900 · 1920×1080 |
| Square | 1080×1080 |

Extra widths as feasible: 320, 480, 640, 1023, 1100, 1366, 1600, 2560, plus landscape
phone heights 844×390 and 667×375.

For **every** route, at **every** required viewport, both themes:

1. `document.documentElement.scrollWidth - window.innerWidth === 0` — no horizontal
   page/main scroll.
2. Zero elements whose bounding box crosses the viewport edge (except an intentionally
   scrollable strip, e.g. a horizontally-scrolling table on narrow widths).
3. The intended responsive mode is actually active — e.g. table collapsed to labelled
   stacked cards or a horizontally-scrollable table at ≤760px, full table above it;
   rail collapsed/expanded correctly at the breakpoint; mobile dock present <1024px,
   rail present ≥1024px. Verify via computed styles, never by reading source.
4. Exactly one visible h1.
5. No clipped interactive controls; no gateway-pill/action overlap.
6. One screenshot kept as evidence.

### 12.2 Touch and pointer

- 44x44px effective hit area under `pointer: coarse`/`any-pointer: coarse` and on every
  touch-capable device; visual 40px controls still expose 44px. QA checks coarse-pointer
  emulation at 1024×1366 (tablet) and at a phone size.
- Adjacent controls keep ≥8px gap.

### 12.3 Internationalization / RTL

- All shell labels, nav labels, health states, buttons tolerate 40% string expansion.
- CSS logical properties everywhere (`margin-inline`, `padding-inline`, `inset-inline`,
  `border-inline-start`, `text-align: start/end`) — no physical left/right assumptions.
- Side sheets, toasts, and modal footers anchor inline-end; tables sticky-pin the
  logical first column.
- Horizontal directional icons (back/forward, horizontal chevrons, horizontal reorder
  arrows) mirror under `[dir="rtl"]`. Vertical icons (Move up/down, sort indicators,
  top/bottom chevrons) never flip. Non-directional glyphs stay unchanged.
- Rail/top-bar labels truncate with ellipsis and keep full names in `title`/accessible
  name; mobile dock labels single-line truncated with accessible names; health pill
  uses compact short labels at 320-420px. Language preference persists via the existing
  language menu.

### 12.4 Keyboard and screen reader

- Logical tab order, visible solid accent focus outline, `Escape` closes the topmost
  overlay layer and restores focus, menus restore focus to their trigger, skip link
  reaches `#dashboard-main`, no single-key shortcuts.
- Reorderable lists have keyboard and button alternatives to drag (Section 7.5).
- One main landmark, one h1 per route, ordered headings, native buttons/links,
  icon-only controls have accessible names, `aria-current` on active nav, `aria-live`
  for copy/toast/status/reorder feedback.

### 12.5 Reduced motion / forced colors

- Motion honors `prefers-reduced-motion: reduce` — loading skeletons stay static,
  spinners become static text.
- Forced-colors fallback per Section 5.6.

---

## 13. Implementation Plan

1. Rebuild `src/app/globals.css` from the token tables in Section 5 — both theme
   blocks, the `.dark-scope` helper for code/log surfaces, forced-colors block, native
   chrome rules. Keep the existing `@fontsource-variable/geist`,
   `@fontsource/commit-mono`, and `material-symbols` imports in `src/app/layout.js`
   (rebuilt alongside the shell) — these are already installed dependencies, no new
   `npm install` is required.
2. Rebuild the shared primitive library (`src/shared/components/`): Button, Card,
   Panel/PageHeader, Badge/StatusPill, Input/Select/Textarea/Toggle, Modal/Drawer/Sheet
   overlay primitives, Toast stack (wired to the existing `notificationStore`), Tooltip,
   Pagination, Disclosure, CopyButton, Icon wrapper, LoadFailedState, ServiceBanner,
   GatewayStatusPill (wired to the health-poll contract in Section 6.1), ThemeToggle /
   ThemeProvider (wired to the existing `themeStore`), LanguageSwitcher/HeaderLanguage
   (wired to existing i18n), Sidebar/rail + mobile dock + more-sheet, Header/top bar,
   HeaderMenu, ChangelogModal, plus every domain-specific compound component the routes
   need (ComboFormModal, ProviderInfoCard, CapacityBadges, MaskedProxyValue,
   ModelSelectModal, EditConnectionModal, OAuth provider modals, MediaKindSwitcher,
   UsageStats, RequestLogger, PricingModal, DonateModal, NineRemote* components, etc.) —
   reuse the old component *names* and *props contracts* only where they map cleanly to
   the backend hooks already documented by the route inventory in Section 9; do not
   reuse old component *code* or *styles*.
3. Rebuild `src/app/layout.js`, `src/app/(dashboard)/layout.js`,
   `src/app/(dashboard)/error.js`, `src/app/global-error.js`, `src/app/not-found.js`,
   `src/app/manifest.js`, `src/app/page.js` (root redirect stays `redirect('/dashboard')`).
4. Rebuild every public surface: `src/app/landing/**`, `src/app/login/page.js`,
   `src/app/docs/page.js` (+ `CopyButton.js`, `DocsJumpMenu.js`), `src/app/callback/page.js`
   (preserve its exact postMessage/BroadcastChannel/localStorage relay logic unchanged).
5. Rebuild every dashboard route client component against the exact API contracts in the
   route-by-route inventory (Section 9.2) and the full Playground requirements (Section
   11). Reuse existing zustand stores (`themeStore`, `settingsStore`, `providerStore`,
   `notificationStore`, `userStore`, `headerSearchStore`) and existing `shared/utils`,
   `shared/hooks`, `shared/services`, `shared/constants` helpers unchanged — those were
   not archived and still carry correct logic.
6. Rebuild `scripts/verify-design-tokens.mjs` (token contrast gate) and wire it back
   into `package.json`'s `prebuild` script.
7. Seed QA data with `tests/fixtures/seed-qa-data.mjs` (kept, not archived) against a dev
   database before any browser QA pass — never audit against an empty database.
8. Re-run the delivery checklist in Section 14 and record evidence before calling any
   route done.

Deviation log (fill in during implementation if any token/measurement in this document
had to change for a real technical reason):

| Section | Original value | Shipped value | Reason |
|---|---|---|---|
| — | — | — | — |

---

## 14. Route-by-Route Acceptance Checklist

For each route below, the box is checked only after: the route renders with real
backend data (seeded fixture, not an empty DB), zero console errors, exactly one h1,
all ten required viewports pass (Section 12.1), both themes verified, and the specific
behavior listed is demonstrated live in a browser (not inferred from source).

- [ ] `/` — redirects to `/dashboard`.
- [ ] `/landing` — nav links work, hero visual is a real capture, CTA buttons navigate
      correctly, no invented metrics in copy.
- [ ] `/login` — password login succeeds against a real session; wrong password shows
      inline error with lockout countdown when the server returns `retryAfter`; OIDC/SAML
      buttons navigate to their start endpoints when configured.
- [ ] `/docs` — jump menu scrolls to the right anchor on mobile and desktop; every Copy
      button copies the exact shown text; OpenAPI YAML link resolves.
- [ ] `/callback` — manually driving a `?code=`/`?token=`/`?error=` query shows the
      correct state card; the relay fires (verified via a listening `postMessage` or
      `BroadcastChannel` receiver in the test harness).
- [ ] `/dashboard` (Endpoint) — gateway URL copies correctly; Create key adds a row;
      reveal requires confirm and is rate-limited/no-store exactly as before.
- [ ] `/dashboard/providers` — search/filter narrows the list; Add endpoint menu opens;
      pinned custom endpoints collapse above 3 rows.
- [ ] `/dashboard/providers/[id]` — model list loads, overrides save, test action
      reflects a real pass/fail.
- [ ] `/dashboard/providers/new` — creating a provider round-trips to the list.
- [ ] `/dashboard/combos` — reorder via buttons and via drag both work; at 360px the
      member action cluster wraps to a second row.
- [ ] `/dashboard/media-providers/web` and `[kind]`/`[id]`/`combo/[id]` — provider icons
      resolve; example cards call their real endpoints and show a real response.
- [ ] `/dashboard/basic-chat` (Playground) — full flow below in Section 15.
- [ ] `/dashboard/cli-tools` and `[toolId]` — detector state shows correctly; copy
      actions copy the right snippet.
- [ ] `/dashboard/proxy-pools` — pool health counts render from real data; edit sheet
      saves.
- [ ] `/dashboard/usage` — live stream updates a visible row/metric without a manual
      refresh; chart freshness label is truthful.
- [ ] `/dashboard/quota` — progress bars and reset countdowns reflect real quota state.
- [ ] `/dashboard/console-log` — live tail appends a new line in real time; Load older
      works; follow toggle pauses/resumes auto-scroll.
- [ ] `/dashboard/translator` — hidden unless `enableTranslator` is on; visible and
      functional when it is.
- [ ] `/dashboard/token-saver` — toggle changes real server state and the status panel
      reflects it after reload.
- [ ] `/dashboard/pxpipe` — status failure shows a hard load-failed state; stats/logs
      failure shows a soft placeholder, not a hard failure.
- [ ] `/dashboard/skills` — static list renders, install-state and repo links correct,
      no network calls.
- [ ] `/dashboard/profile` (Settings) — each settings section saves independently with
      its own saving/success/error feedback.
- [ ] `/dashboard/settings/pricing` — search/filter narrows the pricing table.
- [ ] `/dashboard/mitm` — setup steps render; MITM toggle reflects real server state.
- [ ] 404 — an unmatched URL returns a real HTTP 404 and renders the Not Found panel.
- [ ] Error boundaries — forcing a render throw inside the dashboard shows the
      `(dashboard)/error.js` panel with a working Reset; forcing one outside shows
      `global-error.js` with full theme tokens applied even though it bypasses the root
      layout.

---

## 15. Real-User Test Script (run in an actual browser, not a script-only assertion)

This is the literal click-by-click script a human (or an agent driving a real browser)
follows. Every step must be visually confirmed, not just DOM-asserted.

1. **Landing → dashboard:** open `/landing`. Click the primary nav link to Features,
   confirm the page scrolls there. Click "Open dashboard". Confirm it lands on
   `/dashboard` (or `/login` if unauthenticated, then proceed to step 2).
2. **Login:** on `/login`, type an intentionally wrong password, submit, see the inline
   error. Type the correct password, submit, confirm redirect to `/dashboard`.
3. **Docs:** open `/docs`. On mobile width, open the jump menu and select an endpoint
   section; confirm the view scrolls to it below the sticky header (not hidden behind
   it). Click a Copy button on a code sample; confirm the clipboard content matches and
   the button shows "Copied" for ~1.6s.
4. **Dashboard navigation:** from `/dashboard`, click every rail item (desktop) and
   every dock item + More sheet entry (mobile) in turn; confirm the correct route loads
   each time and the correct nav item shows `aria-current="page"`/active styling.
5. **Providers:** on `/dashboard/providers`, type into the search field, confirm the
   list narrows live. Click into a provider detail, toggle a model's enabled state,
   confirm it persists after navigating away and back.
6. **Usage:** open `/dashboard/usage`, leave it open, trigger a request against the
   gateway from another tool/tab if available (or via the Playground in step 9), and
   confirm a live metric updates without a manual page refresh.
7. **Combos:** open `/dashboard/combos`, create or edit a combo, reorder two members
   using the Move up/down buttons, then reorder via drag, confirm both methods produce
   the same final order and it persists after reload.
8. **Playground — new chat:** open `/dashboard/basic-chat`. Pick a model from the
   picker. Type a multi-line message (press Shift+Enter at least twice) and confirm the
   textarea visibly grows past its 96px floor to fit the content (not just a rows-count
   jump). Press Enter and confirm it sends, the assistant response streams in with
   visible auto-scroll following it, and a Stop control is available mid-stream.
9. **Playground — session history, two contexts:** open a second browser context (or
   private window) logged in as the same session, open the Playground, open History,
   confirm the chat from step 8 appears after a refresh of the session list. Send a
   second message from this second context.
10. **Playground — old session restore:** back in the first context, open History,
    select the older session, confirm the view lands scrolled to the bottom (the last
    response), not scrolled to the top.
11. **Playground — pinned mobile composer:** at a mobile viewport (390×844), confirm
    the composer sits flush directly above the bottom dock with no gap and without
    overlapping it, scroll the message list up, confirm the composer stays pinned.
12. **Error/empty states:** navigate to `/dashboard/pxpipe` (or any route reachable
    with a stopped dependent service) and confirm a truthful load-failed or
    not-installed state renders, not a fabricated empty-but-successful view. Visit a
    nonsense URL and confirm the real 404 page and HTTP status.
13. **Theme and viewport sweep:** repeat a representative subset of the above (landing,
    dashboard, providers, playground) at each of the ten required viewports, in both
    light and dark themes, capturing a screenshot each time and visually inspecting
    every one for overflow, clipped controls, and correct responsive mode — not just
    reading the automated pass/fail.

Evidence from this script (screenshots + written pass/fail per step) is required before
any route in Section 14 is marked done.
