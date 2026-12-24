# AutoMining for EveJS

[Back to the guide](README.md) · [Release history](https://github.com/V0nCleef/EveJS-Automining/releases)

## 1.2.49

- Choose **Spread** or **Focus** under Mining → Laser targeting. Spread now assigns lasers to different asteroids in grade order before sharing. Focus concentrates compatible lasers on one rock. Both work independently of mining drones.
- With automatic approach enabled, Spread looks for a shared firing position using the range of each miner. Lasers can keep working while the ship moves.

- Mining Filter and Fleet Command now offer groups for all 28 graded ore families and four graded ice families in the current catalog. You can still select a single grade or just the base.
- Active miners recheck for higher priorities every five seconds. Existing filter lists stay in place.

## 1.2.47

- Restores AutoMining startup on Living Universe 261223.1 (bundle 32). LU handles its own NPC cargo saves and player mining transactions.
- Install the matching launcher update first. Previously supported Classic and LU mining runtimes remain supported.

## 1.2.46

### Keep drones in the bay when you change your mind

- Cancelling a queued warp or alignment now pauses automatic launches for 10 seconds. You can pick a new destination immediately.
- Using **Return to Drone Bay** from the drone menu or **Ctrl+R** pauses automatic drone launches and orders, even if you only recall one drone. Use **Start / Resume** to resume at the same spot, or warp to a different belt or mining site with resources. Mission pockets with mineable rocks count.
- **Rat response** can now use just a fighter group. Leave automatic mining orders off and select **No mining group (fighters only)**.

### Unload ore from a cargo bay

- On ships without a dedicated hold, including the Ibis, **Unload and return to mining** now tracks cargo space and unloads mined resources. Other cargo stays aboard. Ships with a dedicated hold still use it.

## 1.2.43

### Stay together between belts

- Automatic fleets keep their leader and membership when pilots arrive at different times. A pending invite no longer turns an arriving pilot into a replacement leader.
- Automatic drone launches pause while the fleet prepares to leave, including the wait for an Industrial Core cycle and the interval before warp begins. Earlier unclaimed launch requests expire.

### Set up your booster

- Mining and Boosting now have an **Unloading** page. Boosters can unload at a station and return when their dedicated hold fills. This starts disabled.
- **Refresh storage** shows Heavy Water and withdrawal access for the selected hangar. Changing the source clears the old result.
- Separate captions explain compressor cycling and resource compression. Toggle labels on the Boosters and Fleet pages no longer print over each other.

### Find your job and settings

- Choose Mining, Hauling, Boosting or PvE from the new Jobs screen. Search for a setting, see which job is saved and review your draft before applying it.
- Use the redesigned Fleet Command window to give selected pilots temporary mining, filter and drone orders. Personal settings stay saved.
- The window opens with a loading screen while the first controls and artwork get ready. Job artwork follows the selected theme.

### Meet Lyra

- Select a **Sample event** and press **Test pop-up** even if event notifications are off. Testing leaves your preferences unchanged.

- Lyra appears in the menu and sleeps while your job is idle. Event pop-ups start **Off**. Choose **Important only** for retreats and jobs needing attention, or choose individual events in **Custom**.
- Get a notification when you jettison ore or ice, approach a fleet booster, finish a fleet hangar delivery or answer a PvE reinforcement call.
- Pick a uniform per pilot, move Lyra by dragging her, adjust size and duration or turn animation off. If you also run NPC Market Buyers, right-click Lyra to mute either mod's pop-ups separately.

### Keep your pilots and cargo separate

- **Jettison now** explains when a ship lacks a dedicated ore or mining hold. A failed transfer leaves ordinary cargo aboard and sends no success alert.
- AutoMining checks the pilot and ship before acting. A disconnected pilot or a stale ship assignment cannot take over another pilot's job.

### Before updating

Use **EveJS Launcher 2.0.0 or newer**. Close EVE, stop Game and Market and back up the playthrough and mod settings. Open **Mods → Check mod updates**. Native and Managed Docker both support the update from 1.2.39. On Docker, stop the entire project and review the changed launcher helper before approving. Restart and log in again.

## 1.2.39

Reduced background work while the window is open. Destination and settings edits now survive the first save after switching jobs. Thanks to **Scarlet Red** for reporting the recurring pauses.

## 1.2.38

Fixed White Glaze and other ice being skipped during jettison and fleet hangar transfers. Thanks to **gasStationGuy** for the detailed report.

## 1.2.37

Individual mining lasers can stay paused while the others keep working. Thanks to **xrizonx** for the controller and target planning changes in [PR #3](https://github.com/V0nCleef/EveJS-Automining/pull/3).

## 1.2.36

Added support for EveJS 261130.2 and EVE 24.02 build 3724492 while retaining the earlier supported EveJS releases.
