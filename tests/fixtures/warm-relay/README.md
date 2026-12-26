# Warm Relay QA fixture snapshot

`fixture.json` is the sanitized, deterministic snapshot of
`WARM_RELAY_FIXTURE` from `scripts/qa/seed-warm-relay-fixture.mjs`.

- Every name is unique and stable for idempotent API seeding.
- Combos use API-safe names (`Warm-Relay-Media-Combo`, `Warm-Relay-QA-Combo`,
  `Warm-Relay-QA-Backup`); the combo API rejects spaces in names.
- All API keys are placeholders and all custom endpoints use the reserved
  `.invalid` hostname. No credential or production URL is present.
- `assertFixtureClean` validates strings against secret patterns and blocks
  en/em dashes before seeding or snapshot use.
- Synthetic SQLite usage rows and request details are generated relative to
  seed time; repeated runs skip rewriting once the marker rows exist so
  timestamps remain stable for visual regression runs.
