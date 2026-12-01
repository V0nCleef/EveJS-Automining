# AutoMining 1.2.36 qualification candidate

Private qualification for EveJS **261130.2**, client **3724492**, SDE **3720952**.
Not published. The candidate admits only reviewed native mining source hashes;
native sovereignty mining activity, receipts and ledger behavior remain intact.
Real-world and client acceptance are tracked separately during qualification.
See [candidate validation](RELEASE-VALIDATION-1.2.36.md) for completed checks and
the remaining coordinated runtime cases.

## Previous release

Adds declared compatibility with EveJS **261126.2** and **261125.3** / EVE
**24.02 build 3724492**, retaining **261108.1** and **261115.2**. This resolves
the Launcher's compatibility warning on the reviewed 261126.2 server.

The native mining bridge preserves receipt settlement, residue policy and
cycle-keyed ledger entries. Unknown source edits remain refused. Client delivery,
drone targeting, job logic and saved-state formats are unchanged.

See [release validation](RELEASE-VALIDATION-1.2.35.md) for tested scope and limits.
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
