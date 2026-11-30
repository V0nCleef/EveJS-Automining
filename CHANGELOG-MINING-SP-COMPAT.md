## 1.2.32-miningsp.3 — Performance optimization (2026-11-22)

## 1.2.32-miningsp.13

- Added Launcher configuration for the RAM save interval and optional batching of routine preference edits.
- Moved fleet roster saves off the simulation tick, indexed roster lookups, and skipped unchanged preset writes.
- Restored dirty-state retries after transient save failures, reused atomic snapshot saves, and drained all three stores on clean Game shutdown.


## 1.2.32-miningsp.12

- Idle movement no longer triggers preference saves through transport cleanup.
- Skipped unchanged settings and compacted redundant default-only pilot records.
- Applied Launcher profiles in a single save and flushed pending preferences on clean Game shutdown.

- **Includes 1.2.32-miningsp.2 client-enrollment fix:** auto-enrollment remains disabled for the unofficial manual package; normal client script delivery is retained.
- Preserves the exact Mining SP 1.0.0 laser-hook compatibility check.
- Avoids allocating filtered candidate arrays during recursive target planning.
- Skips activity observation for sessions without character state; prevents repeated exception/logging on game ticks.
- No changes to Python client scripts, source hash allowlists, combat, mining yields, crystals, hauling, fleet orders, or saved settings.

## 1.2.32-miningsp.2 — 2026-11-22

- Fix `Client preparation enrollment requires a completed install and declared lifecycle capabilities` during AutoMining installation.
- Do not request optional automatic cross-server client preparation enrollment in an unofficial manual-only release without stable GitHub update metadata.
- Keep normal install, verify, recover, client-script delivery, profile preparation, disable/remove, Mining SP coexistence, and Windows-native support.
- Add enrollment-contract regression checks and isolated archive lifecycle verification.
- No world/database/player data migrations.

# Unofficial compatibility build changelog

## 1.2.32-miningsp.1 — 2026-11-22

- Accept the exact EVEJS Mining SP Rewards 1.0.0 laser-award insertion on the
  EVEJS native 261115.2 mining runtime, verified by strict SHA-256 matching.
- Verify stripping the insertion yields an already reviewed native baseline.
- Preserve all other original hash-check behavior; fail closed for unknown
  edits, altered payouts, or additional mutations.
- Leave the existing AutoMining bridge and Mining SP runtime untouched.
- Include coexistence regression tests for CRLF/LF, uninstall and mutations.
- Manual local package update only; do not impersonate an upstream release.
## 1.2.32-miningsp.11

- Defer native mining-state initialization until surveying or listing an asteroid that the pilot can interact with locally. Empty grids skip the work.
- Retain the Mining SP hook signature and native target, cargo, and resource checks.
