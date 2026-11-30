# AutoMining 1.2.32-miningsp.14 — EVEJS 261125.3 audit

## Changes
- Verified the native mining runtime against the supplied 261125.3 source (LF and CRLF); retain native cargo receipt handling and append only the existing AutoMining bridge. Unknown changes fail closed. Accept the exact reviewed Mining SP v1.0.5 laser hook (identical to the previous reviewed hook). Extend the mission adapter version gate to the reviewed native release.
- Avoid repeated initialization failures every scene tick: retry after five simulated seconds and rate-limit repeated controller exception logs to 60 simulated seconds per session. Catch cleanup exceptions separately. Skip sessions without characters.
- Avoid registering and resolving character names for HUD-unready pilots; retain existing remembered records. Keep required fleet reconciliation every two simulated seconds.
- Bound static type metadata cache to 8192 entries; preserve the previous module loader chain; skip redundant target resolution for known exports. Use weak fleet statistics keys and avoid duplicate ore sorting.
- Enforce routine dirty checkpoint interval of 60–600 seconds, default 60. Enable batching by default (explicit user opt-out retained). Avoid no-op writes even when a pilot has a pending change. No repeating disk-write timer: dirty stores schedule one-shot checkpoints. The interval is measured from the first dirty change, not individually per mutation. Later changes can be included in that checkpoint.
- Keep immediate safety checkpoints (start/stop, interrupted trips, jetcan tracking, manual presets, statistics resets) and graceful shutdown flushing. These can also flush pending routine changes early. Native SQLite, inventory and log writes are not governed by this setting. A forced stop can lose the pending window. Snapshot serialization and atomic writes remain synchronous; live flush latency is unmeasured.

## Loop audit
No standalone server busy loop or setInterval was identified. The mod runs on native scene ticks; active job processing, fleet reconciliation, bounded departure wait/retry loops with sleeps, and periodic client HUD and job heartbeats are intentional. Do not remove these blindly. Client behavior and live scene-tick latency require Windows validation.

## Verification
Node v22.16.0 on Linux, against supplied EVEJS 261125.3 source. Selected regression suite: 643 tests, 639 passed, zero failed, four skipped (historical codec fixtures unavailable). Excluded historical/vendor-dependent suites: compat-261018, compat-261028, compat-261108, compat-261115, login-261115, mining-compatibility, login-linux-transport, login-mod-coexistence, login-reported-loadout. The new source tests exercise native mining cargo receipts, duplicate handling, target and grid isolation, handshake and chat; source-level composition checks cover supplied Mining SP 1.0.5, SoloProgressionBalance 0.4.11 and MoonOreAnomalies 0.5.11. These are not simultaneous live gameplay tests. No GitHub CI/CD was run.

See tests/TEST-RESULTS-261125.txt for TAP and tests/BENCHMARK-261125.json for raw five-run measurements. To repeat the benchmark, set AUTOMINING_ORIGINAL_ROOT to the original extracted mod directory and run `node tests/benchmark-261125.cjs`. Source-based tests require AUTOMINING_NATIVE_ROOT pointing to the extracted native EVEJS release, and cross-mod tests require the source roots specified in their test file. The launcher normally renames loader.js.disabled to loader.js; test execution may require a temporary copy. Remove the temporary loader before packaging.

Synthetic workload (10,000 HUD-unready fleet ticks + 10,000 deliberately failing controller ticks; median CPU time of five runs): 311.198 ms -> 6.709 ms. Identity reads 501 -> 0, initialization attempts 10,000 -> 200, error log calls 10,000 -> 17. An additional 10,000 unchanged preference saves were tested separately for write counts: early snapshot writes 1 -> 0, total with explicit final flush 1 -> 1. This is a targeted failure-path benchmark, not a whole-server CPU estimate or physical SSD throughput measurement.

## Deployment limits
Windows Node 26, real client login, sustained active mining, docking/hauling, PvE, simultaneous runtime interactions with all other mods, and actual SSD/event-loop performance have not been verified. Keep a backup of `_local/automining`, enable only one AutoMining version, and confirm routine batching is enabled. Check the Game log for unsupported source hashes instead of bypassing the guard. Preserve native durability rules; no global EVEJS write-delay change was made.

JavaScript syntax checks: 157/157 passed, including the disabled loader source.
