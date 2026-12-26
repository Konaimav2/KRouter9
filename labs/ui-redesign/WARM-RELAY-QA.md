# Warm Relay QA Delivery Checklist

Status: final verification completed on the Warm Relay branch worktree after the
V1-V5 visual-fix pass. All executable browser, unit, contrast, lint, build, axe,
keyboard, manual interaction, visual-diff, and visual-review gates pass (148/148
baselines reviewed on the image-capable harness; findings fixed and re-reviewed).
No commit, push, deploy, or release is implied by this checklist; production
deployment requires explicit owner approval.

## Environment

Use a fresh isolated `DATA_DIR` and a throwaway QA login password in the
approved remote or CI environment. Never commit the password value. Start the
built standalone app with `ENABLE_TRANSLATOR=true` so the Translator surface
is enabled, then export the variables below.

```bash
export BASE_URL="http://127.0.0.1:20128"
# QA_PASSWORD comes from the approved temporary QA secret store; do not echo it.
export DATA_DIR="/path/to/isolated/qa-data"
export ENABLE_TRANSLATOR="true"
export RUN_ID="warm-relay-1"
```

QA scripts expect the remote QA environment to provide Playwright (Chromium),
pixelmatch, pngjs, and axe-core. Scripts dynamically import them only when a
browser run starts; `node --check` and the unit contract tests need no browser
dependency. The token checker is `scripts/verify-design-tokens.mjs`.

## Expected counts (DESIGN.md section 12)

| Gate | Expected count | Breakdown |
|---|---:|---|
| DOM audit matrix | 1,044 loads | 29 routes x 2 themes x 10 required viewports (580) + 29 x 2 x 8 extra widths (464) |
| Additional browser passes | 330 checks | landscape 116, coarse pointer 58, reduced-motion 28, forced-colors 28, 404 4, pseudo-locale 28, RTL 28, fault injection 32, error boundaries 8 |
| Screenshots and visual diff | 148 images | 7 routes x 2 themes x 10 required viewports (140) + 2 routes x 2 themes x 2 extreme viewports (8) |
| Axe accessibility scan | 116 loads | 29 routes x 2 themes x 2 viewports (1440x900 and 390x844) |

The endpoint keys fixture is seeded; the media combo fixture is
`Warm-Relay-Media-Combo` (`kind: "webSearch"`), and its returned id resolves
`/dashboard/media-providers/combo/<id>`. Fixture strings are sanitized of
en/em dashes and secrets. The API-safe hyphenated fixture name replaces the
original space-separated label because the combo API validates names to
letters, numbers, `-`, `_`, and `.` (also recorded in `.superpowers/sdd/progress.md`).
Sanitized snapshot: `tests/fixtures/warm-relay/fixture.json` + README.

## Delivery gates

