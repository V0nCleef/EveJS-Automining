# AutoMining for EveJS

Automate mining, drone handling, fleet boosts, and hauling in your local EveJS world. [Get the latest release](https://github.com/V0nCleef/EveJS-Automining/releases/latest).

## Hauling with a Miasmos

The standard **Miasmos** is supported by the **Hauling** job. AutoMining uses its
native mining hold, including skill bonuses, rather than its small cargo hold.
It does not need mining lasers, a fleet hangar or industrial command equipment.

Select **Hauling**, enable **shared hauling**, choose the transport station and
unload storage, then click **Start / Resume**. On the mining pilot, select
**Ore handling → Request fleet pickup** and submit a pickup request. The shared
pool assigns that request to an available hauler; it is not an automatic sweep
of every unregistered jetcan in the system.

The ship must be your active ship and its native mining-hold capacity must be
available. Special-edition hulls are distinct ship types; a similar name alone
does not establish eligibility. If the standard Miasmos is rejected, include the
AutoMining/EveJS versions, exact message and whether the pilot was docked.

## Latest release: 1.2.39

Reduces unnecessary background work while the AutoMining window is open.
Routine refreshes update the visible panel and avoid repeatedly rebuilding
hidden fleet, hauling, PVE and equipment views. Unsaved edits and Reload keep
their existing behavior. Explicit destination/settings edits now also survive
the first save after switching jobs.

Thanks to **Scarlet Red** for reporting the recurring window-open hitches.
Checked with local EveJS and the actual in-game window, including Miasmos
Hauling recognition. See [1.2.39 validation](RELEASE-VALIDATION-1.2.39.md) for
the measured scope and remaining playerbot/Docker gameplay limits.

## Previous release: 1.2.38

Fixes White Glaze and other ice being skipped by manual/automatic jettison and
fleet-hangar transfers. Automatic full-hold handling now recognizes ice harvesters
and a remaining hold fraction too small for a whole ice block. Raw/compressed
preferences, capacity limits and native access checks still apply; normal ore
behavior is preserved.

Thanks to **gasStationGuy** for the clear report. Tested with raw/compressed
White Glaze, Veldspar and Bistot. See [1.2.38 validation](RELEASE-VALIDATION-1.2.38.md)
for automated coverage and limits.

## Previous release: 1.2.37

High-slot miners use native repeating cycles. Stopping one laser leaves it paused
until Start / Resume. Other lasers can keep mining while a stopped module waits
or an activation is retried. Existing target locks can be reused, including while
a lock is pending.

Credit to xrizonx for the mining controller and target planner changes in
[PR #3](https://github.com/V0nCleef/EveJS-Automining/pull/3). The official
integration follows the reviewed local trial, adapting those changes to upstream's
existing jobs, fixed retry timings and configuration. The runtime files match
the trial byte for byte.

## Previous release: 1.2.36

Adds reviewed compatibility with EveJS **261130.2** / EVE **24.02 build 3724492**,
SDE **3720952**, retaining **261108.1**, **261115.2**, **261125.3** and **261126.2**.
This resolves the compatibility warning and source rejection on the reviewed
261130.2 server.

The native mining bridge preserves receipt settlement, residue policy and
cycle-keyed ledger entries. Unknown source edits remain refused. Client delivery,
drone targeting, job logic and saved-state formats are unchanged.

Windows Native qualification includes a fresh **10/10 GridCheck** scenario,
native mining/drone yield and recall, neutral handling and precise retaliation,
combat switching, a complete 1,000-unit station haul with server resume, and
cold-restart persistence. The maintainer also confirmed basic in-game behavior.
Full-feature graphical and fresh Docker/Linux gameplay acceptance are not claimed.
See [release validation](RELEASE-VALIDATION-1.2.36.md) for tested scope and limits.
The older acceptance notes below describe 1.2.30 and its original client build.

Requires EveJS Launcher **1.0.86 or newer**. AutoMining supports mining, hauling,
boosting and PVE jobs with Fleet Command, temporary orders, automatic drone
handling, ore transport and pilot/fleet statistics.

The retained EveJS **261115.2** behavior keeps native drone groups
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

## Install or update

1. Close EVE and stop the server.
2. In **Launcher → Mods**, use **Update** for an existing AutoMining install. For a new install, download the ZIP from the latest release and use **Add ZIP**.
3. Restart the server and log in again. If you use Shared Mods, refresh the server profile so it uses the current mod entrypoint.

The mod manifest requires Launcher **1.0.86 or newer**. For the automatic managed Docker update to **1.2.38**, use a Launcher with [host-helper support introduced in 1.0.107](https://github.com/V0nCleef/evejs-launcher/releases/tag/v1.0.107), a stopped locally managed project, and the unmodified official **AutoMining 1.2.37** package.

The separate AutoMining **Install/Recover** action migrates an archive companion
to login delivery; **Recover drone groups** is the Launcher settings action for
native group preferences. Existing ownership, hash and stopped-client checks apply.
Native and Launcher-managed Docker delivery implementations remain available.

## Historical validation: 1.2.30

The user accepted the final Launcher 1.0.86 + AutoMining 1.2.30 pair with two real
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
