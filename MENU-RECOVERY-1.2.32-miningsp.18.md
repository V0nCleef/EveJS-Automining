# AutoMining 1.2.32-miningsp.18 — Mods menu recovery

Windows-native EVEJS 261126.2. No NES dependency or profiler integration is present; the previous recommendation has been removed from the anomaly documentation.

## Update and use

1. Close all EVE clients and stop Game. Back up `_local/automining` and `config/automining-server.json`.
2. Update the existing AutoMining entry using Launcher > Mods, retaining its state, and enable only this version. The package intentionally contains `loader.js.disabled`; Launcher activation renames it to `loader.js`.
3. Refresh the selected server/client profile through the Launcher, start Game, and launch the client through the Launcher, not a direct executable. Log into a character.
4. Open Mods > AutoMining. If the handshake is still pending, clicking requests a bounded recovery and opens the HUD only after native readiness succeeds. If the client provider is missing or rejected, a notice directs you to restart/reconnect and check logs. The existing `!automining` chat opener is available only when the companion is functional.

The earlier version's menu entrypoint was present, but its readiness predicate hid the registration when the login companion was absent or unready. The actual cause of the reported Windows login failure is not yet known. The new predicate keeps the entry visible for a logged-in character, provided the Launcher's shared menu itself is installed and registers the adapter. It never treats a missing handshake as ready. Only one connection attempt sequence is queued for a generation, with six attempts spaced 1.5 seconds apart; same-character session events no longer restart the exhausted sequence. A click can request another sequence; logout or session replacement cancels the pending window open. A missing or rejected provider requires a fresh login. No periodic retry loop or disk writes were introduced.

Check the Game console for `[AutoMining] v1.2.32-miningsp.18 loaded` and client logs for `AUTOMINING_LOGIN:READY:1.0.8` (unchanged wire protocol), `AUTOMINING_LOGIN:NOT_READY:<stage>:<exception type>`, `AUTOMINING_LOGIN:REJECTED:<stage>`, or `AUTOMINING_LOGIN:LEGACY`. If Mods > AutoMining remains missing after updating the profile, send the Launcher and client logs; the actual Launcher menu registry and retail UI were not available for execution here.

## Verification

Linux Node.js 22.16.0 and Python 3.13.5: 644/648 selected JavaScript tests passed, zero failures, four missing historical codec fixture skips. Tests required temporary activation of loader.js in an isolated test copy, which was removed before packaging. 83 selected Python tests passed including actual generated login payloads through the direct and common wire fixture paths, menu adapter, click recovery, 50 repeated clicks, logout/replacement cancellation, anomaly warp client behavior and PVE tests. HUD and localization scripts passed. 166 JavaScript syntax checks and 34 Python 3 source parse checks passed. All 51 lib files match miningsp.17 byte-for-byte. The previous optimization settings, Mining SP, anomaly runner and travel/loot logic are unchanged. No CI/CD, no native server source changes. Actual Windows Node 26, Python 2.7 runtime, pinned third-party login fixtures and the Launcher's real shared-menu API fixture are not verified in this environment. Real client rendering and live gameplay remain untested.
