# AutoMining 1.2.32-miningsp.22 — Sustained approach propulsion

Target: EVEJS 261126.2, Windows native Launcher package. Incremental fix on the supplied .21 Combat Sustainment build. All existing settings and other job features retained.

## Root cause and fix
- `lib/approachPropulsion.js` requested `repeat:0` (single native cycle), then tried activation again every 10 seconds up to six times. The new code requests `repeat:1`, consistent with the .21 native combat sustainment contract, and keeps the same owned effect while it is active. The retry budget remains for native activation failures or interruptions, not repeated native cycles.
- Previously the module was stopped at `max(followRange + 1500, 4000)` metres. Now stop at `followRange` (or the existing 2500 m docking threshold), with a 500 m restart margin only after arrival to avoid range-boundary chatter. Native mining/navigation may terminate the approach when its own valid interaction distance is reached.
- Stop only the mod-owned effect on arrival, approach cancellation, mode change, warp/dock, cloak, retreat, invalid target or grid/scope change. Deactivation requests defer to the native cycle boundary; if refused, retry at most once per second while cleanup remains necessary. Manually activated propulsion is not taken over. Existing manual-stop hook is retained.
- Native fitting, capacitor, cycle, collision, warp and safety constraints are not bypassed. This is local approach propulsion, not in-warp propulsion.

## Resource impact
No additional worker, background timer, persistent cache or routine disk write. Reuses existing tick, checks range at most once per second, skips fitting scans while an owned native effect is active, and avoids needless repeated activation RPCs. Native module state and persistence remain authoritative. CPU/RAM/disk improvements are architectural, not measured on Windows.

## Installation
Close client, stop Game and Market. Disable/remove old package through Launcher without deleting saved profiles or `config/automining-server.json` / `_local/automining`. Import and enable this ZIP (same mod ID); refresh client profile as required and restart Game. Choose Jobs > Automatic travel propulsion > Afterburner only (or Automatic), enable Mining > Approach and start/resume. Default remains Off for existing users. Check with a distant asteroid and watch the AB cycle until the ship reaches mining range. Confirm AB stops normally on manual Stop, warp, and docking. Do not use unattended until tested on your server.

## Verification
Linux Node.js 22.16.0: 161/161 selected JavaScript fixture tests passed, including 14 focused approach/loot tests (5 new). Native activation modeled by test doubles, not a running EVEJS 261126.2 installation. Syntax checks for changed JS passed. Full native server/client and Windows Node.js 26 integration and performance measurements not run; native server source was absent from the uploaded package. No CI/CD. Previous historical validation reports are retained as historical, not claims of .22 verification.
