# KRouter9 Design System: Warm Relay

Status: Canonical design specification, approved 2026-12-17; final contrast,
accessibility, layout, and QA review updates applied.
Supersedes: The entire previous Switchboard Ledger specification (sections 1-16).
Archived copy: `_backup_files/DESIGN-switchboard-ledger-2026-12-17.md`.
Scope: Complete visual and interaction redesign of every KRouter9 UI surface:
dashboard routes, auth, landing, docs, callback, Not Found, shell and route error
boundaries, and shared shell.
No API, schema, authentication, provider registry, or gateway engine changes.
Route URLs and existing UI data contracts stay intact.

## 1. Design Read

Reading this as: a self-hosted AI gateway control room for a technical operator and a
new self-hoster, in a warm editorial operator language, blending SRouter's token
discipline, 9router's warmth, and OmniRoute's polish.

Dials (1-10 scale): **ENERGY 2/10 / RHYTHM 2/10 / MOTION 2/10**.

- Dashboard density: 7/10. Fast scanning, aligned numbers, compact rows, calm surfaces.
- Landing density: 4/10. One focused story, generous rhythm, real product evidence.
- Variance: modest. The shell is predictable; pages vary by content needs.
- Motion: state transitions and functional feedback only, never decorative loops.

## 2. Product Context and Users

- **Operator (primary):** runs KRouter9 on a self-hosted host, often behind Cloudflare,
  with many provider connections and live coding-agent traffic. Works in dark mode at a
  desk and needs fast answers, dense aligned data, and states that match reality.
- **New self-hoster (secondary):** has just started the gateway and wants to connect
  Claude Code, Codex CLI, Cursor, Cline, or OpenCode to one `/v1` endpoint quickly.
- Product truth: KRouter9 routes coding-agent traffic through one compatible endpoint
  with provider connections, combos, endpoint keys, usage, quota, media providers, CLI
  setup, and supporting system tools.

## 3. Reference Synthesis

The four reference routers reviewed from their codebases and design material:

| Reference | What Warm Relay takes | What it rejects |
|---|---|---|
| 9router | Warm surfaces, ember/coral energy, approachable rounded cards, human dark mode. | Traffic-light chrome, blurred sidebar, duplicated heading hierarchy. |
| 9router-v3 | Consistent warm dual theme and lean single-service dashboard shell. | Legacy styling carried from upstream, duplicated page-context chrome. |
| SRouter | Collapsible rail, strict token hierarchy, uniform operator grid, calm motion, explicit operator-tool philosophy. | Pure monochrome neutrality and generic Inter styling. |
| OmniRoute | Polished metric composition, clear surface hierarchy, soft elevation, consistent framing. | Graph-paper wallpaper, dual coral+indigo accent system, dense box-inside-box nesting. |

Existing KRouter9 baseline is not one of the four reference routers. It contributes
existing route and function contracts, product depth, dense operational tables, and
truthful read-failure handling. Its Switchboard Ledger carbon/glacier palette, Atkinson
UI font, flat hairline-only surfaces, numbered Route Matrix chrome, and old landing
orange assets are discarded.

## 4. Principles

1. **Truth over polish.** Every number, badge, and state comes from real data. Failed
   reads never look empty; failed saves never look saved; no fabricated claims.
2. **Warm, not cute.** Warmth comes from paper/charcoal surfaces, soft rounding, and
   ember emphasis. No mascots, playful emoji, or decorative gradients in the shell.
3. **Operator speed first.** Common routes are one click away. Tables scan cleanly.
   Actions sit next to the data they affect.
4. **One accent, deliberate use.** Ember marks primary actions, active navigation,
   focus, and chart series one. Status colors carry labels.
5. **Quiet chrome.** Navigation and page context stay subordinate to the work surface.
6. **No fake screens.** Product visuals in public pages must be real captures of the
   built UI or real product components. AI image generation may produce non-UI brand
   atmosphere (texture, abstract backplate) but must never draw imitation UI, fake
   dashboards, or fabricated screenshots.

## 5. Visual System

### 5.1 Color Tokens

All text pairs below are verified at WCAG AA (4.5:1 normal text, 3:1 large text) against
`--bg`, `--surface`, `--surface-raised`, `--surface-muted`, and `--surface-hover`, and
against their own status/accent washes and opaque pill backgrounds. Control boundaries
use `--border-strong` and meet 3:1 on all five surfaces. Both themes are first-class.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F7F3EC` | `#141110` | Page canvas |
| `--surface` | `#FFFCF7` | `#1D1815` | Panels, cards, fields |
| `--surface-raised` | `#FFFFFF` | `#27211D` | Menus, modals, elevated rows |
| `--surface-muted` | `#EFE8DD` | `#302923` | Section wells, table headers |
| `--surface-hover` | `#F2ECE2` | `#332C26` | Row and control hover |
| `--border-subtle` | `#EDE5DA` | `#2B2520` | Hairlines inside panels |
| `--border` | `#E2D7C7` | `#3B312A` | Standard dividers |
| `--border-strong` | `#8C7D6C` | `#8A7968` | Control boundaries, checked at 3:1 on all surfaces |
| `--text` | `#1E1814` | `#F7EFE5` | Primary text |
| `--text-muted` | `#5F544B` | `#C8B8A8` | Secondary text |
| `--text-subtle` | `#73665B` | `#A99A8B` | Metadata and captions |
| `--input-placeholder` | `#73665B` | `#A99A8B` | Input placeholder text, same verified contrast as `--text-subtle` |
| `--accent` | `#A23C20` | `#F78A68` | Primary action, links, active text, focus ring |
| `--accent-hover` | `#8B3219` | `#FFA183` | Accent hover, including hovered text links |
| `--accent-active` | `#752910` | `#E06746` | Filled accent button backgrounds only; never used as text on dark surfaces |
| `--on-accent` | `#FFF9F3` | `#1B110D` | Text on accent fills |
| `--accent-wash` | `color-mix(in srgb, var(--accent) 10%, transparent)` | `color-mix(in srgb, var(--accent) 12%, transparent)` | Non-stacked active nav, selected rows |
| `--accent-pill-bg` | `color-mix(in srgb, var(--accent) 10%, var(--surface))` | `color-mix(in srgb, var(--accent) 12%, var(--surface))` | Opaque selected filter chip / active badge background |
| `--success` | `#236B4E` | `#62D3A7` | Healthy, connected, saved |
| `--warning` | `#7A4B0A` | `#F2B65C` | Degraded, pending, near limit |
| `--danger` | `#9F2F2B` | `#F58F8A` | Error text, offline, destructive labels |
| `--info` | `#2F5C78` | `#84BADB` | Informational status |
| `--success-wash` | `color-mix(in srgb, var(--success) 10%, transparent)` | `color-mix(in srgb, var(--success) 12%, transparent)` | Non-stacked success callout backgrounds |
| `--warning-wash` | `color-mix(in srgb, var(--warning) 10%, transparent)` | `color-mix(in srgb, var(--warning) 12%, transparent)` | Non-stacked warning callout backgrounds |
| `--danger-wash` | `color-mix(in srgb, var(--danger) 10%, transparent)` | `color-mix(in srgb, var(--danger) 12%, transparent)` | Non-stacked danger callout backgrounds |
| `--info-wash` | `color-mix(in srgb, var(--info) 10%, transparent)` | `color-mix(in srgb, var(--info) 12%, transparent)` | Non-stacked info callout backgrounds |
| `--success-pill-bg` | `color-mix(in srgb, var(--success) 10%, var(--surface))` | `color-mix(in srgb, var(--success) 12%, var(--surface))` | Opaque success pill background; safe inside hovered or selected rows |
| `--warning-pill-bg` | `color-mix(in srgb, var(--warning) 10%, var(--surface))` | `color-mix(in srgb, var(--warning) 12%, var(--surface))` | Opaque warning pill background |
| `--danger-pill-bg` | `color-mix(in srgb, var(--danger) 10%, var(--surface))` | `color-mix(in srgb, var(--danger) 12%, var(--surface))` | Opaque danger pill background |
| `--info-pill-bg` | `color-mix(in srgb, var(--info) 10%, var(--surface))` | `color-mix(in srgb, var(--info) 12%, var(--surface))` | Opaque info pill background |
| `--danger-fill` | `#9F2F2B` | `#F58F8A` | Filled destructive button background |
| `--danger-fill-hover` | `#8A2724` | `#FFA6A2` | Filled destructive hover |
| `--danger-fill-active` | `#751F1D` | `#E67A76` | Filled destructive active |
| `--on-danger` | `#FFF9F3` | `#2A1210` | Text/icon on danger fills |
| `--code-bg` | `#1B1613` | `#0F0C0B` | Code and log surfaces in both themes |
| `--code-fg` | `#F7EFE5` | `#F7EFE5` | Code and log text |
| `--code-muted` | `#C8B8A8` | `#C8B8A8` | Code labels and prompts |
| `--tooltip-bg` | `#1E1814` | `#F7EFE5` | Tooltip background |
| `--tooltip-fg` | `#FFF9F3` | `#1E1814` | Tooltip text |
| `--tooltip-border` | `#3B312A` | `#C8B8A8` | Tooltip border |
| `--overlay` | `rgba(36, 25, 18, 0.45)` | `rgba(8, 6, 5, 0.68)` | Modal and sheet scrim |
| `--focus-ring-color` | `#A23C20` | `#F78A68` | Solid 2px focus outline, never a translucent halo |
| `--focus-ring-width` | `2px` | `2px` | Focus outline width |
| `--focus-ring-offset` | `2px` | `2px` | Focus outline offset |