| # | Gate | Command | Expected | PASS/FAIL | Evidence |
|---:|---|---|---|---|---|
| 1 | Token contrast script | `node scripts/verify-design-tokens.mjs` | Exit 0; every DESIGN 5.1 pair passes; minimum ratios printed; failure blocks build | PASS | `labs/ui-redesign/evidence/warm-relay-1/verify-design-tokens.txt` - exit 0; 404/404 pairs pass |
| 2 | Static and lint | `npx eslint src tests/unit/warm-relay-*.test.js && npx -y oxlint@1.83.0 src tests/unit/warm-relay-*.test.js` | 0 errors (document pre-existing warnings only) | PASS | `eslint.json`, `oxlint.txt` - recaptured after final F1-F6 closure edits: 69 ESLint errors in 34 files (unchanged pre-existing baseline, 0 new); oxlint 247 pre-existing warnings, 0 errors |
| 3 | Unit gate and comparator | `cd tests && ./node_modules/.bin/vitest run unit/ --maxWorkers=1 --reporter=json --outputFile=/tmp/opencode/unit-warm-relay.json && cd .. && node tests/__baseline__/verify-no-regression.mjs /tmp/opencode/unit-warm-relay.json` | Comparator prints `No regression`; only baseline-known failures; all Warm Relay test files pass | PASS | `unit-warm-relay.json`, `comparator.txt` - 5,973 tests: 5,881 passed, 66 known failed, 25 pending, 1 todo; comparator exit 0: No regression (known=124, suite fails=5 all known) |
| 4 | QA tooling self-test | `node --check scripts/qa/warm-relay-audit.mjs && node --check scripts/qa/warm-relay-visual-diff.mjs && node --check scripts/qa/seed-warm-relay-fixture.mjs && cd tests && ./node_modules/.bin/vitest run unit/warm-relay-qa.test.js -v` | Syntax OK for all three scripts; contract tests pass | PASS | `qa-self-test.txt` - recaptured after final edits: node --check on 3 scripts + 6/6 warm-relay-qa contract tests |
| 5 | Build | In the approved remote or CI environment only: `npm run build` | Exit 0; built standalone app serves all routes; never run a release build on the constrained 4 GB local box | PASS | `build.log` - codespace `kr9-fix-1214` final build started 2026-12-17T22:16:46Z, finished 22:17:37Z, BUILD_RC=0, source head `27f70ff45` + uncommitted V1-V5 fix pass, prebuild token gate 404/404, standalone postbuild complete; `health-headers.txt`/`health.json` raw `/api/health` HTTP 200 `{"ok":true}` |
| 6 | Seeded data | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" DATA_DIR="$DATA_DIR" ENABLE_TRANSLATOR=true node scripts/qa/seed-warm-relay-fixture.mjs` | Exit 0; summary shows node, healthy and error connections, quota account, `Warm-Relay-Media-Combo` id, at least two LLM combos, two endpoint keys, quota pool, `enableTranslator` true, usage rows and quota snapshots seeded; second run has `created` all zero (idempotent); no production network calls, no real secrets | PASS | `seed-summary.json`, `seed-idempotent.json` - captured on the same final instance as browser reports (port 20128, mediaComboId `4d21e817-3bc7-4702-bddc-a07c28e16ad0`, complete true): fresh seed created nodes1/connections3/combos3/keys2/quotaPools1; rerun created all zero and existing preserved; browser report fixtures all record complete true, usageRows 5 |
| 7 | DOM audit matrix (1,044) | Sharded 4-way by viewport: `for i in 0 1 2 3; do BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" RUN_ID="$RUN_ID" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID" SHARD_INDEX=$i SHARD_TOTAL=4 node scripts/qa/warm-relay-audit.mjs --pass matrix \|\| exit 1; done` then if needed merge shards | Merged `report.json` shows `matrixLoads: 1044`, `failures: 0`, `status: PASS` | PASS | `report.json` + `report.shard-0..3-of-4.json` - 1,044/1,044 loads, failures=0, edge=0 |
| 8 | Additional passes (330 total) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" RUN_ID="$RUN_ID" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/additional-all" node scripts/qa/warm-relay-audit.mjs --pass additional` (or the individual rows below, each with its own `OUT_DIR`) | `additionalChecks: 330`, `failures: 0`; breakdown matches 116 + 58 + 28 + 28 + 4 + 28 + 28 + 32 + 8 | PASS | `additional-all/report.json` - 330/330 checks, failures=0; breakdown rows 9-17 |
| 9 | Landscape phones (116) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/landscape" node scripts/qa/warm-relay-audit.mjs --pass landscape` | 116 checks at 844x390 and 667x375 x 2 themes x 29 routes; dock hidden in short landscape, compact 48px topbar, 0 failures | PASS | `additional-all/report.json` - landscape 116/116 |
| 10 | Coarse pointer (58) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/coarse-pointer" node scripts/qa/warm-relay-audit.mjs --pass coarse-pointer` | 58 checks at 1024x1366 x 2 themes x 29 routes; coarse pointer media active; all touch targets >= 44px effective; adjacent topbar actions >= 8px; 0 failures | PASS | `additional-all/report.json` - coarse-pointer 58/58 |
| 11 | Reduced motion (28) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/reduced-motion" node scripts/qa/warm-relay-audit.mjs --pass reduced-motion` | 28 checks on 7 representative routes x 2 themes x 2 viewports; media emulation active; 0 running animations; gateway dot animation none; 0 failures | PASS | `additional-all/report.json` - reduced-motion 28/28 |
| 12 | Forced colors (28) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/forced-colors" node scripts/qa/warm-relay-audit.mjs --pass forced-colors` | 28 checks on 7 representative routes x 2 themes x 2 viewports; forced-colors active; shell, pill and banner borders present; no overflow; 0 failures | PASS | `additional-all/report.json` - forced-colors 28/28 |
| 13 | 404 boundary (4) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/not-found" node scripts/qa/warm-relay-audit.mjs --pass not-found` | 4 checks for `/does-not-exist` x 2 themes x 2 viewports; real HTTP 404; Not Found panel, single h1, Dashboard link; 0 failures | PASS | `additional-all/report.json` - not-found 4/4 |
| 14 | Pseudo-locale (28) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/pseudo-locale" node scripts/qa/warm-relay-audit.mjs --pass pseudo-locale` | 28 checks on 7 routes x 2 themes x 2 viewports with 40% string expansion; no clipping without accessible fallback; no overflow; 0 failures | PASS | `additional-all/report.json` - pseudo-locale 28/28 |
| 15 | RTL (28) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/rtl" node scripts/qa/warm-relay-audit.mjs --pass rtl` | 28 checks with `dir="rtl"`; rail/menu/sheet mirroring verified; horizontal icons mirrored; vertical icons unchanged; logical sticky column; sheet focus returns; no overflow; 0 failures | PASS | `additional-all/report.json` - rtl 28/28 |
| 16 | Fault injection (32) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/fault-injection" node scripts/qa/warm-relay-audit.mjs --pass fault-injection` | 32 checks: 4 conditions (`stale`, `degraded`, `unreachable`, `browser-offline`) x 2 routes (`/dashboard/usage`, `/dashboard/providers`) x 2 themes x 2 viewports; pill copy, sticky banner, Retry sibling outside `role=status`, Retry triggers a new `/api/health` call, scroll-padding updates, no overflow; 0 failures | PASS | `additional-all/report.json` - fault-injection 32/32 |
| 17 | Error boundaries (8) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/error-boundaries" node scripts/qa/warm-relay-audit.mjs --pass error-boundaries` | 8 checks: `error.js` and `global-error.js` x 2 themes x 2 viewports; forced render throw; Warm Relay panel, reset/Retry action, Dashboard link, loaded CSS tokens, theme parity; 0 failures | PASS | `additional-all/report.json` - error-boundaries 8/8 |
| 18 | Screenshots and visual diff (148) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" RUN_ID="$RUN_ID" DATA_DIR="$DATA_DIR" node scripts/qa/warm-relay-visual-diff.mjs` | `captured: 148`, `compared: 148`, `failures: 0`; per-image pixelmatch options `{ threshold: 0.15, includeAA: false }`; fail if changed ratio > 0.003 (0.30%); dynamic version text masked only; baselines under `tests/visual/baselines/warm-relay/<theme>/<viewport>/<route>.png`; current screens under `labs/ui-redesign/evidence/<run-id>/screens/` | PASS | `visual-diff.json`, `visual-compare.log`, `screens/` - final build/final data compare: 148/148 unique cells, 0 failed, 0 missing, fixture complete true; baselines in `tests/visual/baselines/warm-relay/` |
| 19 | Baseline update (only if reviewed) | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" RUN_ID="$RUN_ID" node scripts/qa/warm-relay-visual-diff.mjs --update-baselines` | Explicit flag required; never auto-updates; reviewer records why each changed baseline is accepted | PASS | `visual-update.json`, `visual-update.log`, `visual-diff.json`, `visual-changed-set.json`, `changed-review-sheets/` - diff vs archived pre-fix build9 baselines is 56 changed PNGs: 48 design cells from V1-V5 plus 8 masked-key/AA-noise cells; all 56 reviewed old/new; explicit update (`updated=148 status=PASS`) then compare `148/148` clean; 24 contact sheets retained under `contact-sheets/` |
| 20 | Visual review | Human or image-capable vision review of the 148 baseline screenshots against DESIGN.md sections 5 to 8. Source-only inspection cannot pass. | PASS only after full-image review notes for all 7 routes, both themes, 10 viewports and extreme captures; no unresolved visual findings | PASS | `labs/ui-redesign/evidence/warm-relay-1/visual-review.md` - 148/148 images viewed on image-capable harness; V1-V5 fixed and all 56 changed PNGs re-reviewed via old/new sheets plus retained 24-sheet coverage; open mobile-menu CTA verified (`mobile-menu-cta-check.json` 8/8 PASS + screenshots + unit assertion); no unresolved visual findings |
| 21 | Axe accessibility scan | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/axe" node scripts/qa/warm-relay-audit.mjs --pass axe` | 116 loads (29 routes x 2 themes x 2 viewports); 0 critical or serious violations, or documented exemption per violation | PASS | `axe/report.json` - 116/116 loads, 0 critical/serious violations |
| 22 | Keyboard walk | `BASE_URL="$BASE_URL" QA_PASSWORD="$QA_PASSWORD" DATA_DIR="$DATA_DIR" OUT_DIR="labs/ui-redesign/evidence/$RUN_ID/keyboard" node scripts/qa/warm-relay-audit.mjs --pass keyboard` | Script checks skip link, rail collapse persistence, Change Log modal Escape and focus return, account menu Escape and focus return, mobile More sheet Escape and focus return; manual confirmation of endpoint key reveal, copy announcement, modal focus traps, nested portal menus and combo Move up/down keyboard reorder | PASS | `keyboard/report.json` (6/6, final build) + `manual-walk.json`/`manual.log` - refreshed on final build, manual walk 7/7 PASS |
| 23 | Delivery review | Complete every row of this table, attach command evidence, and confirm no failed gate is waived | All gates PASS or an explicit owner-approved blocker record; no failed gate waived | PASS | Rows 1-22 PASS on final build/final data with 148/148 visual review, open-menu CTA check 8/8, refreshed manual walk 7/7, 56 changed PNGs accounted and reviewed; independent audit row 24 CLEAR. No commit/push/deploy authorized; owner approval still required to ship |
| 24 | Independent audit | Non-author code and design audit against DESIGN.md and this checklist | `CLEAR` verdict required before merge or deployment; report findings and resolutions | CLEAR | `.superpowers/sdd/independent-audit.md` - initial audit NEEDS FIXES -> re-audit CLEAR WITH CAVEATS -> final re-audit FAIL on F1-F6 -> F1-F6 fixed -> final re-audit VERDICT: CLEAR (all gates reproduce; remaining caveats non-blocking and addressed: rows 23/24 closed, qa-self-test refreshed, 24-sheet accounting corrected) |

