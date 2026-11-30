# AutoMining Windows development candidate — .28 + Scheduler Rev5 R2

## Publication status

This is the customized 1.2.32-miningsp.28 development snapshot with the two reviewed Rev5 R2 fixes, published as an interim candidate over main's 1.2.35 baseline (93158df1bd92d316457114a9c450fd1f8bbbd45e). It is a divergent development line, **not** a semantic-version upgrade or qualified production release. Main-only files remain for review; old release metadata and tests may describe different versions. No Git history is rewritten. Earlier 261108.1/261115.2/261125.3 compatibility is not requalified by this import.

## Cumulative changes

- Mining SP: strict native hook compatibility and coexistence with the separate Mining SP addon; no duplicate reward implementation.
- Mining: native repeating high-slot cycles, reuse existing/pending target locks, manual laser stop respected until resume or ship/session change, activation retry backoff, bounded owned-effect cleanup. Retain native yield, resource and cargo authority.
- Navigation: repeating approach propulsion, travel retry/backoff, belt and target search improvements; retain docking, hauling, fleet, drone and ore filtering functionality.
- Resource usage: bounded RAM batching of preferences/statistics/fleet writes (60–600 seconds, default 60); immediate critical state saves; retry dirty state after transient failure; reduce redundant scans and unchanged writes.
- PvE phase 1: opt-in EWAR priority, compatible ammunition selection, supply/capacitor retreat, docked ammo recovery and verified resume. All five new flags default off. No automatic purchases or new native repair/reward APIs.
- PvE phase 2: occupied-grid avoidance, bounded in-process site reservations, allow/deny filters, higher-tier site policies, optional waiting and experimental strict completion confirmation. Unknown state is not completion.
- PvE phase 3: pveMissionChainLimit defaults to 0 (0–10 additional missions); chain only one uniquely eligible already accepted ordinary Security combat mission at the same issuing station/system after verified native turn-in. Fresh nonce and route state; revalidate ship, fitting, expiry, ownership and objective. No automatic mission acceptance, request, decline or sharing. Stop/stale callbacks cannot authorize another mission.
- Rev5 R2: register the AutoMining GameStore shutdown hook only after successful registration; preserve three flushers and aggregate errors. Retry incomplete optional combat/session exports. Use Set membership in droneBay.js instead of repeated array scans while preserving native quantities and order. R2 guard accepted the reviewed storyline mission variant without replacing native mission code.
- Windows-native launcher/client integration and existing configuration fields retained. No Playerbots, Multicore R1–R4, server core, world data, SQLite schema, credentials or saves imported.

## Detailed evidence and validation

See [Phase 3](../RELEASE-1.2.32-miningsp.28.md), [Phase 2](../RELEASE-1.2.32-miningsp.27.md), [Phase 1](../RELEASE-1.2.32-miningsp.26.md), [reliability .25](../RELEASE-1.2.32-miningsp.25.md), [Mining SP changelog](../CHANGELOG-MINING-SP-COMPAT.md), [Rev5 R2](../review/rev5-r2/README.md), and [source-import scope](../review/rev5-r2/SOURCE-IMPORT.md).

Historical Linux Node 22.16.0 .28 suite: 641 passed, 23 failed (unavailable native fixture paths), 6 skipped of 670; identical failing names on .27. Python PvE client/deployment/readiness: 31 passed. Rev5 R2 isolated historical tests: 54 passed. Source import focused suite: 28 passed. These are not full Windows or live-server qualification. Do not infer production readiness or overall CPU/SSD improvement from isolated measurements.

## Outstanding review

- Reconcile 1.2.35's native version gates and main-only files; verify older supported versions before advertising compatibility.
- Re-run full tests with native fixtures; qualify Windows Node 26, launcher lifecycle, client build 3724492, Mining SP, sustained mining and native mission turn-in/chaining, shutdown and recovery.
- Test the current Playerbots/multicore combination and overnight performance. Keep a single active package and existing settings/receipts.
- No tag/release or CI/CD dispatch from this publisher. Prior commit remains available for review or normal revert.