**Dark-surface token scope:** `.code-surface` and `.log-surface` (code blocks, Console
Log, payload viewers) remain dark in both themes and must reuse the **entire `.dark`
custom-property block** plus `color-scheme: dark`, not a partial focus-ring or text
subset. That block includes dark `--bg`/`--surface`/`--surface-raised`/`--surface-muted`/
`--surface-hover`, borders, `--text`/`--text-muted`/`--text-subtle`, `--on-accent`,
`--on-danger`, accent/danger fills and hovers, status colors and washes, `--*-pill-bg`,
`--accent-wash`, `--shadow-*`, `--overlay`, `--tooltip-*`, and `--focus-ring-color`
`#F78A68`, alongside the code tokens `--code-bg`/`--code-fg`/`--code-muted`. Implement
with one shared scope (for example a shared `.dark` token class/mixin applied to those
containers) so no light token can leak into them. All controls inside them (Copy, Load
older, level filter chips, follow toggle, secondary buttons, inputs) use dark surfaces,
dark borders, dark pill backgrounds, and dark contrast pairs. The token checker asserts
that every token resolves to its dark value inside these containers in both themes and
checks the full dark surface/pill/fill pair matrix there.

Chart series tokens:

- Light: `--chart-1 #A23C20`, `--chart-2 #3F7A72`, `--chart-3 #8F5B0F`, `--chart-4 #4C6F9A`.
- Dark: `--chart-1 #F78A68`, `--chart-2 #6FC4B8`, `--chart-3 #E3B35C`, `--chart-4 #8EB7E8`.
- Charts never rely on hue alone. Every series has a distinct marker shape (circle,
  square, triangle, diamond) and line style (solid, dashed, dotted, long-dash) in both
  themes, plus direct labels or legend; overlap is validated for color-blind viewers.

Verified contrast evidence (all declared pairs, not a sample):

- Text tokens (`--text`, `--text-muted`, `--text-subtle`, `--input-placeholder`,
  `--accent`, `--success`, `--warning`, `--danger`, `--info`) on all five surfaces:
  minimum is 4.56:1 light (`--text-subtle` / `--input-placeholder` on
  `--surface-muted`) and 5.02:1 dark (`--text-subtle` / `--input-placeholder` on
  `--surface-hover`).
- Text tokens on their own `*-wash` over all surfaces (non-stacked use only): minimum is
  4.61:1 light (`--success` on `--success-wash` over `--surface-muted`; accent on
  accent-wash over hover 4.82:1) and 4.66:1 dark (accent on accent-wash over hover).
- Status pills and selected chips use opaque `*-pill-bg` / `--accent-pill-bg` tokens
  (`color-mix` against `--surface`, never transparent), so stacking row hover or
  selection cannot lower contrast. Status/accent text on its opaque pill background
  measures at least 5.43:1 light and 6.02:1 dark.
- `--border-strong` on all five plain surfaces: minimum 3.28:1 in both themes. It is
  required on secondary buttons and every other control boundary on plain surfaces;
  `--border` is for dividers and container edges only. Inside accent/status wash layers
  (including hovered/selected table rows), controls such as secondary buttons,
  checkboxes, switches, and inputs switch their boundary to `--text-muted`, which
  exceeds 3:1 on every wash composite; checked/active fills keep their own fill
  contrast (`--on-accent` / `--on-danger`).
- `--on-accent` on accent/hover/active fills: 6.27:1 to 9.66:1 light and 5.47:1 to
  9.43:1 dark. `--on-danger` on danger fills: 6.89:1 to 10.2:1 light and 6.21:1 to
  9.42:1 dark. `--accent-active` is a fill-only token; pressed link/tab text uses
  `--accent` or `--accent-hover`.
- Tooltip and code text pairs: minimum 9.29:1. Normal dark-scope tokens inside
  `.code-surface`/`.log-surface` on `--code-bg` `#1B1613` (light theme) meet 6.56:1 for
  `--text-subtle`, 7.51:1 for `--accent`, 7.84:1 for `--danger`, 9.73:1 for `--success`,
  9.93:1 for `--warning`, 8.56:1 for `--info`, 4.28:1 for `--border-strong`, and 8.16:1
  for focus ring `#F78A68` on dark-theme code background. `--text` and `--text-muted`/
  `--code-muted` exceed 9:1 on both code backgrounds; `--text-subtle` is 6.56:1 on
  `#1B1613` and about 7.13:1 on `#0F0C0B`.
- Wash cross-pairs: `--text-subtle` is **not** allowed on accent/status washes (it
  falls below 4.5:1 on stacked wash/hover in both themes). Metadata and captions inside
  selected/hovered rows or callout washes must use `--text-muted` or `--text`; those
  pass every accent/status wash over all five surfaces above 5:1 in both themes (the
  light danger-wash over `--surface-muted` case rounds to about 5.19:1; the checker
  reports exact per-pair values). Controls use `--border-strong` only on plain surfaces;
  inside a wash layer secondary buttons, checkboxes, switches, and inputs switch their
  boundary to `--text-muted` (above 3:1; in fact above 5:1 on these washes) or move the
  control out of the wash. The token contrast script asserts these wash cross-pairs and
  border rules.
- Design token contrast verification is a required script gate,
  `node scripts/verify-design-tokens.mjs`, asserting these declarations (including
  `--code-bg` full dark-scope pairs, opaque pill backgrounds, placeholder, borders on
  plain surfaces, wash cross-pairs, and danger fills) before build.

### 5.2 Typography

- **UI and headings:** Geist Variable, self-hosted via `@fontsource-variable/geist`
  at version `5.3.1`. Fallback stack: Geist, ui-sans-serif, system-ui.
- **Data, code, keys, URLs, logs, metrics:** Commit Mono via installed
  `@fontsource/commit-mono@5.3.0`. Always use `font-variant-numeric: tabular-nums
  slashed-zero`.
- Remove Atkinson Hyperlegible from active UI imports after shell and component
  migration.
- New dependency command: `npm install @fontsource-variable/geist@5.3.1`.
- Icons: Material Symbols Outlined (already self-hosted). Use `Icon` wrapper; 18px
  inline, 20px navigation; filled variant only for the active rail item.

Every allowed size is a named token. Use `data` for every 13px measurement; no ad hoc
sizes outside this table.

