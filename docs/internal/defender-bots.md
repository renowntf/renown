# Defender Bots: internal notes

The bots in the mercs' empty seats: our build of Defender TFBots
(`third_party/defenderbots`), added by the squad fill (`renown/squad_fill.inc`,
`renown_squad_fill`, on by default).

## The side they fill

Always the mercs' side, with one seat kept free for a merc. That is RED, but
BLU on an Attack mission and in Invasion (`renown/squad_fill_blu.inc`, #346):

- Renown sets `sm_redbots_manager_team` to 3 (BLU) for the mission, and back to 2 (RED) at map end and when the plugin unloads.
- AOT sends every bot on BLU to RED. A fill bot is marked with AOT's own `aot_test_human` as it joins, so AOT keeps it on BLU, waits for its ready and lets it attack.
- When a round starts over, TF2 moves BLU to spectator and AOT brings back only the humans. The marked bots left there are kicked and new ones are added about 5 seconds later.
- Without the setting (an older Defender Bots) or the command (another AOT), an Attack mission gets no fill.

The server log says `Renown squad fill adds 4 Defender Bots to BLU (...)`, one
`Renown squad fill: a Defender Bot takes a BLU seat (Attack mission)` for each
bot, and `Renown squad fill: 4 Defender Bots left BLU and are replaced`.

## Votes and line-ups

Defender Bots has player commands of its own: `!votebots`, `!requestbot`,
`!playwithbots`, `!redobots`, `!viewbotlineup` and more
(`g_RenownBotVoteCommands` in `renown/squad_fill.inc`). They switch on its own
manager, which would fill the seat squad fill keeps open, or they show a line-up
that fill does not use. While fill is on, each answers "Bots fill the empty
seats on their own here" and does nothing, and chat does not name
`!viewbotlineup`. With fill off (a plain Expedition, or `renown_squad_fill 0`)
they work as before. The staff commands (`sm_addbots`, `sm_purgebots`,
`sm_botmanager_stop`) always work.

## Holding the line

A bot that attacks used to walk at the robot nearest the bomb wherever it was,
up to the robots' spawn. Now it decides once a second
(`redbots3/behavior/holdline.sp`, #68):

- It chases a robot that is near a merc, or no further from the hatch than the foremost merc. Else it takes the nearest robot that is.
- With no such robot it goes back to the nearest merc, or to the hatch when no merc is out, and shoots what it sees from there.
- Hurt with a robot close by, or alone next to a giant, it falls back to a Medic, a teammate or the hatch, if that is further from the robot than it is. Never while Ubered.
- When the bomb is about to go in, everyone fights.

It adds no route search: the way back uses the attack's own, less often.

| Setting | Default | What it does |
| --- | --- | --- |
| `sm_redbots_manager_hold` | 1 | 0 = bots attack as before |
| `sm_redbots_manager_hold_think` | 1.0 | Seconds between two decisions |
| `sm_redbots_manager_hold_leash` | 1200 | How close to a merc a robot must be |
| `sm_redbots_manager_hold_follow` | 350 | How close to a teammate a bot stops |
| `sm_redbots_manager_hold_hatch_range` | 2000 | How far from the hatch bots go with no merc out |
| `sm_redbots_manager_hold_danger` | 1000 | A robot this close counts as danger |
| `sm_redbots_manager_hold_support` | 800 | A bot with no teammate this close is alone |
| `sm_redbots_manager_hold_hurt` | 0.4 | Share of health to fall back below |
| `sm_redbots_manager_hold_recovered` | 0.7 | Share of health to fight again from |
| `sm_redbots_manager_hold_fallback_time` | 8 | Seconds a bot falls back at most |
| `sm_redbots_manager_hold_fallback_cooldown` | 12 | Seconds before it falls back again |

Bots that go for a tank or for credits, and Engineers, Medics, Snipers and
Spies at their own work, do not hold the line.

Each wave with bots in it writes one line to the SourceMod log
(`redbots3/wavereport.sp`), such as
`Defender Bots: wave 3 lost after 212 s, 4 bots, 9 bot deaths (6 alone), 3 merc deaths, 14 holds, 5 fall backs, 4 out of spawn at the start, 1 sentries built, 0 put on the mesh`.
Compare the deaths with `sm_redbots_manager_hold` 0 and 1.

## Points, tanks and giants

- **A control point the robots can take** gets one bot as its guard (`behavior/guardpoint.sp`). A bot that finds no way to the point fights on and looks again after 10 seconds.
- **A tank** keeps its attackers until it is gone. A bot that left for health or ammo checks that its target is still a tank when it comes back (`behavior/attacktank.sp`).
- **A giant** is hit by a Scout that carries the Fan O'War, so the team does more damage to it (`behavior/markgiant.sp`): not in the robots' spawn, not while it is invulnerable, and at most once in 30 seconds for each Scout. Credits go first.

## Maps with a gap in the bot mesh

Some Workshop maps have a mesh the bots cannot use everywhere (#1004). The bots
get over it by themselves (`redbots3/meshgaps.sp`); the map's file stays as its
author made it, and a map with a whole mesh plays as before.

- **No mesh where bots spawn (Area 52).** A moment after each spawn, a bot off the mesh is put on one of the six nearest areas that lead to the hatch. The log says so once for each map.
- **No bomb drop marks (Spacepost).** TF2 marks where a bomb can drop, and Engineers build only there. With no mark on the whole map they build where there is a way to the hatch and to themselves. The log says so once for each map.
- **A station with no mesh in front of it.** A bot that stands still for 4 seconds on its way to a station, or walks for 40, shops from where it is.
- **No room at a build spot (Coaltown, #1006).** Before a wave an Engineer is put straight on its build spot. On a slope or next to a prop the middle of that spot can be inside the ground, and a bot put there never moves again. So every bot that is put somewhere needs room to stand (`FindStandingSpot`); an Engineer with no room there walks.

The wave line in the log shows if it works: every bot out of spawn at the start,
and sentries built when there is an Engineer.

## Shop

The Defender Bots on the mercs' side (the squad fill, `third_party/defenderbots`) pick up credits and shop at the upgrade station by themselves, but at random: they spent everything on upgrades and bought a canteen last with what was left, which was only ever enough for Recall. Renown steers it through the commands the bots send, without changing their plugin (`renown/bot_shop.inc`, `renown_bot_shop`, on by default):

- At the station, the price of a canteen that suits the class is held back from the bot's cash: crits or uber for Soldier, Demoman, Heavy and Pyro, uber for Medic and Spy, uber or crits for Scout, crits or ammo for Sniper, building upgrades or ammo for Engineer. A class with two takes the one the fewest teammate bots carry, so the team gets a mix. One charge, a second from 1600 credits on crits, a third from 2400. A bottle that still has charges gets more of the same.
- Each upgrade the bot buys becomes the next one it can afford on its class's list (`g_RenownBotShopPlans`), in turn, so the cash is spread: damage, clip and reload first, then health regen and resistances. One TF2 turns down (at its cap, or for a weapon the bot does not carry) is skipped for the rest of the visit.
- When it readies, the held cash buys that canteen. Renown sells it, not TF2: TF2 sells canteens only for the bottle in a merc's loadout, and bots have none, so Renown gives the bot a Power Up Canteen and puts the charges in it (again after every refit, so they last a respawn). A canteen top-up Defender Bots buys later is sold the same way, more of the same kind only.
- A bot uses its canteen in the wave: Defender Bots notes what the bottle holds at the end of each visit. An Engineer uses building upgrades with a robot in view, when its sentry is below level 3 or below half health.
- A bot shops once in each break, then goes to its post and stays there. It goes back to the station only when it got more cash since, or spawned again. It is not ready before every merc is, so "not ready" does not send it back.
- An Engineer with no sentry and less metal than a new one costs (130, or 100 with the Gunslinger) fetches metal first.
- The canteen part needs TF2Attributes loaded (to set what the bottle holds; Defender Bots needs it too). Without it, no cash is held back, no bottle is given, and only the upgrades are steered.
- A credit pack within `renown_bot_cash_reach` units (200) of a bot, on its floor and in its sight, is moved onto it and picked up, as a merc walking over it would.

Prices and the station's numbering come from the upgrades file TF2 uses (the map's own, else `scripts/items/mvm_upgrades.txt`). The test build's `sm_renown_test_botshop` (`bun run test:plugin -- --live botshop`) walks a stand-in Soldier through a visit and a pickup on mvm_decoy.
