# AutoMining 1.2.38 validation

Fixes White Glaze and other ice being skipped by jettison and fleet-hangar
handling. Based on 1.2.37, preserving its mining reliability changes and EveJS
261108.1, 261115.2, 261125.3, 261126.2 and 261130.2 compatibility declarations.

## Changes

- Jettison accepts native ore and ice classifications, including compressed ice.
- Fleet reception accepts ice for the guest fleet-hangar deposit and receiver's
  mining-hold transfer.
- Automatic full-hold detection includes ice harvesters and ice resources,
  including a remaining fraction too small for a whole ice block.

Native inventory operations, permission/custody checks, range limits, volume
bounds and transfer confirmation remain in place. Raw/compressed admission
preferences still apply. Fuel, gas, charges and unrelated items remain excluded.
No saved-state migration or client-code change is required. Exact native-source
identity guards are unchanged; unknown edits still fail closed.

Thanks to gasStationGuy for the detailed reproduction report.

## Automated verification

Windows / Node 26.13.1. The original implementation failed 13 newly added ice
handling cases and two automatic hold-detection cases; those cases pass with the
fix. Final focused regression: **179 pass, zero failures or skips**.

Explicit material cases cover White Glaze, Compressed White Glaze, Veldspar and
Bistot. Tests cover manual/automatic jettison, existing-can refill, whole ice-block
and capacity bounds, quantity conservation, both fleet inventory hops,
raw/compressed policies, fleet membership, range, hangar access and receiver
opt-in. Existing mining/controller behavior is included in the regression set.

| Actual native source used by bridge fixtures | Pass | Expected newer-build skips |
| --- | ---: | ---: |
| 261108.1 | 16 | 3 |
| 261115.2 | 16 | 3 |
| 261125.3 | 18 | 1 |
| 261126.2 | 18 | 1 |
| 261130.2 | 19 | 0 |

The passive native inventory adapter also passes with filesystem writes and
mutation handlers prohibited. It confirms actual ice/ore classifications,
volumes, compression flags and general mining-hold eligibility. The final package
is checked for helper routing and unknown-source refusal.

## Limits and updating

Inventory-transfer tests execute the production mod adapters with authored stock
service/inventory responses. The bridge fixtures execute actual native source
with in-memory authorities. These results do not establish a new rendered EVE
client, GridCheck world, Docker/Linux gameplay session or live inventory transfer.
No game client, server or live installation was started or modified for this fix.

Close EVE clients and stop the server, update the existing AutoMining entry through
**Launcher > Mods**, then restart and log in. Keep the existing folder and enabled
state. Managed Docker automatic updates require a supporting Launcher and the
exact official predecessor package; locally modified packages remain guarded.
