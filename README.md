> **Interim development candidate:** .28 + Rev5 R2 is a divergent snapshot, not a qualified upgrade from 1.2.35. See [full patch notes and outstanding compatibility checks](docs/PATCH-NOTES-MININGSP28-REV5-R2.md).

# AutoMining 1.2.32-miningsp.28 — PvE Phase 3 candidate: accepted combat mission chaining

See [Phase 3 release notes, settings and validation](RELEASE-1.2.32-miningsp.28.md). See [Phase 2 release notes, settings and validation](RELEASE-1.2.32-miningsp.27.md). See [Phase 1 release notes, settings and validation](RELEASE-1.2.32-miningsp.26.md). The [previous overnight reliability release](RELEASE-1.2.32-miningsp.25.md) is included for reference. Maintains sustained native mining cycles; respects manual deactivation, throttles rejected activations and retries deferred Stop cleanup.

# AutoMining 1.2.32-miningsp.24 — Sustained mining cycles

See [release notes and validation](RELEASE-1.2.32-miningsp.24.md). Mining high slots now request native repeat, reusing existing and pending locks. No changes to native yield, cycle durations or Mining SP.

# AutoMining 1.2.32-miningsp.23 — Reliability and performance

See [release notes and validation](RELEASE-1.2.32-miningsp.23.md) for new travel settings and test limitations.

See [approach propulsion fix](APPROACH-PROPULSION-1.2.32-miningsp.22.md). Automatic travel propulsion now requests repeating native cycles until the actual follow range or interruption.

# AutoMining 1.2.32-miningsp.21 — Combat sustainment

See [combat sustainment and installation](COMBAT-SUSTAINMENT-1.2.32-miningsp.21.md) for continuous fire, ammunition, drone replacement, configurable wave timing, capacitor boosts, emergency retreat and anomaly loot return.

# AutoMining 1.2.32-miningsp.20 — PvE combat upgrade

See [combat upgrade and installation](COMBAT-UPGRADE-1.2.32-miningsp.20.md) for anomaly difficulty filters, target pre-locking, automatic tank controls and test limitations.

> **261126.2 update:** Target client build 3724492. Stop Game and Market, disable the previous package before replacing it, preserve configuration and `_local` data, then import and enable the new package. See `MIGRATION-261126.2.md` for verification.

# AutoMining 1.2.32-miningsp.14 — EVEJS 261125.3 compatibility and performance

Unofficial Windows/Launcher V1 update. Retains all existing mining, hauling, drone, boosting, PvE, and fleet jobs. See [PERFORMANCE-AUDIT.md](PERFORMANCE-AUDIT.md) for scope, test results and limitations.

# AutoMining RAM save interval

Open **Mods → AutoMining → Configure → Disk writes** to set the RAM save interval from 60 to 600 seconds. The default is 60 seconds. Restart Game after saving. See [AutoMining preference writes](DISK-WRITES.md) for the covered data and upgrade steps.

# Buffered saves and dock retries in 1.2.32-miningsp.10

See [AutoMining preference writes](DISK-WRITES.md) for the Windows disk-write fix and upgrade steps.

Mining statistics, routine saved belt positions, and fleet roster updates use the configured save interval. Routine preference edits are batched by default; explicitly disabling **Batch routine preference edits** restores immediate manual edits. Trip safety checkpoints save immediately. For ore and cargo runs, AutoMining hands
off from autopilot to native docking at the selected destination on grid.
It retries an unconfirmed dock when the ship closes in or the approach stalls.

# Belt travel and language support in 1.2.32-miningsp.9

A rejected departure can be retried after 15 seconds. The normal three-minute
revisit cooldown starts when a belt is reached. If matching ore returns or the
hold becomes full while drones are returning, AutoMining cancels that departure.
The HUD now translates belt search and agent mission controls and status messages
in all nine supported languages.

# Windows mining performance update in 1.2.32-miningsp.8

This build includes the asteroid belt search and agent combat missions from
1.2.32-miningsp.7. Import the ZIP into the existing AutoMining entry in EVEJS
Launcher V1 while the server and client are stopped.

Asteroid discovery uses the native grid index when available. Survey and site
checks stop at the first eligible rock, and resource discovery avoids interim
candidate arrays. Inactive jobs skip mining and fleet setting calculations.

# Automatic asteroid belt search in 1.2.32-miningsp.7

In the **Mining** tab, enable **Search nearby asteroid belts when empty** and set
**Empty belt wait (seconds)**. The default wait is 10 seconds. Start the Mining job
with online mining modules or a selected mining drone group.

AutoMining visits the nearest unchecked belt in the current solar system when the
grid has no ore matching your filters. Matching resources out of range keep the
ship on grid. Enable automatic approach to mine them. Checked belts have a
three-minute revisit cooldown. Manual navigation pauses the search for 30 seconds,
and **Stop** cancels a pending departure. When no route is available or all local
belts are checked, AutoMining waits and retries.

Target selection skips sorting active modules and avoids building separate fallback
lists for each idle module. Native mining cycle times and yields are preserved.

# Combat missions and return trips in 1.2.32-miningsp.6

Agent combat mission mode reads your accepted missions on Windows-native EveJS
261115.2 with EveJS Launcher V1 (1.0.86 or later).

1. Close the game client and stop the game server. Import this ZIP as an update to the
   existing **AutoMining** entry under **Launcher > Mods**. Restart the server and sign in again.