| Token | Size / line | Default weight | Tracking | Use |
|---|---|---|---|---|
| `micro` | 11px / 16px | 500 | `0.04em` | Metadata, chart labels, tiny status |
| `xs` | 12px / 16px | 500 | `0.01em` | Compact labels, helper text, captions |
| `data` | 13px / 18px | 400 | `0` | All dense table cells (headers and rows), numeric columns, code, shell breadcrumb |
| `sm` | 14px / 20px | 400 | `0` | Default UI body, form controls |
| `md` | 16px / 24px | 400 | `-0.01em` | Reading text, public body |
| `lg` | 18px / 26px | 600 | `-0.01em` | Section headings, card titles |
| `xl` | 22px / 28px | 600 | `-0.02em` | Panel display values, compact headings |
| `2xl` | 28px / 34px | 600 | `-0.02em` | Major section heading |
| `3xl` | 36px / 42px | 650 | `-0.02em` | Public section display |
| `title` | `clamp(1.5rem, 1.2rem + 0.8vw, 1.875rem)` / 1.2 | 600 | `-0.02em` | One page h1 per route |
| `display` | `clamp(2.5rem, 1.8rem + 2.8vw, 4rem)` / 1.1 | 650 | `-0.03em` | Landing hero only; line height reserves descender and diacritic space |

Rules:

- Page h1 uses `.page-title` (Geist `title` token). Exactly one visible h1 per route,
  owned inside the content surface.
- Top bar context is `data` 13px muted breadcrumb text, never a second page title.
- All dense table headers and cells use `data` 13px Geist; numeric table columns use
  Commit Mono `data` 13px. Body copy and form controls use `sm` 14px. There is no other
  table font size.
- Body copy is sentence case. Uppercase is limited to tiny metadata/status labels
  using `micro` at `0.04em` tracking; never uppercase headings above every section.
- Action labels use Geist, not monospace. Code content, keys, URLs, and metric values
  use Commit Mono; a Copy button inside a code panel still uses a Geist label.
- Text-bearing containers use `min-height`, never fixed `height`, so 40% translation
  expansion can wrap without clipping.

### 5.3 Shape, Borders, and Elevation

- Radius tokens: `--radius-surface: 16px`, `--radius-control: 10px`,
  `--radius-compact: 8px`, `--radius-pill: 999px`.
- Panels and cards use 16px radius. Inputs, buttons, selects, menus, and code blocks
  use 10px radius. Compact chips, count badges, and inline `<code>` spans use 8px;
  status pills use pill radius.
- One border style: 1px solid token border. `--border-strong` is required on control
  boundaries on plain surfaces and passes 3:1 on all five of them; controls sitting in
  an accent/status wash (for example hovered or selected table rows) switch their
  boundary to `--text-muted` per Section 5.1.
- Warm-tinted shadows are tokens, defined per theme:

| Token | Light | Dark |
|---|---|---|
| `--shadow-panel` | `0 1px 2px rgba(46,31,20,.05)` | `0 1px 2px rgba(18,10,6,.28)` |
| `--shadow-menu` | `0 12px 32px -12px rgba(46,31,20,.24), 0 2px 6px rgba(46,31,20,.08)` | `0 14px 36px -12px rgba(18,10,6,.55), 0 2px 8px rgba(18,10,6,.32)` |
| `--shadow-modal` | `0 24px 64px -20px rgba(46,31,20,.32)` | `0 28px 72px -18px rgba(18,10,6,.68)` |

- Panels use `--shadow-panel`, menus use `--shadow-menu`, modals/drawers use
  `--shadow-modal`. No shadow on flat table rows or inline controls.
- Shell surfaces are opaque. No backdrop blur on the rail, top bar, cards, modals, or
  menus. This keeps Warm Relay distinct from the blurred sidebar rejected in Section 3.
- Cards only where elevation or grouping carries real hierarchy. No nested cards.
  Dense tables and lists use panels with dividers, not repeated boxes.
- No inline-start colored stripe decoration. Selected rows and navigation use ember
  wash, accent text, a small indicator dot or underline, and forced-colors fallbacks.

### 5.4 Space, Layout, Motion, and Layer Tokens

- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px.
- Page padding: `clamp(1rem, 0.55rem + 1.8vw, 2.5rem)`.
- Dashboard content max: 1400px centered. Public content max: 1240px. Reading max: 46rem.
- Shell dimensions:
  - rail expanded 236px; collapsed 72px;
  - desktop top bar 64px; mobile top bar 56px; mobile bottom dock 56px;
  - short landscape mobile top bar 48px, bottom dock hidden.
- Breakpoints: 640, 768, 1024, 1280, 1536. Rail is desktop shell at 1024px and above;
  it defaults expanded at 1280px and above and collapsed at 1024-1279px. Mobile shell
  below 1024px.
- Touch target detection uses `@media (pointer: coarse), (any-pointer: coarse)`, never
  viewport width. Visual control height may be 40px on fine pointers, but every
  interactive control must expose a 44x44px effective hit area on coarse pointers and
  on all touch-capable devices (the existing `.hit-target` pseudo-element pattern is
  allowed). QA must emulate a coarse pointer at 1024x1366 as well as mobile viewports.
- Fluid typography and spacing use bounded `clamp()`; no runtime JS resize logic for
  visual layout. A ResizeObserver may publish the measured shell chrome height
  (`--shell-top-offset`, `--dock-offset`) as CSS variables for scroll padding.
- Motion tokens: `120ms` instant, `180ms` fast, `240ms` standard, `320ms` considered.
  Enter easing `cubic-bezier(.16,1,.3,1)`, standard `cubic-bezier(.22,1,.36,1)`.
- Motion rule: animate only color, background-color, border-color, opacity, and
  transform. No decorative looping, pulsing, floating, or scroll-hijack. Functional
  progress indicators (a saving spinner or gateway checking indicator) are allowed
  while a request is active, and become a static text/state indicator under
  `prefers-reduced-motion: reduce`. Loading skeletons are static blocks, never pulsing.
- Z-index and portal scale:
  - `--z-base: 0`, `--z-sticky: 20`, `--z-drawer: 60`, `--z-modal: 70`,
    `--z-popover: 80`, `--z-toast: 100`, `--z-tooltip: 120`.
  - All dropdowns, menus, popovers, and tooltips are portaled to `document.body`
    outside modal/drawer DOM. A selector opened inside a modal or drawer uses
    `--z-popover` so it renders above its owning overlay and never clips behind it.
  - Drawer and modal share the modal layer stack (`--z-drawer` for side sheets,
    `--z-modal` for centered dialogs); only one owning overlay root is open at a time,
    with any number of child popovers registered to it.
  - Overlay stack manager: a modal/drawer focus trap includes its portaled popover
    trigger and listbox as one logical group through an internal portal registry. The
    trigger keeps `aria-controls` pointing at the portaled listbox; focus moves directly
    into the listbox/option, or a combobox input uses `aria-activedescendant` pointing
    at the active option id. Do not put `aria-owns` on the trigger or use it to wrap
    portaled listboxes, because screen-reader virtual cursors can double-read them.
    Pointer events inside a portaled popover count as inside the owning overlay, so
    outside-click dismissal does not close the modal/drawer. `Escape` closes only the
    topmost layer (popover first, then owning modal/drawer) and restores focus to the
    trigger. Body scroll lock remains until the last layer closes.
  - Global toasts are outside the focus trap and pointer-events are `none` on the stack
    container and `auto` on each toast. Error toasts remain clickable/dismissible above
    a modal scrim; errors originating from a modal are displayed inline inside the modal
    rather than as overlay toasts.

### 5.5 Theme and Native Chrome

- Light and dark are both designed, not inverted. Default is system preference,
  persisted with existing theme store; html `.dark` class drives tokens.
- Viewport `themeColor` must provide both modes:
  `[{ media: "(prefers-color-scheme: light)", color: "#F7F3EC" }, { media: "(prefers-color-scheme: dark)", color: "#141110" }]`.
  Preserve the no-flash persisted-theme boot script.
- Native chrome follows `color-scheme: light` / `html.dark { color-scheme: dark }`:
  select options, date pickers, scrollbars, and form controls use themed surfaces.
  Style scrollbars with `--border-strong` thumb on transparent track for WebKit and
  `scrollbar-color: var(--border-strong) transparent` for Firefox.