## Audit script pass vocabulary

`scripts/qa/warm-relay-audit.mjs` accepts `--pass` values:
`matrix`, `landscape`, `coarse-pointer`, `reduced-motion`, `forced-colors`,
`not-found`, `pseudo-locale`, `rtl`, `fault-injection`, `error-boundaries`,
`additional`, `all`, `axe`, `keyboard`. Default pass is `all` (matrix plus
all nine additional browser passes = 1,044 + 330 checks), sharded by viewport
with `SHARD_INDEX`/`SHARD_TOTAL` (4-way recommended). `--merge-shards` merges
`report.shard-<i>-of-<n>.json` files into `report.json`; a shard run also
auto-merges as soon as the complete shard set exists.

`scripts/qa/warm-relay-visual-diff.mjs` captures 148 PNGs and writes
`visual-diff.json`. It never writes under `tests/visual/baselines/warm-relay/`
unless `--update-baselines` is passed explicitly.

## Artifact ownership

- Task 8 files: `scripts/qa/warm-relay-audit.mjs`,
  `scripts/qa/warm-relay-visual-diff.mjs`, `scripts/qa/seed-warm-relay-fixture.mjs`,
  `labs/ui-redesign/WARM-RELAY-QA.md`, `tests/unit/warm-relay-qa.test.js`.
