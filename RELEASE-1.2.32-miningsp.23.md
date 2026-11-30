# AutoMining 1.2.32-miningsp.23 — reliability and performance

Baseline: exact .22 Sustained Propulsion archive, EVEJS 261126.2. This is a partial implementation of the proposed roadmap, not the entire roadmap. Existing native support and manifest compatibility declarations are inherited, not newly certified.

## Changes
- Retain repeating native AB/MWD cycles. When valid capacitor data exists, pause owned propulsion at 25% and resume at 45% by default. Native module costs, cycle timing and manual control remain authoritative. Missing capacitor telemetry does not invent a percentage.
- Renew the six-attempt budget on measurable forward progress or recovery above the capacitor threshold. Stationary failures remain bounded; manual stops remain authoritative. Retry a stuck mod-owned mining follow no more than twice without new progress, after 30 seconds each. No automatic warp or manual course override.
- Expose reserve (0 disables), resume, restart margin, recovery, stuck recovery and empty-belt revisit interval in Launcher, stored in `config/automining-server.json`. Restart Game to apply. These settings are server-wide; the existing per-pilot propulsion selection is retained. Reserve/resume are validated and separated by at least five percentage points.
- Retain failed native tank stop ownership and retry at five-second intervals while the session remains available; never deactivate an unrelated effect.
- Avoid sorting all asteroid candidates and avoid scanning incompatible candidates when a valid focus is retained; preserve existing priority and manual steering semantics.
- Idle HUD refresh: 10 seconds instead of 2.5 seconds; active jobs and statistics page remain at 2.5 seconds. This is an expected 75% reduction in idle HUD poll frequency, not a measured full-server CPU improvement.
- Preserve existing save interval (default 60 seconds, 60–600 configurable), safety checkpoints, shutdown flush and all native persistence; no additional routine disk writes, worker threads or timers.

## Validation on Linux Node 22.16.0 / Python 3.13
Full JS suite: 597 passed, 23 failed due to missing native source/fixtures, 6 skipped. Exact .22 baseline: 593 passed, same 23 failing test names and 6 skipped. Four new tests pass. Python discovery: 174 checks, 152 passed, 21 errors and 1 skipped, identical failing names on baseline; missing native login marshal and launcher menu fixture inputs. No Windows native, actual client, server profiling or CI/CD. See logs and JSON benchmarks in tests/.

Synthetic benchmark: 300 plans, 5,000 asteroids, three modules, five alternating runs median. Focused CPU 603.340 to 12.127 ms; unfocused 601.571 to 39.873 ms (best asteroid first in input). Both workloads issued identical follow orders; compatibility checks 4,500,300 to 1,200. Heap growth samples are allocation/GC-dependent; focused lower, unfocused higher, so no claim of lower retained RAM. Existing buffered-write benchmark: 10,000 unchanged preference saves, zero early writes, one checkpoint, same as .22. Real-world results depend on fitting, grid, server and hardware.

## Still pending
Multi-system route/mission acceptance, station ammo/drone/crystal/booster resupply and repair, resistance-aware combat and NPC priority, drone damage recall, new anomaly classification/cache/respawn and security modes, shared asteroid index expansion and fleet allocation changes, asynchronous snapshot writes and staggered checkpoints, further scheduler and memory expiry, HUD deltas, profiling, session limits, global pause, ship-specific profile changes, pre-flight, dashboard and restart recovery. Existing partial features remain unchanged. These need native API validation, ownership checks, and integration tests. Do not interpret this release as implementing these items.

## Installation
Finish active trips, stop Game and Market, back up mod configuration and state, replace .22 via Launcher Add ZIP, enable and restart. Verify settings under Travel reliability. If issues occur, stop Game and restore .22 using your backup. Native EVEJS 261126.2 source and Windows client are needed to qualify live operation.
