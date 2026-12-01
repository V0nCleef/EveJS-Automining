# AutoMining 1.2.36 validation

Adds reviewed EveJS 261130.2 compatibility while retaining 261108.1, 261115.2,
261125.3 and 261126.2. Target static data: client 3724492 / SDE 3720952.

## Change and source guards

The only production-code change since 1.2.35 admits the reviewed LF/CRLF native
mining identities. Native mining activity, accepted-cargo settlement, residue
policy and cycle-keyed ledger behavior remain intact. AutoMining appends its
existing bridge in memory; it does not apply the legacy mining patch on this
build. Unknown source edits still fail closed.

Client code, login delivery, drone targeting, job logic and saved-state formats
are unchanged. The final release differs from the tested qualification candidate
only in README and validation documentation; runtime and manifest bytes match.

## Static and fixture regression

Windows, Node 26.13.1 and Python 3.11:

| Check | Result |
| --- | --- |
| General Node suite | 554 pass, no failures, five Linux-only skips |
| 261108.1 focused native controls | 14 pass, three newer-build skips |
| 261115.2 focused native controls | 20 pass, four newer-build skips |
| 261125.3 and 261126.2 focused native controls | 23 pass each, one newer-build skip each |
| 261130.2 focused native controls | 24 pass |
| Exact native mining bridge adapter | Passed on all five declared versions |
| Login delivery ABI | 24 pass; four unavailable historical codec fixtures excluded |
| Authored client Python | All 18 selected scripts passed |
| Synthetic archive operations | Five safety controls passed |
| Focused feature fixtures | 139 pass, covering jobs, resume, drones, compression, fleet/hauling and settings |

These sets overlap and must not be summed as unique tests. The unavailable pinned
third-party loadout bundle was excluded from the Python login selection. Windows
hard-link fixtures used the required filesystem access in isolated test folders.
Fixture results do not establish rendered client behavior.

## Actual Windows Native GridCheck

Pinned GridCheck `5f14f80b04416d47d8194ba80dde91b101938f69`, stock EveJS 261130.2,
Node 26.13.1, SQLite 3.54.1 / schema 36, disposable synthetic pilots and world.
The fresh scenario passed **10/10 expectations**, including no observed open
headless movement-model divergence.

| Control | Observed result |
| --- | --- |
| Module mining | Two Miner I modules on a fitted Vexor completed a full native cycle; 39 ledger units matched depletion |
| Manual resume | Another 8 units after production-controller resume |
| Mining drones | Five native Mining Drone I delivered 470 units / 352.8 cubic metres, then returned to bay |
| Neutral traffic | Two native neutral NPC haulers with positive bounty ignored |
| Precise retaliation | Committed native weapon damage selected only the actual attacker; untouched neutral excluded |
| Normal rats | Native belt rats selected by production targeting |
| Combat switch | Miners recalled before fighters launched; fighters recalled before original miners restored |
| Station haul | Threshold triggered; premature completion safely refused; native warp, dock, unload of 1,000 units, undock, return, applied Stop and automatic server resume |
| Cold persistence | After shutdown flush and cold restart, settings, disabled state, statistics, all 10 native ledger rows, cargo and station ore matched exactly |

Mining statistics reconciled to 518 native ledger units and excluded the granted
haul cargo. Both shutdowns completed their persistence-worker flush. SQLite
integrity was `ok`, with no foreign-key violations. Earlier actual native controls
also covered two-pilot fleet permissions/custody and Orca compression/fuel; those
were not repeated in the final fresh scenario.

Headless readiness and named drone membership replies were authored stand-ins.
Combat-switch recovery used native administrative rat removal, not a proven kill.
The harness drove native hauling navigation; the actual client Python route and
hauling worker were not executed. Native control-path evidence does not establish
rendered EVE behavior.

## Client, backend and acceptance limits

The maintainer reported successful basic local in-game testing. This is separate
from the automated evidence above and is not full-feature client acceptance.
Offline 3724492 API review and authored menu/HUD/login/group fixtures passed;
client delivery and shared-menu API v1 remain unchanged.

Native and Launcher-managed Docker backends remain declared. Packaged helper
routing is checked for Native and Docker, but actual current runtime qualification
is **Windows Native**. Fresh Docker/Linux/Proton gameplay, a long fleet soak,
complete rendered selectors/HUD callbacks, native group preference recovery,
arrival-driven readiness, Python navigation, all transport destinations and
multi-client graphical fleet operations are not established by this pass.

## Update

Requires EveJS Launcher 1.0.86 or newer. Close EVE clients and stop the server,
update the existing AutoMining entry through **Launcher > Mods**, then restart
and log in. Keep the existing mod folder and enabled state. Fresh packages ship
the loader disabled, matching previous releases. No state migration is required.