- Autofill fields use `-webkit-text-fill-color: var(--text)`, `box-shadow: inset 0 0 0
  1000px var(--surface-muted)`, and `caret-color: var(--accent)`.
- Never use pure `#000000` or `#FFFFFF` as page backgrounds.

### 5.6 Forced Colors and High Contrast

Add a `@media (forced-colors: active)` block with `forced-color-adjust` kept auto for
text/icons and explicit fallbacks:

- Navigation active, tabs, and selected rows: pair `background-color: Highlight;
  color: HighlightText` with a 1px `Highlight` border or outline, because `color-mix()`
  washes disappear. Never set `HighlightText` without a `Highlight` background; if no
  fill is used, keep `CanvasText` on `Canvas`.
- Focus visible: on `Canvas` surfaces use `outline: 2px solid Highlight; outline-offset:
  2px`. On elements whose background is `Highlight` (active nav, tabs, selected rows),
  an inset `Highlight` outline would vanish; use `outline: 2px solid HighlightText` with
  `outline-offset: -2px`, or a visible `HighlightText` border, so focus stays visible in
  both cases.
- Cards, panels, inputs, toasts, and tooltips: `border: 1px solid CanvasText`, surfaces
  `Canvas`/`CanvasText`; buttons use `ButtonFace`/`ButtonText` and `ButtonText` border.
- Status dots and chart series: use border/pattern/shape plus system colors; never rely
  on background hue alone.
- Links use `LinkText`; visited links keep underline. No information is lost in High
  Contrast mode.

## 6. Shell and Navigation

### 6.1 Desktop Shell

- **Collapsible rail:** 236px expanded, 72px icon-only collapsed. Width state persists
  in localStorage under `krouter9.railCollapsed`. Toggle lives in the rail footer with
  a 44px hit area. There is no global single-character keyboard shortcut; any
  keyboard shortcut added later must be modifier-based or opt-in in Settings to satisfy
  WCAG 2.1.4.
- Rail layout: sticky brand header, independently scrolling navigation middle
  (`min-height: 0; overflow-y: auto`), sticky footer with version/update, collapse
  toggle, and Shutdown. At 1280x800 and shorter heights the nav scrolls internally while
  brand and footer stay pinned; no rail overflow.
- Rail brand: warm logo mark plus "KRouter9" and small "Gateway" subtitle when expanded.
- Rail groups and labels (labels match Section 8 headings):
  - **Operate:** Endpoint & keys (`/dashboard`, `/dashboard/endpoint`), Providers, Combos,
    Media, Playground, CLI Tools, Proxy Pools.
  - **Observe:** Usage, Quota, Console Log, Translator (when enabled in settings), Token
    Saver, PXPIPE.
  - **System:** Settings, Pricing, Skills, MITM.
  - Docs is not in the rail; it lives in the top bar once.
- Active destination: ember wash background, accent text, weight 600, filled icon, and
  `aria-current="page"`. Collapsed rail labels become tooltips on hover/focus; all
  labels truncate with ellipsis and expose `title`/accessible name on translation
  expansion.
- Rail footer: version/update status, collapse toggle, and Shutdown with existing
  confirm contract. Theme, language, account, Docs, and Change Log are top-bar actions.
  - Expanded footer: version text plus update indicator, collapse control, Shutdown.
  - Collapsed 72px footer: the version text is replaced by a 44px target with a package
    icon and a tiny version/update status badge dot (accent for update available,
    muted for current); hover/focus tooltip reads "Version vX.Y.Z" or "Version vX.Y.Z,
    update available". Collapse toggle and Shutdown use icon buttons with tooltips.
- **Top bar (64px):** three grid zones: `minmax(0,1fr) auto minmax(0,1fr)`, column gap
  8px. Top bar inline padding uses the fluid page padding token (about 27px at 1024px,
  not a fixed 16px).
  - Inline-start zone: truncated breadcrumb/page context in `data` 13px muted text.
  - Center: non-interactive gateway health pill, truly centered, not a page title. The
    pill contains only a status dot, state label, and version; it is not a button and
    contains no interactive child. Retry is never inside `role="status"`; it lives in
    the service banner described in Section 6.3. States and polling contract:
    - Poll `/api/health` every 15s while visible; guard stale requests by sequence.
    - `checking`: initial check, spinner dot, "Checking gateway". Version shown.
    - `healthy`: last successful response within 30s; success dot, "Gateway healthy",
      version. Never show "Last checked".
    - `stale`: previous success older than 30s or tab resumed after missed polls;
      warning dot, "Gateway status stale"; service banner offers Retry. A previously
      healthy state is never displayed as current once stale.
    - `degraded`: health endpoint returns non-OK; warning dot, "Gateway degraded";
      service banner offers Retry.
    - `unreachable`: fetch error/timeout; danger dot, "Gateway unreachable"; service
      banner offers Retry.
    - The pill exposes `role="status" aria-live="polite"`. Version is rendered next to
      the label on desktop and hidden only on compact mobile widths as specified below.
      The pill is capped at max-width 220px at 1024-1279px and 240px at 1280px+; the
      state label truncates with ellipsis while the dot and version remain, and the
      full state/version remains in `title` and accessible text.
  - Inline-end zone: Search is page-level, not in the top bar (see page headers). Top-bar actions
    are Docs, Change Log, Theme toggle, Language menu, Account menu. Docs and Change Log
    show icon plus label at 1440px+, and icon-only with `aria-label`/tooltip at
    1024-1439px. Theme, language, and account are always 40px icon controls with 44px
    effective hit areas. Controls are separated by at least 8px so adjacent 44px hit
    areas keep clear space and never touch edge-to-edge. Five icon controls use 5x40px
    plus 4x8px gaps = 232px. At 1024px with the rail expanded, top bar inner width is
    about 734px; with a 220px capped center pill and 8px column gaps, each side zone is
    about 249px, clearing 232px. With the rail collapsed (about 898px inner width), each
    side zone is about 331px. At 1440px+ expanded with 40% translated action labels
    (92px + 148px + 3x40px + 4x8px = 392px worst case), each side zone is at least about
    439px. Left context truncates before any action or center pill collides.
- Top bar and rail surfaces are opaque. No blur.

### 6.2 Mobile Shell

- Top bar (56px): explicit 12px inline padding (not the fluid page padding token), a
  44px menu button on the inline-start side, centered gateway pill in the middle with a
  balanced 44px spacer on the inline-end side, and no utility buttons crowded beside
  it. Retry is never placed in the mobile top bar; it lives in the service banner.
  At 320px the center track is 320 - 24 - 88 = 208px wide.
  - At 320-420px width the pill shows dot + short state label only: "Checking",
    "Healthy", "Stale", "Degraded", "Unreachable". Version is hidden. The pill is
    capped at max-width `calc(100vw - 120px)` (200px at 320px), leaving a 4px gap on
    each side of the center track; the label truncates with ellipsis.
  - At 421-1023px the pill shows dot + state + version, truncated with ellipsis if a
    translated string is longer than the available center width.
  - The pill always carries the full state and version in its accessible name/title.
- Bottom dock (56px, safe-area aware): Endpoint, Providers, Combos, Usage, More. Each
  item has a 44px minimum target, `aria-current` for active route, and truncated label
  with full accessible name. More opens the navigation sheet.
- More sheet: full grouped navigation (Operate, Observe, System) plus utility section
  containing Docs, Change Log, theme, language, account, version/update, and Shutdown.
  Escape and backdrop close; focus returns to trigger.
- Short landscape phones (`orientation: landscape` and `max-height: 500px`): hide the
  bottom dock, compress top bar to 48px, keep the menu button and sheet reachable, and
  reduce page padding; shell loses at most 48px vertically.
- All touch targets are 44x44px under `pointer: coarse` / `any-pointer: coarse`.

### 6.3 Page Header and Content

- Every route renders a page header inside its content surface: h1 (`.page-title`),
  optional one-line description, and primary/secondary actions. Contextual search
  fields (for example Providers search) live in this header/action band or the page's
  filter bar, not in the shell top bar.
