# AutoMining 1.2.32-miningsp.17 — Nullsec anomaly runner

Target: Windows-native EVEJS 261126.2. Install through EVEJS Launcher with Game stopped, and enable only one AutoMining version. Back up `_local/automining` and `config/automining-server.json` first. Keep the old package disabled. Reconnect your client to receive the updated login companion.

## Usage

- Board a combat ship, undock into public space in a nullsec system with the native combat/drone anomaly content enabled.
- Open AutoMining > Jobs/PVE, choose **Nullsec anomaly runner** in Assignment. Set weapon priority, focus/spread, orbit range, combat drone group, defense, optional travel propulsion and wreck loot. Apply, then Start / Resume.
- The current site name appears in the mode panel. Nearest unvisited eligible seeded combat anomaly is selected, and the existing client PVE worker requests a single-use native scanner warp grant. The native scan handler owns materialization and warp. No raw-coordinate warp or independent timer is introduced.
- Hostile native NPC ships belonging to the selected site and on the same interaction grid are engaged through the existing PVE engine. Other pilots, friendly NPCs, private sites, signatures, ore sites, and unrelated entities are not targets.
- After the last observed hostile disappears, wait 20 seconds; a newly observed hostile resets that wait. With loot enabled, the existing bounded loot operation runs after the quiet period, and combat takes priority when another wave appears. Drone recall can extend the wait; the runner will not abandon deployed drones to force a warp.
- After the site is quiet and loot/recall finish, choose the next unvisited eligible site in the current system. No automatic gate travel or site respawn polling. No eligible site means stop and manually restart when sites are available. The visit set is RAM-only, capped at 256; no autonomous restart. Warp attempts are limited to two per site, at least 15 seconds apart; the warp phase is limited to 120 seconds. A drone-recall wait is limited to 60 seconds. Anomaly work uses the existing 45-second heartbeat and stops on scope/ship/session changes, defense failures or manual navigation.
- This is NPC combat automation for a private EVEJS server, not a guarantee of completion of every authored site. Sites needing special structures, scripted interactions or acceleration gates are outside this mode's scope. Starting while docked or already in a scoped dungeon is not supported. Live Windows/client behavior is unverified.

## Optimization review

Byte-for-byte unchanged from the supplied miningsp.16 archive: persistence.js, preferences.js, miningCompatibility.js, approachPropulsion.js, pveLoot.js, statistics and the loader. The 60–600 second dirty-state batching policy (60-second default), unchanged-preference suppression, existing immediate safety checkpoints, native inventory durability, idle tick optimization, static item cache and throttled error paths remain. No new addon-owned periodic disk writes, threads or scheduler. Native gameplay writes still occur. Profile JSON and save behavior remain unchanged. The new mode records only start/stop safety checkpoints, not per-wave or per-site data.

PvE grid field cache now has a hard maximum of 64 entries per scene (stale eviction above 32). Fleet/owner claim cache capped at 128 grids per scene and 256 owner buckets per grid with stale-entry eviction when limits are reached. Anomaly combat reuses the one-second PVE combat cadence and native grid membership. Scene candidate selection runs only at job start and after the quiet window, not every tick. No claim of zero hitching: save serialization still occurs synchronously, native scan materialization and combat are not benchmarked on a running Windows server.

## Verification

Linux Node 22.16.0, Python 3.13. Selected JavaScript suite with supplied 261126.2 native source and SoloProgressionBalance 0.4.13 / MoonOreAnomalies 0.5.12 source: 648 tests, 644 passed, zero failed, four skipped (older codec fixtures missing). Includes native-source compatibility, Mining SP, buffered saves, travel/loot, new anomaly state transitions and idle 24-hour accelerated test. 166/166 JS syntax checks passed. 31 Python PVE tests passed; direct HUD and i18n scripts passed. Full Python discovery (with the native codec fixture) encountered two unrelated fixture/entrypoint blockers: pinned joint-mod login harness and launcher menu API argument. One test skipped. New labels have English and Chinese strings; other locale packs use English fallback for these additions. No CI/CD. Full live EVEJS service launch, actual NPC wave progression, client rendering, Windows Node 26, and active real-time 24-hour endurance remain untested. Do not deploy to a valuable universe without a backup and smoke test.

## Next recommended improvements

Site type/difficulty filters, optional system rotation and occupied-site avoidance, dedicated per-site completion/ISK statistics, cargo-full return workflow, safe ammo/capacitor retreat, native trigger-aware wave logic. Keep all additions bounded and avoid periodic file writes.
