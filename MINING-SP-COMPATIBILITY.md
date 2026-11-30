# AutoMining + Mining SP Rewards: coexistence fix

**Affected package:** AutoMining 1.2.31 + EVEJS Mining SP Rewards 1.0.0
**Fixed package:** AutoMining 1.2.32-miningsp.2 (supersedes 1.2.32-miningsp.1) (unofficial compatibility build)
**Tested source:** EVEJS 261115.2, Windows-native CRLF and normalized LF
**Required launcher:** EVEJS Launcher V1 1.0.86 or newer (inherited from AutoMining)

## Why the error occurred

AutoMining 1.2.31 hashes the entire `server/src/services/mining/miningRuntime.js`
before activation. The Mining SP mod contributes a laser-success payout hook
into that same file. Its updated hash was absent from AutoMining's allowlist,
causing the `AutoMining cannot activate on this miningRuntime.js` message.
The fix recognizes **only** the exact 728-byte LF or 742-byte CRLF Mining SP
1.0.0 hook at the reviewed ledger boundary and verifies that removing it
would restore a previously reviewed native runtime hash. It leaves the SP
hook, server data and AutoMining's bridge intact.

## Upgrade in EVEJS Launcher V1 (Windows Native)

1. Back up your existing EVEJS server, `config/`, gameStore and Launcher mod
   state. Preserve existing Mining SP settings and AutoMining profiles.
2. Close all EVE clients and **stop the Game server** in the Launcher.
3. In **Mods**, use **Add ZIP** to import
   `AutoMining-1.2.32-miningsp.2-EVEJS-Mining-SP-Compatible.zip` as the newer version of mod ID
   `automining`. Confirm any review/replace/update prompt. Keep the same
   AutoMining profiles and mod settings; **do not manually delete its package or
   player data**. If your Launcher reports a duplicate ID and does not offer a
   safe version replacement, cancel and retain the original package/state.
4. Confirm `AutoMining` shows **1.2.32-miningsp.2** and is enabled. Confirm
   `Mining SP Rewards` still shows **1.0.0**, enabled, with your SP/m³ value.
5. Start **Game** normally (not Vanilla), relaunch the EVE client, and test
   one ore cycle. Confirm AutoMining starts and that your free/unallocated SP
   rises by the configured amount. You may need to relog for the SP display.
6. If you see `another mod changed the mining runtime` or `Unsupported miningRuntime`,
   stop and check your actual server source/version. This build deliberately
   rejects arbitrary edits; don't force the check off.

## Rollback

Stop server and clients, then use Launcher Mods' prior-version recovery or the
saved AutoMining 1.2.31 package. Existing character SP rewards are unchanged.
**Do not** restore the whole EVEJS install or delete the gameStore merely to
remove a mod. After returning to original AutoMining 1.2.31, its original hash
restriction will reject an enabled Mining SP source hook again; disable Mining
SP through the Launcher if rolling back to the old mod.

## Review and verification

Only `lib/miningCompatibility.js` changes executable code compared with the
original AutoMining ZIP. `evejs-launcher.mod.json` changes version/description
and disables upstream auto-update metadata for this unofficial package.
Documentation and a fixture/test were added. Automated 140-test subset passed,
including identical source preservation, nonmatching mutation refusal,
AutoMining controller/ore/drone coverage, and EVEJS 261115.2 chat dispatch.
The combined native 261115.2 + Mining SP laser hook + AutoMining bridge passed
JavaScript syntax validation. Real Windows Launcher upgrade and live gameplay
still require testing on your installation.

This build does not modify Mining SP 1.0.0, playerbot files, ore volumes,
configurations, source snapshots or world data.

## Launcher client-preparation fix (1.2.32-miningsp.2)

See `CLIENT-PREPARATION-ENROLLMENT-FIX.md`. This build omits optional auto-enrollment without an upstream update source, preserving all explicit lifecycle actions and the 1.2.32 strict Mining SP compatibility fix.