2. Accept a regular Security combat mission in the agent conversation. Board your
   fitted combat ship, then open **PVE > Agent combat mission** in the AutoMining HUD.
   The HUD fills in the mission title and agent. Choose from the list if you have
   several eligible accepted missions.
3. Use your existing PvE ammo, drone, fire mode, target priority, and orbit settings.
   Set the jump limit (5 by default, 0 for the current system) and press **Start**.
   You can start while docked or in space. The run stays with the selected mission
   and ship until it ends.
4. AutoMining engages the hostiles and returns to the issuing agent's station after
   EveJS confirms the objective. The default is **Return and let me turn it in**.
   Select **Return and turn it in automatically** to let EveJS submit and settle
   the mission after docking, or **Stop at the mission site** to fly back yourself.

The same jump limit and your native autopilot preferences apply in both directions.
AutoMining waits for deployed drones before leaving. A native turn-in refusal or a
fleet reward-sharing prompt leaves the mission for you to turn in at the station.

Mission combat now reads the ship's native grid for targets and gates. The HUD
skips journal previews during a run, and quiet pockets skip weapon snapshots.

Automatic acceleration gates are optional. Use gates manually when a route branches
or a gate requires a key. The mode supports ordinary dungeon combat objectives.
Cargo and loot objectives are handled manually in the game.

# Performance update 1.2.32-miningsp.3
Based on **1.2.32-miningsp.2**, not the older uploaded `miningsp.1`. The earlier Launcher client-preparation-enrollment fix is included. The AutoMining/Mining SP compatibility allowlist remains unchanged. Stop the Game server, back up, and upgrade the existing `automining` mod using the Launcher. Do not manually delete `loader.js.disabled` or client scripts.

# AutoMining 1.2.32-miningsp.1 — unofficial EVEJS Mining SP compatibility build

This package retains the supplied AutoMining 1.2.31 functionality with one
precisely scoped compatibility change. It recognizes the **exact** source hook
from **EVEJS Mining SP Rewards 1.0.0** on native EVEJS 261115.2. It does not
remove, overwrite, or bypass Mining SP rewards. Unknown/unreviewed core edits
remain blocked.

The version is intentionally a SemVer prerelease; **this is not an official
AutoMining upstream 1.2.32 release**. Upstream automatic update metadata is
omitted so the local compatibility build is not represented as a GitHub release.

Read `MINING-SP-COMPATIBILITY.md` for Windows Launcher V1 update/rollback
instructions, supported versions and the compatibility boundary.

---

# AutoMining 1.2.30

Requires EveJS Launcher **1.0.86 or newer**. AutoMining supports mining, hauling,
boosting and PVE jobs with Fleet Command, temporary orders, automatic drone
handling, ore transport and pilot/fleet statistics.

This update adds EveJS **261115.2** compatibility and keeps native drone groups
visible in arrival, rat-mining, rat-fighter and PVE selectors. Labels distinguish
owned drones in your current ship, deployed drones, unmatched saved membership
and membership that has not been checked. Refresh keeps your saved and unsaved
choices, including missing and empty selections.

If a saved group has no matches, refresh first. If it remains unmatched, **close
EVE**, then use **Launcher Settings > Recover drone groups**. Reopen EVE and
refresh groups. Recovery uses verified native preference history. If it cannot
verify membership, group your current drones in EVE's Drones window.

AutoMining preserves native group identities and does not guess memberships from
group names or drone types. Already deployed groups remain visible without being
relaunched or automatically adopted as managed drones. Launch still requires
native membership, current ownership, your active ship and the existing server
grant. Saved-state formats and the shared login-delivery runtime are unchanged.

## Update

Update to Launcher **1.0.86** first. Close EVE clients and stop the game server,
update the existing AutoMining entry through **Launcher > Mods**, then restart
and log in again. Retain the existing folder and enabled state. Refresh the
server profile after updating so Shared Mods captures the current entrypoint.

The separate AutoMining **Install/Recover** action migrates an archive companion
to login delivery; **Recover drone groups** is the Launcher settings action for
native group preferences. Existing ownership, hash and stopped-client checks apply.
Native and Launcher-managed Docker delivery implementations remain available.

## Validation

The user accepted the final Launcher1.0.86 + AutoMining1.2.30 pair with two real
characters after generic group recovery. Offline checks cover ownership, group
identity, all four selectors, login delivery, localisation and package updates.
See [release validation](RELEASE-VALIDATION-1.2.30.md) for precise coverage/limits.
The public ZIP preserves the accepted runtime byte-for-byte. Public packaging
only removes private references from three documents and substitutes synthetic
IDs in one test fixture. This repository's current validation record supersedes
the ZIP's earlier candidate-status wording.

No fresh Docker gameplay or broad fleet/hauling/rat-response soak is claimed.
Historical validation records remain available. Developer fixture requirements
are documented in tests/LOGIN-QUALIFICATION.md.

## Nullsec anomaly runner (miningsp.17)

See [ANOMALY-RUNNER-1.2.32-miningsp.17.md](ANOMALY-RUNNER-1.2.32-miningsp.17.md) for usage, limits, optimization review and verification.

## Mods menu recovery (miningsp.18)

See [MENU-RECOVERY-1.2.32-miningsp.18.md](MENU-RECOVERY-1.2.32-miningsp.18.md) for the client menu fix, bounded readiness recovery and test limits. AutoMining remains independent of other administration mods.
