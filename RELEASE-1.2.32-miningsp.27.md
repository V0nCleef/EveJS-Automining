# AutoMining 1.2.32-miningsp.27 — PvE Phase 2: Intelligent nullsec anomaly selection

Local Windows-native revision based on the supplied .26 PvE Phase 1 ZIP. Targets EVEJS 261126.2; existing compatibility gates, native navigation authorization, persistent settings, Mining SP support and Phase 1 recovery are retained. No new periodic timer, persistence file, dependency, core file overwrite or database migration.

## Configure

Use Mods > AutoMining > Configure (profile settings), or the in-game PvE > Nullsec anomaly runner panel. For Launcher profile settings, apply Launcher settings and reconnect as in .26. Settings are persisted in existing per-job profiles. Changing these preferences during an active PvE job stops that job through the existing settings-change path; Start / Resume after applying changes. Default behavior remains the existing .26 policy.

| Setting | Default | Behavior |
|---|---|---|
| `pveAvoidOccupied` | false | Exclude candidate grids with another ship not positively identified as a native NPC, or another such ship carrying the candidate instance ID. Uses live native grid identity rather than a radius guess. Rechecks before granting/consuming the native scan-warp authorization and upon arrival. Does not evict players or attack neutral ships. A site that becomes unavailable may stop the runner or hit the existing bounded warp timeout. |
| `pveReserveAnomaly` | false | Cooperating AutoMining pilots in the same server process and scene avoid another recorded pilot's active site. RAM-only lease: 90 seconds expiry, refresh at most every 15 seconds, maximum 1024 records per scene. Releases on completed sites, switching sites and stop. Uncooperative pilots and other addons are not locked out of sites. The first tracked owner is recorded even for legacy-mode pilots to allow opt-in pilots to avoid them; legacy-mode pilots do not enforce reservations. |
| `pveRequireNativeCompletion` | false | Experimental strict mode. After the existing quiet wave wait, reads the public native instance's explicit `completed` lifecycle state at most once every five seconds. Unknown or absent confirmation is not completion. Stops after three minutes of waiting, rather than falsely counting a site. Native state semantics have not been confirmed on a running server. |
| `pveAnomalyWaitSeconds` | 0 | After an existing site is completed and no unvisited eligible site remains, wait up to 600 seconds; 0 retains the legacy stop. Rescan every 15 seconds, check local hostiles every two seconds while stationary, and require recalled drones before onward warp. Waits in the current grid, does not guarantee safety there. A returning hostile wave pauses automation, not automatic retreat; existing Defense checks still run. For a useful wait, use at least 30 seconds. Same instance IDs remain excluded for the run (existing 256-visit cap). Initial empty-system start still stops. |
| `pveAnomalyAllowNames` | empty | Case-insensitive literal comma-separated site-name substrings; empty means all names. Max 256 characters. |
| `pveAnomalyDenyNames` | empty | Case-insensitive literal comma-separated exclusions, max 256 characters. Exclusions override inclusions; no regex evaluation. Both filters are ANDed with difficulty and other restrictions. |
| `pveAnomalyPolicy` | noHigh | Existing four policies preserved; add `higher` (highest known tier first, unknown last) and `highOnly` (Havens, Sanctums, Hordes by native site label). Now also declared in Launcher Configure. Tier classification is advisory, not a guarantee of actual NPC strength. |

Recommended first trial: occupied avoidance ON, reservation ON for solo pilots, wait 120 seconds, strict completion OFF until live testing, difficulty `noHigh` unless ship can handle higher tiers. Do not enable reservations for pilots intentionally sharing one grid unless separate assignments are desired. Same-system supply and loot recovery still use original native checks; if the original recovery site is now occupied or unavailable, stop rather than blindly resume. All other Phase 1 settings remain opt-in.

## Scope limits

No automatic multi-system anomaly rotation, cross-process reservation coordination, escalation acceptance, capital-NPC retreat, faction/rare loot handling or profitability/sovereignty ranking is implemented here. The exact server native APIs and actual installed mod collection were not supplied. No speculative movement, reward, inventory, NPC or lifecycle mutations were added. Strict native completion checks read existing state only, and may pause on servers that retire a completed instance before it can be observed. Live client, Windows game server, mixed-mod and long-duration performance validation still required. Existing Phase 1 repair/resupply limitations remain documented in .26.

## Validation

Selected local fixture suite (Node v22.16.0 Linux): 614 tests, 610 passed, 0 failed, 4 skipped. Thirteen new Phase 2 tests include occupancy/grant races, reservation release/expiry/cap, tier and name filters, strict completion/no confirmation, bounded rescanning and hostile return. The selected test list carries forward the same native-dependent exclusions as .26; native source-dependent tests cannot be completed without the server. Existing HUD tests (including new round trips), nine-language i18n and emitted bundle checks passed. Python client/deployment/readiness suites: 31 tests passed. Provider source size for token `qualification`: 237487 bytes, below 256 KiB; real native login composition still pending. JavaScript/Python syntax checked. No CI/CD, no upstream repository changes.

## Installation

Stop server and clients, back up .26, config/automining-server.json, _local/automining, and existing client preparation receipts. Import this ZIP as an upgrade of automining (one active version only). Refresh/prepare the client profile and reconnect. Test one pilot before testing multiple pilots or unattended operation. Retain .26 for rollback via the Launcher cleanup and upgrade flow.