- No duplicate title in top bar or rail. No numbered "Route Matrix" labels.
- Maintain `#dashboard-main` as the single main landmark and skip link.
- **Service and offline banner:** shown below the top bar whenever the browser is
  offline or the gateway pill state is `stale`, `degraded`, or `unreachable` (not during
  initial `checking` or `healthy`). It is sticky with the top bar: the top bar and
  banner form a sticky shell stack at block-start, both remain visible while main
  scrolls, and Retry never scrolls out of view. Use `min-height: 40px` desktop and
  `48px` mobile with wrapping allowed, never a fixed height. The banner is a plain
  non-modal flex container; only its message text element carries `role="status"
  aria-live="polite"`. Retry is a sibling button outside that live region. It is
  separate from the gateway pill and never covers toasts or forms. Copy per condition:
  - browser offline (`navigator.onLine === false`): "No internet connection. Data may
    be stale." with Retry button (re-checks connection and health).
  - gateway unreachable while browser online: "Gateway unreachable. Check the local
    server, then retry." with Retry button.
  - gateway degraded: "Gateway is running with errors. Some requests may fail." with
    Retry button.
  - gateway stale: "Gateway status is stale. The last check did not finish." with Retry
    button.
  Retry is a 44px companion action in the banner; it triggers an immediate health check
  and updates both the banner and pill. The banner disappears automatically when the
  condition clears and never shares the pill's live region.
- **Focus not obscured (WCAG 2.4.11):** the main scroll container sets `scroll-padding-
  top: calc(var(--shell-top-offset) + 12px)` and `scroll-padding-bottom:
  calc(var(--dock-offset) + 12px)`. Publish actual top bar + banner height and dock
  height (including safe area) via ResizeObserver; before JS runs, CSS fallback
  defaults are `--shell-top-offset: 64px` desktop, `56px` below 1024px, `48px` in short
  landscape, and `--dock-offset: 0px` desktop/short landscape, `56px` mobile (plus
  `env(safe-area-inset-bottom)`). Public/docs scroll containers use the same pattern
  for their sticky header. Focused inputs, rows, and anchors are never scrolled beneath
  sticky chrome or the mobile dock.
- Page header spacing: 24px below the sticky top stack (top bar plus service/offline
  banner when visible), 20px to content.

## 7. Component Library

### Buttons and Links

- Primary: accent background, `--on-accent` text, 10px radius, min-height 40px visual
  (44px effective hit area); hover `--accent-hover`; active translateY(1px) with
  `--accent-active` background only.
- Secondary: surface background, 1px `--border-strong` border (3:1 on surface and hover),
  `--text`; hover `--surface-hover`; active background `--surface-muted`. `--border` is
  never used for button or input boundaries.
- Ghost: transparent, muted text; hover `--surface-muted` and text.
- Danger filled: `--danger-fill` background with `--on-danger` text/icon; hover
  `--danger-fill-hover`; active `--danger-fill-active`. Danger text/label buttons use
  `--danger` on normal surfaces. Nothing uses white text on `--danger` directly.
- Icon buttons: 40px visual, 44px effective hit target, tooltip/aria-label required.
- Spacing between adjacent controls is at least 8px so 44px effective hit areas keep
  clear space and never touch edge-to-edge. Icon groups may tighten visual gaps only when
  hit areas still have nonzero spacing.
- Focus visible: `outline: 2px solid var(--focus-ring-color)` with
  `outline-offset: 2px`; on accent-filled buttons the offset creates a clear gap so the
  ring contrasts against the surrounding surface. No translucent-only focus halo.
  Inside clipped scroll containers (rail labels, table cells, code/log panels, chips),
  prefer a 4px container padding clearance so the normal offset-2px outline is not
  clipped; where inset is required for non-filled controls use `outline-offset: -2px`.
  Filled accent and danger buttons must not use an inset outline in their own fill
  color: either give the container 4px clearance and keep the normal offset ring, or
  use a 2px inset outline in `--on-accent` / `--on-danger`. Inside `.code-surface` and
  `.log-surface`, the full dark token scope (Section 5.1) supplies `--focus-ring-color`
  `#F78A68` and all other dark tokens.
- Disabled: muted text/opacity, cursor not-allowed, 0.5 opacity, no hover movement.

### Fields and Selection

- Input/Select/Textarea: label above, helper below, error below in danger text; 40px
  height visual, 44px effective touch; 10px radius; `border-strong`; focus accent border
  plus solid focus outline. Placeholder text uses verified `--input-placeholder`
  (`#73665B` light / `#A99A8B` dark), never placeholder-only labels. Autofill follows
  Section 5.5.
- Checkbox, radio, switch: ember accent, 44px hit area, visible label.
- Segmented controls: 10px radius inside `--surface-muted` track; active uses raised
  surface, accent text, subtle shadow; min 44px hit area on coarse pointers. Filter
  chips have their own states defined under Panels, Badges, and Data Display.
- Date fields: native `date` / `datetime-local` inputs styled with Warm Relay field
  tokens and explicit `color-scheme: light` / `html.dark { color-scheme: dark }`; minimum
  44px height on mobile, fluid full-width grid; no truncated native text.
- Disabled options and select dropdowns follow theme `color-scheme`; option background
  uses raised surface in dark.

### Panels, Badges, and Data Display

- Panel: `--surface`, 1px `--border`, 16px radius, `--shadow-panel`; header uses
  `min-height: 56px` (wraps and grows under translation expansion) with title, count,
  actions; body padding 16-20px.
- Metric strip: flat cells separated by `--border-subtle`, no individual cards; values
  in Commit Mono or Geist display 22-28px, labels muted.
- Definition/key-value rows: label muted `xs`, value `sm` or Commit Mono `data`; no
  nested boxes.
- Data table: sticky header (`--surface-muted`), `data` 13px cells, rows `min-height:
  40-48px` (grow with wrapped translated text), hairline dividers, ember wash for
  hover/selected; logical start column sticky on horizontal scroll with `inset-inline-
  start: 0`, `max-width: min(14rem, 36vw)` and truncation; sticky disabled below 480px
  so scrolling columns keep room. Row selection uses `aria-selected`; sticky cells use
  inset focus outlines.
- Status pills and count badges: dot or icon plus sentence-case label. Pills use
  `--radius-pill` and **opaque** `--success-pill-bg`, `--warning-pill-bg`,
  `--danger-pill-bg`, or `--info-pill-bg` with matching status text, so placing a pill
  inside a hovered or selected row never stacks translucent washes; optional mono count
  (count badges use `--radius-compact`, 8px); 44px effective target if interactive.
  Never color-only.
- Metadata inside washes: any secondary/caption text inside an accent/status wash,
  selected row, or hovered row uses `--text-muted` or `--text`, never `--text-subtle`.
  Secondary buttons, checkboxes, switches, and inputs inside a hovered/selected row or
  callout wash switch their border from `--border-strong` to `--text-muted`; active
  accent/danger fills keep `--on-accent`/`--on-danger`.
- Filter chips are not placed inside table rows. States: default surface/muted; hover
  surface-hover; selected uses opaque `--accent-pill-bg` with accent text and border;
  disabled muted; count badge uses 8px radius, mono `data`. If a filter chip ever sits
  on a selected row, use an opaque pill background from Section 5.1.
- Progress bars: 6-8px track `--surface-muted`, fill semantic/accent, value text
  alongside.
- Tooltips: `--tooltip-bg`/`--tooltip-fg` with 1px `--tooltip-border`, `micro`/`xs`
  text, 8px radius, 240ms fade; portaled at `--z-tooltip`, hover and focus triggered,
  never the only source of essential information.

### Overlays, Menus, Feedback

- Side sheet/drawer (desktop): anchored to logical inline-end, width
  `clamp(360px, 32vw, 480px)`, height 100dvh, `--surface-raised`, border on logical
  inline-start, `--shadow-modal`, scrim `--overlay`, 240ms slide from inline-end (right
  in LTR, left in RTL). Focus trap, Escape close, restore focus.
- Mobile dialogs and menus become bottom sheets: full width, max-height 92dvh, 16px top
  radius, `inset-inline: 0`, safe-area padding.
