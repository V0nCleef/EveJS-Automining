# AutoMining 1.2.36: private 261130.2 qualification

Unpublished qualification candidate for EveJS 261130.2 / client 3724492.
The requested SDE is 3720952; its pinned runtime handoff is pending.

## Change

Public 1.2.35 refuses the new mining runtime. The candidate adds only its reviewed
LF/CRLF identities and the 261130.2 manifest declaration. The native implementation
is retained byte-for-byte before appending the existing in-memory bridge.
Unknown source edits remain refused; there is no legacy mining patch on this
build. Client code, login runtime, job logic and saved-state formats are unchanged.

The native mining change adds system industrial-index volume bookkeeping.
The fixture verifies it follows accepted cargo, does not run on a refused grant,
and cannot break extraction if index bookkeeping fails. Native drone mining adds
the same upstream bookkeeping. Account-persistence edits leave the handshake
composition contract intact. Native AIR career totals were removed; the ledger
fixture stops calling that retired projection on 261130.2. AutoMining consumes
native mining ledger entries rather than the removed AIR accessor.

## Completed static and fixture checks

- The supplied inner server ZIP matches SHA-256
  `28a94955024ed488ddf862975422614a6d06e0208276575fffeaa3d2b90b4ddb`.
  All 2,443 source/config files in the read-only stock extraction match it.
- Source comparison against the attested 261126.2 baseline: 345 logical changes,
  including 13 of AutoMining's 44 directly referenced native files. The mining,
  ledger, handshake, inventory, drone, fleet, movement and command seams were
  reviewed. The earlier reference's hook hashes still match its frozen receipt.
- General suite: 554 pass, no failures, five Linux-only skips.
- Focused native controls: 261130.2 24 pass; 261126.2 and 261125.3 each 23 pass
  plus one newer-build skip; 261115.2 20 pass plus four skips; 261108.1 mining
  controls 14 pass plus three skips. Exact native mining bridge adapter passes
  on all five declared versions.
- Native login ABI: 24 pass; four unavailable historical codec fixtures excluded.
- All 18 authored Python test scripts pass. The unavailable pinned third-party
  loadout bundle is excluded from the login suite selection.
- Five actual synthetic-archive controls pass. Separately, 139 focused headless
  fixtures cover job start/resume, drone launch/mining/combat switching,
  compression, fleet/hauling and settings preservation.

Windows state/archive fixtures ran with the filesystem access required for hard
links. All mutable fixtures stayed within the qualification workspace. These are
source/adapter and authored-fixture results, not gameplay or native-client proof.

## Pending runtime and client cases

GridCheck slot 761 is assigned, but its exact pinned build, stock fixture,
dependency/reference data and port-block handoff are still required before use.
No qualification world, listener, game client or GUI/GPU test has started here.

The new server's inventory receipts may describe cached staged rows as durable;
a real persistence check must observe its grouped save and reopen the same owned
schema-36 world. The older retained QA save must not be booted as a new fixture.

Pending real-world cases include complete module/drone cycles, native launch and
recall, normal rats/neutral controls and combat switching, eligible compression,
fleet/hauling custody and clean-save restart. Headless authored readiness/group
reports must be identified explicitly.

Actual-client cases include signed login receipt/readiness, native drone-group
preferences and split-stack membership, all selectors and HUD callbacks,
arrival-driven automatic resume, Python-driven travel/hauling, logout/reconnect
and multi-client fleet operations. They require a separate coordinated client
lease. No fresh Docker/Linux/Proton gameplay or long fleet soak is established.

No publication, Discord post, played-install edit or shared-state mutation is
authorized or performed by this qualification.
