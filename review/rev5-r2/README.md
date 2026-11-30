# AutoMining .28 / EVEJS 261126.2 Scheduler Rev5 hotfix (R2)

This is an in-place source-only overlay, NOT an Add ZIP mod. Keep the existing active `mods/AutoMining-1.2.32-miningsp.28` folder. Only `loader.js` and `lib/droneBay.js` change. No manifest, user settings, client files, SQLite, game state, scheduler or native mining file is replaced. The installed mod version remains .28. A disabled loader is not silently enabled.

## Changes

- Mark GameStore exports seen only after the one named AutoMining shutdown hook is registered. Avoid repeated target resolution on subsequent imports of the same exports. Preserve registration failures, all three flushers and aggregate failure reporting. The existing process-exit fallback is unchanged; direct native `shutdown()` is not identical to `shutdownForSignal()`.
- Optional combat statistics and session-change hooks only mark exports seen after successful installation. Partial exports can be retried on a later require. Previously the outer loader marked incomplete exports seen despite the inner retry comment. This does not promise that a later require will happen, or repair previously destructured functions.
- Drone bay quantity lookup uses a Set for membership instead of a nested array scan. This preserves order, stack/singleton rules, duplicate-row behavior and RPC response shape. O(n) average membership work rather than O(n²); this concerns drone-bay RPCs, not all mining ticks.
- Preserve the 60–600 second routine save interval, immediate critical preferences, native inventory/AIR/reward authority, mission logic and all launcher settings.

## R2 compatibility review

The only native difference is the storyline offer selection block. All bytes outside it, including mission completion, are identical to stock. No native code is installed. Four focused tests cover source compilation/exports, isolated native storyline selection with mocked catalog/reward dependencies, exclusion from ordinary combat selection/chaining, and refusal of stale combat turn-in after a storyline replacement. They do not execute full native reward settlement or validate the real storyline catalog. The two patch payloads remain byte-identical to R1.

## Windows install

Extract the ZIP outside your server and open PowerShell in its folder:

```
node .\Apply-AutoMining-Rev5.cjs check "C:\EVEJS-Server"
```

A read-only aggregate audit checks 91 installed paths, plus payload fingerprints. Exact stock 261126.2 miningRuntime or exact reviewed Mining SP laser overlay (LF/CRLF) is allowed. The native agentMissionRuntime.js check accepts either stock 261126.2 or the exact uploaded storyline courier/implant variant (5845855065b066390e8259862ed9906a9b69657dfa2d18e0fbd94f6a219ccddb). All other native checks use reviewed byte fingerprints. If any mismatch, do not apply or replace native code; send the entire output. Reconstructed native source incorporates the previously reviewed Rev5 and user variants. No live database access.

Only after all checks pass, stop Game, Market, Launcher (including tray), and back up saved data. Run:

```
node .\Apply-AutoMining-Rev5.cjs apply "C:\EVEJS-Server" --server-stopped
```

The stop flag is operator confirmation, not OS process detection. The installer runs 54 isolated tests, rechecks fingerprints, creates an exact original-source backup in `.automining-rev5-backup-<uuid>` at the server root, and atomically replaces each reviewed file. It refuses mixed revisions. If replacement throws, previously completed replacements are restored; a power loss mid-apply can still leave mixed files. Keep the printed backup path. Do not run simultaneous mod operations.

Rollback with services stopped:

```
node .\Apply-AutoMining-Rev5.cjs rollback "C:\EVEJS-Server" --server-stopped "<printed backup directory>"
```

Restart normally; check the AutoMining load message, try ordinary mining, manual stop/resume, SP on laser and drones, and clean shutdown. This is not a full gameplay qualification. Other mods are not installed by this package. The exact separately installed Mining SP runtime and multi-mod live hook order still need review. No CI/CD.