- Centered modal: max widths 480/640/800px, 16px radius, `--surface-raised`,
  `--shadow-modal`, overlay scrim, header uses `min-height: 60px`, scrollable body,
  footer aligned to inline-end (right in LTR, left in RTL).
- Dropdown menus: 10px radius, raised surface, `--shadow-menu`, 40px items (44px touch),
  hover `--surface-hover`, checkmarks accent; portaled with `--z-popover` even when
  invoked inside a modal/drawer. Overlay stack, focus trap, outside-click, and Escape
  handling follow Section 5.4.
- Toasts: desktop positioned block-start/inline-end below the top bar (top-right in LTR,
  mirrored in RTL); mobile bottom-center above dock with logical margin; stack max 3;
  success/info auto-dismiss 4s, warning 8s, errors persist until dismissed; 44px dismiss
  button; raised surface, status icon, title/message, shadow. Container is
  `pointer-events: none`; each toast is `pointer-events: auto`. Error toasts stay
  clickable/dismissible above a modal scrim; modal-originated errors render inline in
  the modal. Toasts are not inserted into the focus trap.
- Destructive confirmation dialog: centered modal, 480px max, danger icon, explicit
  consequence copy, Cancel default focus and safe action, destructive confirm button
  using `--danger-fill`/`--on-danger`; require typing the target name only for
  destructive Shutdown/data deletion if existing contract requires it; Escape cancels.
- Copy button: 44px hit target, label uses Geist `sm` medium, `aria-label` includes what
  is copied; code/value content uses Commit Mono. On success label changes to "Copied"
  for 1600ms and an `aria-live="polite"` region announces "Copied to clipboard". No
  layout shift.

### Disclosure, Reordering, Pagination, and Long Lists

- Disclosure/accordion: native `<details>` or button with `aria-expanded` and
  `aria-controls`; 44px summary target, chevron rotates 180deg; summary can show status
  counts and error badges (Custom endpoints collapsed header shows total plus error and
  disabled counts; hidden failing endpoints are never silent).
- Reorderable lists (Combo members): drag handle plus always-visible Move up and Move
  down buttons (44px targets) and keyboard support (Space/Enter pick up/drop, Arrow
  keys move, Escape cancels); live region announces new position. Drag is an
  enhancement only, never the sole method (WCAG 2.5.7).
- Pagination/windowing: API-backed tables use Pagination with 44px controls, current
  page/total, and disabled boundaries. Long live streams (Console Log) use windowed
  rendering with a bounded visible tail (maximum 500 rows in DOM, "Load older" control);
  provider lanes filter before rendering; no UI-only truncation that hides error rows
  from filters.

### States, Skeletons, and Offline

- Loading skeletons are static low-contrast blocks matching final layout shape, no
  pulsing loop; optional single 180ms fade-in only. Wrapper has `role="status"` and
  `aria-busy="true"` with visually hidden loading text. Under reduced motion, no
  animation at all.
- Saving states disable the mutated action with inline text ("Saving...") and optional
  spinner only when `prefers-reduced-motion: no-preference`; prior value stays visible
  until success; failed save shows inline error and preserves input.
- Empty states: simple icon, one sentence explaining why empty, one real action.
- Load-failed states: explicit failure title/message and Retry button; never render
  zero-value data after a failed read.
- Partial states: label which scope loaded; never mislabel partial counts as totals.
- Service and offline banner: defined in Section 6.3; individual data surfaces may also
  show a compact cached-data note with Retry when the gateway returns. Browser-offline
  and gateway-unreachable copy are distinct.
- Null table cells use plain text `N/A` (monospace muted for numeric columns) and
  missing timestamps use `Not recorded`. Em dash and en dash are not used in UI copy;
  hyphen is reserved for CLI flags, negative numbers, and code syntax.

### Charts and Code

- Charts use `--chart-1..4` with distinct marker shapes and line styles per series
  (Section 5.1), `--border-subtle` gridlines, muted axis labels, no gradient fills, no
  decorative shadows. Tooltip values use Commit Mono.
- Code blocks and log/console surfaces are `.code-surface`/`.log-surface` containers:
  full dark-theme semantic token scope in both themes (Section 5.1), `--code-bg`/
  `--code-fg`, 10px radius (`--radius-control`), 13px Commit Mono (`data` token);
  inline `<code>` spans use 8px radius. Every focusable control inside them (Copy, Load
  older, filters, follow toggle) uses dark-scope tokens including the dark focus ring
  `#F78A68`. Copy button labels use Geist as specified above.

## 8. Route Inventory and Surface Contracts

### 8.1 Route Inventory

The app has 24 dashboard route patterns, 5 public/entry files, and a 404 boundary.
The canonical QA matrix uses 29 URLs: all 24 dashboard patterns with representative
dynamic fixtures, the 4 public routes, and the root redirect. An unmatched URL
(`/does-not-exist`) is tested separately as the 404 boundary and must return HTTP 404.

| Surface | Route pattern / canonical URL | Rail label / page h1 |
|---|---|---|
| Dashboard / Endpoint | `/dashboard`, `/dashboard/endpoint` | Endpoint & keys / Endpoint & API keys |
| Playground | `/dashboard/basic-chat` | Playground / Playground |
| CLI Tools | `/dashboard/cli-tools` | CLI Tools / Client setup |
| CLI Tool detail | `/dashboard/cli-tools/[toolId]` (QA: `/claude`) | CLI Tools / tool name |
| Combos | `/dashboard/combos` | Combos / Combos |
| Console Log | `/dashboard/console-log` | Console Log / Console Log |
| Media hub | `/dashboard/media-providers/web` | Media / Web providers |
| Media kind | `/dashboard/media-providers/[kind]` (QA: `tts`) | Media / kind label |
| Media provider detail | `/dashboard/media-providers/[kind]/[id]` (QA: `tts/elevenlabs`) | Media / provider name |
| Media combo detail | `/dashboard/media-providers/combo/[id]` (QA fixture: `Warm-Relay-Media-Combo`) | Media / combo name |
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
| Root redirect | `/` redirects to `/dashboard` | Asserts final URL and single h1 |
| Landing | `/landing` | Public |
| Login | `/login` | Public |
| Docs | `/docs` | Public |
| OAuth callback | `/callback` | Public |
| Not Found | `/not-found` and unknown URLs | 404 boundary |

`/dashboard` and `/dashboard/endpoint` render the same EndpointPageClient. Canonical
navigation links to `/dashboard`; both paths mark the Endpoint & keys rail item active.
No redirect is added.

QA fixture contract: the seeded fixture enables `enableTranslator` so
`/dashboard/translator` renders the full surface, includes a media combo named
`Warm-Relay-Media-Combo` (kind `webSearch`) whose returned id fills the dynamic media
combo URL, includes providers/connections with healthy and error rows, at least two
combos, endpoint keys, usage records, and quota entries. Fixtures never contain
credentials or em/en dash characters.

### 8.2 Surface Contracts

All surfaces use the Warm Relay shell and page header. Additional specifics:

- **Endpoint & API keys:** local gateway URL panel with copy button, health/security
  notice, Create key action. Key ledger table with name, masked value, scopes,
  usage/limit, status, actions. Preserve reveal confirm/rate-limit/no-store contracts.
- **Providers:** summary strip (providers, connections, ready/error counts), compact
  search/filter bar, single Add endpoint menu, provider lanes as panels with 56px
  connection rows. Pinned custom endpoints collapse above three rows, collapsed by
  default; collapsed summary shows total, error count, and disabled count with status
  pills. Provider detail and new provider pages reuse panel grammar and side sheets.
- **Combos:** route rows first with position index, model/connection chain, strategy
  pill, inline actions. Routing model explainer is a collapsed disclosure. Route member
  editor uses reorderable list with Move up/down buttons and keyboard support; preserve
  inline rename and save behavior. At 360px the member action cluster (drag, Move up,
  Move down, Remove) wraps to a second row below the provider/model selects so controls
  never squeeze the fields.
- **Usage:** flat metrics strip, labelled View/Range segmented groups and filter chips,
  fluid date grid, chart panel with truthful freshness label (never stale LIVE),
  Breakdown true empty state, dense tables with sticky logical first column and internal
  scroll.
