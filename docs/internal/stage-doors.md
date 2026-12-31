# A normal map's stages are open: internal notes

A payload or attack and defend map keeps its later stages shut until a point falls. No point falls in an Expedition, but robots spawn all over the map and TF2's bots plan their way through shut doors, so they walked into the same doors again and again (#1007). On a normal (AOT) map with two or more control points, `exp_doors.inc` opens the way at each round start and wave start:

- A shut door that a way of the nav mesh goes through opens and stays open. So does one where the mesh stops close by on both sides (it was made with the door shut), and the upper half of a two-part gate. It gets another name after that, so no map trigger shuts it again. A door that opens by itself for everybody, from both sides, keeps working as it does.
- A wall that the map itself takes away when a point falls (`prop_dynamic` or `func_brush`) is hidden and no longer solid, and the frame around it gets the map's "open" animation. Signs, coffins and other props stay: only a slab up to 32 units thick, 64 wide and 80 high counts.
- Doors and walls within 48 units of a spawn room stay as they are. They are that team's gate.

The server log has one line when something was opened, `Renown stage doors on <map>: opened <n> doors and took <n> walls out of the way for this Expedition`. Missions, Attack on Teufort and MvM maps are left alone. The rules are in `exp_door_rules.inc`.
