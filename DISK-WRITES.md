# AutoMining preference writes

This update is for AutoMining `1.2.32-miningsp.14` on Windows EVEJS. The preference file keeps its existing format and location under `_local\automining\autoMining.players.json`.

Normal movement and warp pass through AutoMining's transport cleanup. Previously, each cleanup saved preferences even when the pilot had no transport job and no setting changed. The save rewrote the entire file through an `autoMining.players.json.<PID>.tmp` file. The file grew as idle pilots acquired records containing only factory defaults.

The build skips those writes and skips unchanged preferences. Applying a Launcher profile groups its edits into one update. AutoMining also skips unchanged fleet presets, indexes remembered pilots by character ID, and saves roster changes on a timer outside the simulation tick. Repeated updates to the same pilot share a checkpoint.

## Launcher settings

Open **Mods → AutoMining → Configure → Disk writes**, save, and restart Game.

| Setting | Default | Behaviour |
| --- | --- | --- |
| RAM save interval (seconds) | 60 | Choose 60–600 seconds. Existing values below 60 revert to the 60-second default. Automatic mining anchors, pilot statistics and remembered fleet roster changes stay in RAM until the next save. The delay starts with the first pending change; later changes can be included in the same checkpoint. An unchanged save never forces an early checkpoint. An idle server does not rewrite these files. |
| Batch routine preference edits | On | Pool ordinary changes such as ore filters, survey settings, and Launcher profiles at the selected interval. |

Start, Stop, interrupted hauling/transport/PvE markers, and tracked jetcan changes still save immediately. Manual fleet preset changes and statistics resets keep their immediate save. Each store flushes pending changes on an orderly Game stop. A crash or forced stop can lose the pending window of changes. This setting applies only to AutoMining files. Playerbots, Mining SP and SQLite keep their own save schedules.

On the first checkpoint or clean stop after upgrading, AutoMining removes redundant default-only pilot records from the preferences file. Active preferences, custom settings, saved job profiles, historical non-default settings, and fields it does not recognize are preserved. Default-only pilots get the same defaults when they next log in.

Historical v1.2.32-miningsp.13 measurement (not rerun for this release): On a copy of the affected file, 96 ordinary movement commands requested 96 writes totalling about 307 MB with the previous build and zero writes with the update. The payloads were measured without writing them back to disk. The real one-time cleanup reduced that file from 3.2 MB to 3.6 KB while preserving the effective settings of all 1,254 pilots.

## Update and verify

1. Stop **Game** in EVEJS Launcher.
2. Disable the previous AutoMining package, import this ZIP, and enable the new release. Keep only one AutoMining version enabled, then start Game.
3. Allow one configured interval for the first checkpoint or stop Game cleanly. Check Resource Monitor during normal movement. A genuine settings change or the first cleanup can create a temporary preference file. Routine movement should no longer cause a stream of those writes.

SQLite database and WAL activity are separate from AutoMining preference saves. To check the remaining disk activity, compare `gamestore.sqlite` and `gamestore.sqlite-wal` together in Resource Monitor.