- **Quota:** provider account cards with quota progress bars, used/limit, reset times,
  status pills, error-class filter chips; no invented limits.
- **CLI Tools and tool detail:** client setup wizard with detector state and clear next
  step; compact tool rows; detail code panels with copy actions; single guide link.
- **Media providers and combos:** hub grouped by media kind; provider detail example
  cards with 44px controls; combo pages reuse Combos grammar and resolve provider
  icons/aliases without missing-image placeholders.
- **Token Saver:** toggle/status panels, measured stats, compact explanation.
- **Console Log:** dark `.log-surface` container with the full dark token scope in both
  themes, sticky toolbar, level filter chips, follow toggle, windowed tail with Load
  older, copy/clear actions; 44px controls; no unbounded DOM.
- **Translator:** two-pane request/response console with warm frame and Commit Mono
  payloads; preserves enable-setting gating.
- **Proxy Pools:** pool panels with health counts, strict pool binding explanation,
  add/edit side sheet.
- **Skills:** capability list with install/source state and repository link.
- **MITM:** semantic warning/danger panels, setup steps, 44px actions.
- **PXPIPE:** compact pipeline status panel and truthful unavailable state.
- **Settings / Pricing Settings:** grouped settings panels, section navigation,
  password/security, language, theme, changelog anchor; pricing override table and
  readable cost guide; no nested cards.
- **Playground / Basic Chat:** split conversation and config panes, warm composer,
  Commit Mono model metadata, empty-state example prompts.
- **Not Found:** centered warm panel, 404 message, Dashboard link.
- **Shell and route error boundaries:** add `src/app/(dashboard)/error.js` and
  `src/app/global-error.js` (and public segment error where needed) using a full-page
  Warm Relay error panel with icon, concise message ("This section could not render."),
  Reset/Retry action (`reset()`), and Dashboard link when outside the dashboard. They
  catch uncaught layout/shell crashes. Inline `LoadFailedState` remains for data-read
  failures within a working shell. No separate 403 screen is added by this redesign.
  Because Next.js App Router's `global-error.js` replaces the root `<html>` and `<body>`,
  it bypasses the root layout: it must import `globals.css` (and the Geist/Commit Mono
  font CSS) itself and apply the persisted theme (`dark` class from localStorage/theme
  store or the same boot script logic) so its panel renders with full Warm Relay tokens
  in both themes, including dark scrollbars and focus rings.

### 8.3 Public Surfaces

- **`/landing`:** Warm Relay editorial marketing page.
  - Sticky warm nav, opaque, with brand link, Features, How it works, Docs, GitHub,
    primary Open dashboard.
  - Hero: copy column on the logical start (headline max 2 lines, subtext max 20 words)
    with two actions, and real product visual on the logical end (mirrored in RTL). The
    primary visual is a real captured screenshot of the new dashboard route console
    stored at `public/landing/route-console.png`, rendered with
    reserved width/height and `fetchpriority="high"`. AI generation may only create
    non-UI texture/backplate artwork; never fake UI or fake dashboards. If the real
    capture is unavailable, ship an actual live product component preview or a clearly
    marked placeholder and report it.
  - Capabilities: editorial numbered ledger/list with real product capabilities, not
    three equal cards.
  - Routing model: asymmetric panel explaining Fallback, Round robin, Fusion.
  - Quickstart: dark code panel with `npx krouter9` copy action and three real setup
    steps.
  - Closing CTA: Open dashboard and Read docs; warm footer with real links.
  - Copy must be truthful: no invented metrics, customers, badges, or "live" claims.
    Do not reuse legacy landing orange hex palette values or old animated assets.
- **`/login`:** centered warm auth panel max 480px on paper/charcoal canvas; brand
  mark, access state marker, single Secure access h1, password/OIDC/SAML modes, helper
  links, 44px controls.
- **`/docs`:** warm documentation layout: sticky header with brand, API Reference,
  Dashboard and OpenAPI YAML actions; three-column desktop with section nav, endpoint
  panels with dark code blocks and copy buttons, on-page note; mobile jump select;
  anchors offset for sticky header.
- **`/callback`:** centered warm status card for processing/success/manual states, one
  h1, icon state, clear next action, no raw console noise in UI.

## 9. Content, Copy, and State Truthfulness

- Voice: plain, specific, operator-literate. Short labels, concrete state messages,
  no dashboard marketing buzzwords.
- Copy rules:
  - no em dash (U+2014) or en dash (U+2013) characters in UI copy;
  - null table cells use `N/A`; missing timestamps use `Not recorded`;
  - no "One-Click", "seamless", "powerful", "unlock", "supercharge";
  - no unsupported security certifications, uptime, or performance numbers;
  - error messages name the failed read/action and next step;
  - success messages state what changed.
- Every data surface implements loading, empty, error, partial, saving, and offline
  behavior where applicable. Never replace failed reads with zero/empty views.
- Gateway health copy: Checking gateway, Gateway healthy, Gateway status stale,
  Gateway degraded, Gateway unreachable. Stale/unknown state is explicit; a cached
  healthy state never remains labeled current after polling stops or fails.
- Preserve truthful labels such as Client setup, Registered clients, Export OpenAPI
  YAML, and secret-masking confirmations unless an approved copy change names them.

## 10. Responsive, Internationalization, and Accessibility

- Required QA viewports: 360x640, 390x844, 414x896, 768x1024, 820x1180, 1024x1366,
  1280x800, 1440x900, 1920x1080, 1080x1080.
- Extra widths: 320, 480, 640, 1023, 1100, 1366, 1600, 2560 plus landscape phone
  heights 844x390 and 667x375.
- No horizontal page or main scroll overflow; no clipped interactive controls; sticky
  first logical column has max-width and turns off below 480px.
- Rail at 1024px+ collapses/expands; below 1024px mobile top bar and dock. Mobile sheet
  scrolls independently and respects safe-area insets. Short landscape hides dock.
- Touch targets: 44x44px under `pointer: coarse`/`any-pointer: coarse` and on all touch
  devices; visual 40px controls still expose 44px effective hit areas. QA checks
  coarse pointer at 1024x1366 (tablet) and 390x844. Adjacent controls keep at least 8px
  gap so hit boxes do not touch.
- Text-bearing boxes use `min-height`, never fixed `height`: offline/service banner,
  panel headers, table rows, buttons, and menu items grow when translated text wraps.
  At 360px the Combo member action cluster wraps below the provider/model fields.
  Hero `display` line-height is 1.1 with descender and diacritic clearance.
- Keyboard: logical tab order, visible solid accent focus outline, Escape closes the
  topmost overlay layer, menus restore focus, skip link reaches `#dashboard-main`, no
  single-key shortcuts. Reorderable lists have keyboard and button alternatives to drag.
- Focus not obscured (WCAG 2.4.11): scroll containers use `scroll-padding-top` and
  `scroll-padding-bottom` derived from measured shell chrome (Section 6.3), so focused
  elements are never hidden under sticky top bar, banner, or dock. Focus rings inside
  clipped containers prefer 4px padding clearance; non-filled controls may use inset
  outlines, and filled accent/danger buttons use an inset outline in `--on-accent` /
  `--on-danger` or normal offset rings with container clearance (Section 7).
- Semantics: one main landmark, one h1 per route, ordered headings, native buttons and
  links, icon-only controls have accessible names, `aria-current` on active nav,
  `aria-live` for copy/toasts/status/reorder.
- Contrast: WCAG 2.2 AA text and non-text contrast verified per Section 5.1; solid
  accent focus ring (code-scoped override in dark code surfaces); `--border-strong` on
  control boundaries meets 3:1 on every surface and hover state.
- Forced colors: Section 5.6 fallback. Motion honors `prefers-reduced-motion`;
  loading skeletons static; spinners become static text under reduced motion.
