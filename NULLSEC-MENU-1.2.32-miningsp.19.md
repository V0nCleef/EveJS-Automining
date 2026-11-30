# AutoMining 1.2.32-miningsp.19 — nullsec detection and menu diagnostics

Baseline: miningsp.18; target EVEJS 261126.2. Standalone addon, no NES dependency.

- Read native solar-system `security` with a legacy `securityStatus` fallback. Reject unknown/malformed data, mismatched system identity, non-nullsec and private encounters. Recognize both numeric and string zero instance sentinels.
- Permit resume inside an exact native-validated public combat anomaly without an unnecessary warp. Preserve the existing 20-second quiet wave interval and combat authority.
- Distinguish invalid location, unknown security, non-nullsec and private-scene conditions in the status. Show completed sites during an active anomaly job. Retain the terminal status when the job stops. Avoid rebuilding the weapon snapshot during the quiet wait.
- Restore readiness-first client menu adapter behavior and prefer the shared registry session over a stale injected session. Emit registration and login/framework diagnostic markers. Shared Mods button remains Launcher-owned; no independent button injection.
- Run `Check-ModsMenu.cmd` from the installed mod folder while Game is running. This read-only diagnostic checks the enabled loader, the menu entry fingerprint, recent staged menu payloads, and matching running Node process arguments. A relative launch path or unavailable Windows process information may prevent process matching. Restart Game via Launcher and start a fresh client after updating. `!automining` is the fallback. The actual missing-button cause on the user's installation still needs client logs if the problem persists.

## Verification
Selected Node.js 22.16.0 tests on Linux: 655 passed, 4 skipped, 0 failed (659 total). Historical native release and unavailable external DCB fixture suites were excluded. Selected Python: 16 menu + 31 PvE + 38 login tests passed; HUD and localization checks passed. No live Windows/retail client execution, real-time endurance run or live anomaly combat qualification. PowerShell diagnostic not executed on Windows. No CI/CD.

Persistence, preferences, approachPropulsion, pveLoot, miningCompatibility, targets and statistics library files are byte-identical to miningsp.16 and .18. No added recurring timers, threads or telemetry disk writes. Native gameplay writes remain enabled.
