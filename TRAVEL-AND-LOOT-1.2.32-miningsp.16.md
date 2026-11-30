# AutoMining 1.2.32-miningsp.16 — approach propulsion and combat loot

Target: native EVEJS 261126.2, Windows Node.js 26, existing Mining SP-compatible build. Both additions are opt-in. Previous addon compatibility declarations are retained; the new native integrations were reviewed against 261126.2, not every historical build.

## Use
- In EVEJS Launcher configuration, use **Automatic approach propulsion (all jobs)** and **Collect wreck loot after combat / missions**. If applying launcher preferences, enable the existing Apply Launcher settings switch and relog.
- In the in-game AutoMining HUD, select **Jobs → Automatic travel propulsion**, choose Off, Automatic (prefer Afterburner), Afterburner only, or Microwarpdrive only. On **PVE**, enable **Collect wreck loot after combat**. Apply your settings. Start your chosen job normally.
- Automatic propulsion only boosts a real local FOLLOW/docking approach, not warp or ordinary orbit. Native module, capacitor and activation checks remain authoritative. Manually active propulsion is not taken over. Manual deactivation is respected. Six activation attempts per continuous approach, spaced at least ten seconds apart; native single-cycle activation. No new periodic timer.
- PVE belt, escort, standby and mission jobs can collect accessible wreck loot once combat is clear. Mission looting is restricted to the current mission instance. Uses native inventory access and cargo transfer, not a forced client loot popup. No theft, locked/hacking containers or salvage automation. If necessary, approaches a wreck within 100 km, with a 60-second target deadline. Up to 16 stacks per transfer, per-pilot work at five-second intervals, a shared minimum one-second transfer interval, at most 32 targets/batches and a two-minute quiet-window budget. Existing job navigation and return rules still apply. Full cargo/no progress, manual steering, new hostiles and departure stop or defer looting. Ordinary cargo/inventory persistence is unchanged.
- The new features hold transient state in RAM and create no independent disk writes, per-pilot timers or worker threads. Existing 60-second routine preference batching and immediate durability for safety-critical state are retained. Native inventory moves can require durable writes; they are deliberately not delayed by this addon.

## Verification
- 178/178 selected JavaScript regression tests passed (including 9 new focused tests), Linux Node.js 22.16.0; simulated 24-hour repeated calls checked the activation/approach/failed-transfer bounds.
- Existing HUD Python fixture suite passed; JavaScript syntax checks and login companion generation passed.
- Native EVEJS 261126.2 propulsion and inventory method contracts inspected from supplied source. New loot/propulsion scenarios were exercised with test doubles, not real client gameplay or actual cargo settlement on Windows.
- The full historical test suite was not qualified; some older fixture inputs were unavailable. Python 2.7 grammar tooling was unavailable in this environment. Actual retail client rendering, runtime behavior, Windows performance, 24-hour real-time soak, and live Mining SP + PVE interactions remain unverified. No promise of zero hitches; use an isolated test universe for first loot/purchase-like inventory tests.
- No CI/CD run. No native server source changes or game data included.
