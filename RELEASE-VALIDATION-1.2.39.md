# AutoMining 1.2.39 validation — pending client acceptance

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

Focused automated verification: 186 server cases, 70 Python worker cases,
33 login cases and 3 fleet cases pass, plus authored HUD behavior controls.
Workers include native marshal roundtrips. The retained legacy third-party login
coexistence control uses its exact original native-source fixture; no hash guard
was widened. Authored controls are not native rendered-client evidence.

The new candidate is awaiting a coordinated copied-client comparison. No public
release or new Docker/Linux gameplay qualification is claimed by this document.
Existing EveJS version/backend declarations are preserved. Live installation,
shared worlds and client files have not been modified.