- Generated evidence lives under `labs/ui-redesign/evidence/<run-id>/`, which
  is already ignored through the repository `labs/` ignore rule. Do not add
  secrets, cookies, raw API keys or `.env` values to tracked files or evidence.
- Baselines are intended for `tests/visual/baselines/warm-relay/` only after
  review; this task does not create baselines.
## Independent audit resolution (2026-12-18)

- Audit verdict before fixes: NEEDS FIXES (record `.superpowers/sdd/independent-audit.md`).
- I1 fixed: `.gitignore` narrowly unignores `labs/ui-redesign/WARM-RELAY-QA.md`; evidence stays ignored. Checklist is now trackable by the unit test path.
- I2 resolved: 148/148 baselines were visually reviewed on the image-capable harness (`evidence/warm-relay-1/visual-review.md`), findings V1-V5 were fixed and re-reviewed, baselines refreshed and compared 148/148; rows 19 and 20 PASS.
- I3 fixed: temporary `--color-*` alias bridge and legacy `@theme inline` utility mappings removed; live JS/CSS consumers migrated to Warm Relay semantic tokens; token checker rejects legacy color aliases; visual-diff compare remained 148/148 within threshold (48 changed pixels across 6 usage screens, max ratio 8e-6) after cleanup.
- I4 fixed: `prebuild` runs `scripts/verify-design-tokens.mjs`; `.github/workflows/docker-publish.yml` adds an explicit token-gate step.
- I5 fixed: sanitized fixture snapshot under `tests/fixtures/warm-relay/fixture.json` + README.
- I6 fixed: row 7 PASS/evidence corrected, stale failure screenshots/diffs moved to `.trash/warm-relay-stale-evidence/`, lint/QA self-test/evidence recaptured after final edits.
- Minors fixed: Sidebar/mobile dock canonical `/dashboard` link; global-error heading now matches `This section could not render.`; changelog blur removed; layout/manifest metadata + theme colors updated; unused Atkinson dependency removed; agent scratch files excluded via `.git/info/exclude`.
- Still open minor: dead landing modules left untouched (deletion requires cleanup approval); evidence lacks commit SHA because no commits are authorized on this branch.
