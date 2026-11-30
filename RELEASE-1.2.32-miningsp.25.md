# AutoMining 1.2.32-miningsp.25 — Overnight reliability preview

Based on the supplied .24 Windows package for EVEJS 261126.2. This is a test release, not a native server qualification.

## Changes
- Native repeating mining cycles remain unchanged. Manual successful Dogma deactivation of a fitted mining module now pauses that module for the current ship/session, without stopping the other miners. Start / Resume clears the pause. Manual pause is not persisted across reconnect/restart and is cleared when changing ships. Server-wide opt-out restores the old automatic reactivation behavior.
- Rejected mining activation requests back off from 2 to 4, 8, 16 and at most 30 seconds (configurable cap 5–30 seconds). These are minimum retry intervals; existing scheduler/idle checks can extend the actual delay. Valid reserved target locks are retained, fitting snapshots are reused for up to five seconds during retries, and other working lasers continue. Successful activation, explicit Resume, target resets or ship/scene changes clear retry bookkeeping. Invalid targets/holds still take normal native cleanup paths.
- After Stop, retry refused mining deactivations at most once per two-second cleanup interval in the same ship/scene, not during warp or docking. An accepted deferred stop is not reissued; after it ends, remove only unused automation-owned locks. Never stop a replacement effect by item ID alone. Native stop/refusal remains authoritative.
- Skip ore name normalization when the filter is empty. All manual-paused laser-only jobs avoid unnecessary belt scans. Existing split-target planning, fleet claims, mining drone assignment, ore filters, crystals, compression, unloading, travel, propulsion, safety controls, Mining SP compatibility checks and client files are retained, not rewritten.
- No new periodic workers, timers, files, database writes or persisted schema fields. The existing preference/statistics buffered write policy (60-second default, configurable 60–600 seconds) is unchanged. Native persistence remains unchanged.

## Launcher settings (Game restart required)
Under Mining reliability:
- Respect manual mining laser deactivation: on by default.
- Maximum mining activation retry cooldown (seconds): 30 by default; 5–30 allowed.

These are the existing server JSON configuration file `config/automining-server.json` keys `respectManualMiningStop` and `miningRetryMaxSeconds`. Keep existing keys; do not replace the entire file.

## Validation
Node v22.16.0. Fresh baseline .24: 599 pass, 24 fail, 6 skip (629). Updated .25: 608 pass, 23 fail, 6 skip (637). Eight new tests passed; stale client-preparation manifest version assertion was corrected. The remaining failures are the same native-fixture-dependent cases as the baseline; no full native EVEJS source or Windows host was available. Focused automining and industrial controller tests: 105 pass, 0 fail. No CI/CD.

`tests/BENCHMARK-OVERNIGHT-25.json` contains the measured synthetic results. 20 pilots, 3 modules, 30 simulated minutes, median of five runs: healthy 1,800 completed cycles on both builds; CPU 181.029 vs 202.876 ms. Rejection workload (first module per pilot rejected for 900 simulated seconds): 18,000 vs 660 rejected activation requests, 21,640 vs 7,240 fitting snapshots, 1,500 completed cycles on both, CPU 337.26 vs 306.418 ms. Single 24-hour simulation, 5 pilots, 21,600 cycles, 15 initial activations, zero deactivations on both; updated CPU 712.831 ms vs baseline 721.481 ms. Heap delta is noisy and not proof of reduced RAM or lack of leaks. No real inventory, SP, server disk I/O, or elapsed 24-hour test in this benchmark. Actual resource consumption remains unverified. Normal healthy short benchmark showed increased CPU time, not a universal optimization.

## Overnight pilot checklist
1. Finish any active trips, stop client/Game/Market. Back up the server data and .24 ZIP. Disable/remove old AutoMining through Launcher, import .25 and enable it. Do not activate two versions or manually change patch ownership.
2. Keep the separate Mining SP addon enabled only if validated by Launcher. Leave native saves alone. Keep the RAM save interval at 60 seconds initially.
3. Verify a few native mining cycles, a depleted asteroid, full hold and station unload before leaving it unattended. Configure a valid home station, hauling and defense thresholds. Check actual SP gains against accepted volume. Use a low-risk system and inexpensive ship for the first live overnight test.
4. Test manual Stop / Resume and individual manual deactivation. Check that other lasers remain active and the disabled laser stays off. Stop the job before switching back to .24.
5. Record Resource Monitor disk write rate, CPU and RAM, and any native or mod error logs. If a native compatibility guard fails, do not bypass it.

## Deferred
No new market purchasing, cross-system mining, ship repair, crystal resupply from station stock, NPC resistance intelligence, new mission acceptance, persistent job scheduling, dashboard overhaul, event-driven shared grid index or asynchronous persistence rewrite. These need more native integration/qualification. Existing partial functionality was retained, not certified. No new client-side UI besides Launcher manifest configuration.
