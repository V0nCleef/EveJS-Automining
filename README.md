# AutoMining for EveJS

Give each pilot a job in your local EveJS fleet. Mine ore, ice or gas, send a hauler for pickup, run mining boosts or keep a combat pilot on standby. **Lyra** can let you know when a pilot needs help or a delivery is complete.

[Download AutoMining](https://github.com/V0nCleef/EveJS-Automining/releases/latest) · [What's new in 1.2.49](CHANGELOG.md) · [EveJS Launcher](https://github.com/V0nCleef/evejs-launcher/releases/latest) · [Report a problem](https://github.com/V0nCleef/EveJS-Automining/issues)

![AutoMining Jobs with Mining, Hauling, Boosting and PvE cards. Hauling is saved and Lyra is asleep.](screenshots/jobs.png)

**Already using AutoMining?** For Living Universe 261223.1, update the launcher first, then update AutoMining to 1.2.49. As of 1.2.46, manual drone recalls pause automatic launches. Choose **Start / Resume** to bring drones back out at the same site. The four jobs still keep separate settings.

*These screenshots show an example pilot on a local Windows EveJS server. Open any image for a closer look. Alerts marked SAMPLE come from the in-game test button.*

## Install or update

Use **EveJS Launcher 2.0.0 or newer** with a matching EVE client. Choose the correct playthrough. Close the clients, stop Game and Market, then back up your save and mod settings.

| Your setup | In Launcher → Mods |
| --- | --- |
| First install | Download `AutoMining-1.2.49.zip` from the release assets. Choose **Add ZIP**, review the package, enable AutoMining and apply the change. |
| Native update from 1.2.47 | Choose **Check mod updates**, review AutoMining 1.2.49 and select **Update**. |
| Managed Docker update from 1.2.47 | Stop the whole managed project. Choose **Check mod updates** and review the changed helper inputs before approving the update. If the launcher blocks it, keep your current installation and check the reason. |

Restart the server and log in again. Open **MODS → AutoMining** in game or type `!automining` in local chat. If you use Shared Mods, refresh the server profile after the update.

<details>
<summary>Supported versions and a missing menu</summary>

The package lists EveJS **261130.2**, **261126.2**, **261125.3**, **261115.2** and **261108.1**. The screenshots use 261130.2 with EVE 24.02 build 3724492. The launcher offers Native and Docker Compose on Windows and Linux.

If the menu is missing, check that AutoMining is enabled on the playthrough you launched. Restart Game and sign in again. If the server log reports an unsupported `miningRuntime.js`, check the installed EveJS files against the matching release. AutoMining leaves an unrecognized mining runtime alone.

</details>

## Your first mining run

1. Fit a mining laser, fly to a belt and open **Jobs → Mining**. A Venture is a good starting ship.
2. Keep **Lock targets automatically** on. Leave **Approach out-of-range ore** off if you want to stay put.
3. In **Mining Filter**, choose what to mine. Put your first choice at the top or leave the filter empty for any compatible resource.
4. Choose **Start / Resume**. Open **Statistics** to follow the run or **Stop** to pause it. Stopping one laser manually leaves that laser paused until you resume.

![A Venture running two mining lasers in an asteroid belt](screenshots/venture.png)

**Apply settings** saves your edits without starting a stopped job. **Reload** discards your draft. If you switch jobs, check the saved job and the draft before starting.

<details>
<summary>Choose targets, set priorities and use the surveyor</summary>

Your resource order and ore grade come first. Within a grade, **Target priority** decides which rock to try. Volume priorities need a Mining Surveyor or a built-in equivalent. With approach enabled, the ship can move to a better target in the current belt.

![Mining controls for target locks, approach, priority, survey and compression](screenshots/mining.png)

Pick **Scordite (group)** for IV → III → II → base. Pick **Scordite** for base only. On **Mining → Laser targeting**, **Spread** (default) assigns separate rocks in filter and grade order. With one III and two II rocks in range, three lasers take III, II and II. Excess lasers can share. **Focus** puts compatible lasers on the same best asteroid. The mining drone setting stays independent.

With **Approach out-of-range ore** on, Spread looks for a position that covers more separate rocks with the fitted lasers, then prefers better filter entries and grades. It can keep mining in transit. With approach off, only targets in range are used. With a filter active, AutoMining checks for better targets every five seconds. Native cycles can take time to finish.

Choose a resource to add or remove it. Select an entry on the right and use **Move up** or **Move down** to change its priority.

![Mining Filter with the Veldspar group first and controls to change the order](screenshots/filter.png)

</details>

<details>
<summary>Launch a drone group and set up an emergency retreat</summary>

Create named groups in the ship's Drones window and use **Drones → Refresh groups** in AutoMining.

If you cancel a warp while queued or aligning, AutoMining pauses automatic drone launches for 10 seconds so you can pick another destination. You can still recall drones, launch them manually or warp immediately. A completed warp resumes normal arrival checks.

Use **Return to Drone Bay** from the drone menu or press **Ctrl+R**. Recalling even one drone pauses automatic launches and drone orders for this ship. Choose **Start / Resume** to resume here, or warp to a different mining site with resources. Mission pockets with mineable rocks count. Returning to the same field, docking, visiting a gate or warping to empty space keeps drones on hold. Automatic recalls and Return and Orbit leave this setting alone. The hold applies to the current ship and pilot session.

For fighters only, leave **Launch drones on arrival** and automatic mining orders off. Enable **Rat response**, select **No mining group (fighters only)** and choose your fighter group. Apply settings. While Mining is running, fighters launch when belt rats appear and return after the grid clears.

If you also use mining drones, select a separate mining group to recall before combat and restore afterward. Use **Mining drones** for mining orders. **Launch drones on arrival** is independent. If the fighter group is also your normal arrival group, it stays out after combat.

![Drone groups for arrival, combat switching and recall before warp or docking](screenshots/drones.png)

If a group stays empty after refreshing, check ownership and the active ship. Close EVE before using **Launcher → Settings → Recover drone groups**. If the launcher can't verify membership, rebuild the group in EVE.

In Mining and Boosting, choose the station and storage under **Unloading**. Your retreat also uses that destination. Set shield and armor thresholds under **Defense**. **Armor retreat can leave drones behind.** It orders them home and warps immediately.



</details>

## Lyra and event pop-ups

Click Lyra's portrait or the **Lyra** button. She sleeps when the job is idle. You can hide the portrait and still open her settings with the button.

| Event pop-ups | What you see |
| --- | --- |
| **Off** | No AutoMining pop-ups. Normal job messages stay available. |
| **Important only** | Emergency retreat and jobs that need attention. |
| **Custom** | Choose any of ten events, including drone changes, jettison, fleet deliveries and PvE calls. |

![Lyra in Custom mode with four routine notifications selected and controls for uniform, size, duration and motion](screenshots/lyra.png)

Try **Sample event → Test pop-up** even with event alerts set to **Off**. Keep Lyra enabled for your pilot and AutoMining, and unmute the mod first. A sample leaves your ship and cargo alone. **Move Lyra** lets you drag her into place and **Save position**. Right-click her portrait or a pop-up to mute just AutoMining for this pilot.

<details>
<summary>See two sample alerts and choose a different uniform for each pilot</summary>

| PvE reinforcement dispatch | Fleet hangar delivery |
| --- | --- |
| ![Sample alert when a pilot accepts a reinforcement call](screenshots/dispatch.png) | ![Sample alert after a fleet hangar delivery](screenshots/delivery.png) |

**Uniform → Auto** follows the faction selected in the launcher when available. Otherwise Lyra follows the pilot's faction, with Opal as the fallback. Choose **Pilot faction** to ignore the launcher choice, or pick Amarr, Caldari, Gallente, Minmatar or Opal for that character.

Lyra settings save immediately. If you also use NPC Market Buyers, both mods share her position, uniform, size, duration and motion on that character. Each mod has its own pop-up controls.

</details>

## Boosting and unloading

**Boosters → Industrial Core** has two separate jobs. **Cycle fitted compressor** runs the module while the Industrial Core is active. **Compress resources aboard** uses an accessible compressor in range to compress eligible stacks on your ship.

Under **Fuel restocking**, choose the station and storage, then select **Refresh storage**. Read the Heavy Water count and withdrawal access separately. The count covers direct stacks in the selected hangar or corporation division. It excludes containers.

**Unloading → Unload at station and return** is optional for Boosting. Set the destination, storage and threshold. The trigger checks the dedicated mining or ore hold, excluding cargo and the fleet hangar. The booster waits for the core cycle to finish and checks the hold again before departing. Hauling keeps its own pickup and drop-off settings.

## Ore handling and hauling

Choose **Ore handling** to keep resources aboard, unload and return, fill a jetcan, request pickup or transfer to a booster. Set the hold percentage that triggers the action. **Jettison now** uses your saved settings, so apply any changes first.

![The Venture's Ore handling panel and Lyra confirming a successful jettison in space](screenshots/jettison.png)

*The Venture moved 471 units of ore into a private jetcan in this run. Lyra confirmed the transfer once.*

<details>
<summary>Why does Jettison now need a dedicated hold?</summary>

AutoMining takes ore and ice from a dedicated ore or mining hold. A ship like the Vexor can mine into ordinary cargo, but AutoMining leaves that cargo aboard. An amber **!** explains the refusal.

![Vexor showing the amber warning that jettison requires a dedicated ore or mining hold](screenshots/warning.png)

</details>

<details>
<summary>Pair a miner with a Miasmos</summary>

1. On the **hauler**, choose **Hauling → Enable shared hauling**. Select the transport station and storage, then choose **Start / Resume**. The standard Miasmos uses its mining hold.
2. On the **miner**, choose **Mining → Ore handling → Request fleet pickup**. Apply the settings and start the job. Use **Request pickup now** for an immediate request.
3. Check **Current job and queue** on the hauler. An available hauler takes the request. Loose cans without a request stay where they are.

![Hauling controls with a transport destination, unload thresholds and the pickup queue](screenshots/hauling.png)

</details>

<details>
<summary>Deliver ore and ice to a booster instead</summary>

On the boosting pilot, open **Boosters → Fleet ore collection**, enable **Receive fleet ore** and select the forms you accept. On the miner, choose **Put into booster's fleet hangar**. Check fleet access and free space. White Glaze and other ice are eligible too.

![Fleet ore collection controls for receiving compressed and uncompressed resources](screenshots/boosting.png)

</details>

## Fleet Command and PvE

The **fleet boss** gets an extra **Fleet Command** window. Select pilots, then set a temporary mining order, filter or mining drone order. Use **Recall drones** to bring drones back or **Stop + recall drones** to stop the selected jobs too. Stopping or leaving the fleet restores the pilot's personal settings.

![Fleet Command showing pilot selection, temporary mining orders, fleet actions and the order log](screenshots/fleet-command.png)

<details>
<summary>Set up a patrol, escort or standby pilot</summary>

Choose **Jobs → PVE → Assignment**. Use **Belt patrol** to pick a belt, **Fleet escort** to follow a fleet, or **Reinforcement standby** to wait for a call. Check **Weapon range** and **Ammo** before starting. For a notification when the standby pilot answers, enable **PvE reinforcement dispatch** in Lyra's **Custom** list.

![PvE assignment set to Belt patrol with belt search and standby availability](screenshots/pve.png)

</details>

## Help

[Open an issue](https://github.com/V0nCleef/EveJS-Automining/issues/new) with your AutoMining and EveJS versions, launcher version, operating system, Native or Docker setup, ship, job and the exact message. Mention whether you were docked or in space. Crop out account details, chat and personal paths before attaching screenshots.
