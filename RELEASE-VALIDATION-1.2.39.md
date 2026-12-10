# AutoMining 1.2.39 validation

Reduces repeating work while the AutoMining window is open. Unchanged state
polls fetch the visible panel's details instead of rebuilding hidden fleet,
PVE, transport and industrial views and rediscovering saved storage containers.
Statistics and background readiness/heartbeat requests opt into compact replies.
PVE readiness retains current PVE job/offer/ammo details. Initial reads, Reload,
changed settings revisions and older companions retain complete responses.

Hidden panel data is preserved without rendering it. Switching panels requests
fresh details; unsaved drafts and settings revision checks remain in place.
Native inventory permissions, action grants, navigation nonces, mining/ice
handling and exact native-source guards are unchanged.

The first save after switching jobs also preserves explicitly edited values
that happen to match an inactive job's old values. Previously, a selected haul
destination could be replaced by the target job's default. Updated companions
identify their selected draft; legacy companions retain their existing profile
selection behavior. The server still validates settings, revision and permissions,
rejects mismatched draft jobs, and owns the saved profile archive.

Focused automated verification: 198 server cases, 70 Python worker cases,
33 login cases and 3 fleet cases pass, plus authored HUD behavior controls.
Workers include native marshal roundtrips. The retained legacy third-party login
coexistence control uses its exact original native-source fixture; no hash guard
was widened. Authored controls are not native rendered-client evidence.

An actual local Windows Native EveJS 261130.2 / client 3724492 comparison used a
synthetic pilot and more than 2,000 real station-hangar items. The earlier 1.2.39
polling candidate made zero hidden heavy-panel render calls over 14 Mining polls;
public 1.2.38 made 80 over 16 polls. Mean Python Refresh time was 5.56 ms versus
10.06 ms in these short consecutive samples. These are not GPU frame times or
a statistically controlled FPS benchmark. Mining/Fleet/Statistics rendering,
unsaved edits through polls/tabs, Reload and Miasmos Hauling eligibility passed.
The final package was then checked in the copied EveJS client: a first switch
from Mining to Hauling, current-station selection and a single Apply retained
the Miasmos destination. Reload and reopening retained it too. The loaded client
save function was checked for the new draft marker. Save/restart, legacy and
rejection controls also passed. Only disposable world/settings files were used.

Actual installed-package headless Native controls compared full versus compact
requests on the same server/world: 360 versus zero inventory listings, across
40 state polls, 20 readiness rounds and 20 Statistics reads per protocol.

No actual playerbots workload or reporter save was available. No new complete
mining/hauling loop or Docker/Linux/Proton gameplay qualification is claimed.
Existing five EveJS version/backend declarations and compatibility guards are
preserved. No save migration is needed. The live installation was untouched.

This release changes host-delivered companion inputs. It does not publish an
automatic managed-Docker transition contract that would claim those inputs are
unchanged. Native updates use the normal release metadata; managed Docker users
should follow the Launcher's explicit/manual review procedure. Packaged helper
checks cover both backend declarations, not a running Docker world.
