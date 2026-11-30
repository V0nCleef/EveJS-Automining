# Local candidate source import

This review snapshot uses the exact .28 local archive, with the loader normalized from `loader.js.disabled` to `loader.js` for source control and the two verified R2 hotfix payloads applied. It does not enable any live mod. Historical raw result text files were omitted to avoid publishing local runtime paths; release documentation and benchmark JSON remain. Two R2 tests are included as opt-in `tests/rev5-compat.cjs` and `tests/rev5-storyline-coexistence.cjs` (require `AUTOMINING_NATIVE_ROOT` pointing at a reviewed isolated native source fixture). The original standalone hotfix installer is not part of the source tree; it predates the later Playerbots/multicore native changes. Do not bypass its checks.

Import is a review overlay on main 1.2.35, not a completed merge reconciliation. Existing main-only files are deliberately retained; inspect differences and check for obsolete metadata/tests before promoting. The old supported native versions from main must be reviewed separately. Do not install directly from this branch without qualification.

Fresh local smoke on Linux Node 22.16.0: `node --test tests/drone-bay.test.cjs tests/pve-missions.test.cjs tests/buffered-writes.test.cjs` — 28 passed, 0 failed. No full live Windows/server or combined-mod run. No CI/CD dispatch.