- Internationalization and RTL: all shell labels, nav labels, health states, and buttons
  tolerate a 40% string expansion (pseudo-locale QA). Use CSS logical properties
  (`margin-inline`, `padding-inline`, `inset-inline`, `border-inline-start`,
  `inset-inline-start`, `text-align: start/end`) everywhere; no physical left/right
  assumptions. Side sheets anchor inline-end, toasts align inline-end, modal footers
  align inline-end, and tables sticky-pin the logical first column. Horizontal
  directional icons (back/forward arrows, horizontal chevrons, horizontal reorder
  arrows) mirror under `[dir="rtl"]`. Vertical icons such as Move up/Move down reorder
  arrows, sort ascending/descending indicators, and top/bottom chevrons never flip.
  Non-directional glyphs stay unchanged. Rail/topbar labels truncate with ellipsis,
  full names in `title` and accessible name; mobile dock labels are single-line
  truncated with accessible names; health pill uses compact short labels at 320-420px.
  Language menu persists existing preference.

## 11. Implementation and Migration

- Back up and replace `DESIGN.md`; old spec archived in `_backup_files/`. Discard prior
  prototype changes and legacy Switchboard tokens; no visual compatibility layer is
  required.
- Replace old tokens in `src/app/globals.css` with Warm Relay semantic tokens and
  light/dark definitions. Remove old carbon/glacier tokens and legacy overrides.
- Add exact dependency `npm install @fontsource-variable/geist@5.3.1`; keep existing
  `@fontsource/commit-mono@5.3.0` and `material-symbols` for icons. Registry resolution
  was checked before implementation: `@fontsource-variable/geist@5.3.1` exists on npm
  and `@fontsource/commit-mono@5.3.0` is already installed. Import Geist in
  `src/app/layout.js`; remove Atkinson imports from active UI.
- Rebuild DashboardLayout, Sidebar, Header, mobile shell, shared primitives, and route
  surfaces against this specification. Keep existing route URLs, data hooks, and API
  behavior. No backend/schema/provider/auth changes.
- Update or replace tests that assert old Switchboard tokens/classes/colors. Add tests
  for Warm Relay tokens, contrast gate, shell navigation, rail collapse persistence,
  mobile sheet, centered gateway states (including stale), reorder accessibility, and
  page titles.
- Create the token contrast checker `scripts/verify-design-tokens.mjs` that resolves
  the declared tokens and asserts all Section 5.1 pairs (text, placeholder, status,
  opaque pill backgrounds, non-stacked washes, wash cross-pairs with `--text-muted`/
  `--text`, `--text-subtle` exclusion on washes, `--border-strong` only on plain
  surfaces, full dark-scope token pairs inside `.code-surface`/`.log-surface` on both
  `--code-bg` values, danger/accent fills, inset-on-fill focus rings, tooltip/code text)
  at their required ratios. It runs before build and in CI.
- Add shell error boundaries (`src/app/(dashboard)/error.js`, `src/app/global-error.js`)
  and the mobile wrap/default-height fixes during shell implementation.
- Landing asset: capture the real built dashboard to `public/landing/route-console.png`
  or use a real live component preview; never ship fake UI. Reserve dimensions and set
  `fetchpriority="high"`.

## 12. Verification Gates

Execution is sharded and scripted; no single monolithic manual pass.

1. **Token contrast:** `node scripts/verify-design-tokens.mjs` passes all asserted
   pairs and reports minimum ratios. Failure blocks build.
2. **Static:** ESLint and oxlint report no new errors; unit tests for shell, tokens,
   titles, navigation, and route contracts pass; regression comparator shows no new
   failures against baseline.
3. **Build:** run in the approved remote/CI build environment, never on constrained
   local hardware.
4. **DOM audit matrix:** script `scripts/qa/warm-relay-audit.mjs` runs 29 canonical URLs
   x 2 themes x 10 required viewports (580 loads) plus 29 URLs x 2 themes x 8 extra
   widths 320, 480, 640, 1023, 1100, 1366, 1600, 2560 (464 loads) = 1,044 loads total,
   sharded 4 workers by viewport. Assert: status 200/expected redirect, zero page/main
   horizontal overflow, exactly one visible h1, zero console/page errors (analytics
   noise filtered explicitly), no clipped controls, no gateway pill/action overlap,
   correct health states, zero failures in merged JSON. This main matrix runs default
   fine-pointer mode; coarse-pointer emulation is tested once in item 5.
   Em/en dash assertion covers rendered UI chrome only: source JSX string scan plus DOM
   text nodes outside `.code-surface`, `.log-surface`, user content, and upstream
   provider/model metadata; the seeded fixture is sanitized so the gating assertion
   cannot false-positive. A full-DOM em/en dash scan is reported separately as
   non-gating.
5. **Additional browser passes (both themes, separate commands, total 330 loads/checks):**
   - landscape phones: all 29 canonical URLs x 2 themes x 2 sizes (844x390, 667x375)
     = 116 loads;
   - coarse pointer: all 29 URLs x 2 themes at 1024x1366 = 58 loads (the single coarse
     pointer pass; not duplicated in item 4);
   - reduced motion: 7 representative routes x 2 themes x 2 viewports (1440x900,
     390x844) = 28 loads;
   - forced colors: same 7 routes x 2 themes x 2 viewports = 28 loads;
   - 404 boundary: unmatched URL `/does-not-exist` x 2 themes x 2 viewports (390x844,
     1440x900) = 4 loads; assert real HTTP 404 status, Not Found panel, and single h1;
   - pseudo-locale 40% string expansion: same 7 routes x 2 themes x 2 viewports = 28
     loads; assert no clipped labels/controls and no overflow;
   - RTL (`dir="rtl"`): same 7 routes x 2 themes x 2 viewports = 28 loads; assert
     mirrored rail/sheet/toast/modal alignment, logical sticky column, mirrored
     directional icons, no overflow or collision;
   - fault-injection health/offline matrix: 4 conditions (stale, degraded, unreachable,
     browser offline) x 2 representative routes (`/dashboard/usage`,
     `/dashboard/providers`) x 2 themes x 2 viewports (390x844, 1440x900) = 32 loads;
     mock `/api/health` and browser offline events; assert pill copy, sticky banner and
     Retry visibility, Retry triggering a check, scroll-padding update, no overflow;
   - error boundaries: `error.js` and `global-error.js` x 2 themes x 2 viewports
     (390x844, 1440x900) = 8 checks; force a render throw/mock route error and assert
     Warm Relay error panel, reset/Retry action, and Dashboard link.
6. **Seeded data:** browser QA uses a production-shaped seeded fixture defined in
   Section 8.1 (multiple providers, connections including error rows, combos including
   `Warm-Relay-Media-Combo`, keys, usage rows, quota entries, Translator enabled), not
   an empty database; snapshot sanitized fixtures under `tests/fixtures/` without
   credentials.
7. **Screenshots and visual diff:** 7 representative routes (`/dashboard`,
   `/dashboard/providers`, `/dashboard/usage`, `/dashboard/combos`, `/landing`,
   `/login`, `/docs`) x 2 themes x 10 viewports = 140 screenshots, plus 8 extreme-width
   captures (2 routes: landing and dashboard x 2 viewports: 320x568 and 2560x1440 x 2
   themes) = 148 per run. Script `scripts/qa/warm-relay-visual-diff.mjs`; baselines live in
   `tests/visual/baselines/warm-relay/<theme>/<viewport>/<route>.png`; run output goes
   to `labs/ui-redesign/evidence/<run-id>/`. Diff with Playwright screenshots and
   pixelmatch: per-pixel color threshold 0.15, fail above 0.30% changed pixels per
   image (mask dynamic version strings only). Baseline updates require review.
8. **Visual review:** image-capable vision review or human review of baseline
   screenshots against this specification; source-only inspection cannot pass.
9. **Delivery review:** execute the concrete checklist in
   `labs/ui-redesign/WARM-RELAY-QA.md` (token contrast script, DOM audit, screenshot
   diff, axe accessibility scan, forced-colors, reduced-motion, pseudo-locale and RTL
   passes, health-fault matrix, error-boundary checks, keyboard walk) and record
   PASS/FAIL with command evidence for each line, plus independent non-author
   code/design audit. Both must be CLEAR before merge or deployment. Production
   deployment requires explicit owner approval; no deployment is implied by this
   design document.
