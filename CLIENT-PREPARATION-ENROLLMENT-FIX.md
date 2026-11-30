# AutoMining 1.2.32-miningsp.2 — EVEJS Launcher V1 enrollment fix

## Symptom

> Client preparation enrollment requires a completed install and declared lifecycle capabilities.

## Root cause

AutoMining 1.2.32-miningsp.1 was an unofficial manual-install Mining SP compatibility package.
Its upstream GitHub update metadata was deliberately removed to prevent an upstream automatic
update from overwriting the compatible `miningRuntime.js` support. However, its inherited
`helper.js` still sent `clientPreparation: {mode: "verify-install", legacyVersions: ["1.0.6"]}`
when Launcher V1 announced `client-preparation-v1`. The launcher's automatic client-repair
enrollment requires a stable GitHub update identity as well as a completed install and
specified lifecycle hooks. No identity was declared in this intentionally manual-only package.

## Fix

This build omits the **optional** `clientPreparation` enrollment reply while retaining
ordinary explicit install, verify, recover, profile setup, client script delivery and
normal login. `clientScriptDelivery` continues to report `login-handshake` or
`client-script-patch` as before. The previously fixed strict Mining SP hook compatibility
remains intact. Auto-repair/re-enrollment across different server installs is *not* offered
by this unofficial build; use Launcher Mods -> Verify or re-enable/reinstall in the Launcher
if client preparation becomes corrupted. No gameStore data, saved SP or settings are reset.

## Update procedure

1. Back up your working EVEJS server, `_local/gameStore`, client (especially `code.ccp`),
   and launcher mod state. Close all EVE clients and stop the Game server.
2. Open Launcher V1 -> Mods and use the existing mod's update/replace flow to import
   `AutoMining-1.2.32-miningsp.2-EVEJS-Mining-SP-Compatible.zip`.
3. If a previous update failed, select `Recover mod update` first if the Launcher offers it.
   Do not delete mod files or launcher recovery records manually.
4. Confirm AutoMining reports version 1.2.32-miningsp.2. Keep Mining SP Rewards 1.0.0
   enabled. Retain your saved AutoMining settings.
5. Verify and enable AutoMining, start Game normally, then test one ore cycle and SP award.

If the Launcher refuses the update or you still receive an error, retain the recovery state
and collect the Launcher log around the failed operation; do not manually delete AutoMining
or overwrite the EVE client archive. Actual Windows GUI install and gameplay have not been
verified here. The regression tests only verify the packaged contract and simulated client
archive lifecycle operations on isolated fixtures.
