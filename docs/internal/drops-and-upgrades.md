# Drops and upgrades: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Every charged robot is an existing MvM/TF2 bot with a server-side overlay, not a fake enemy replacement. In Expeditions, Renown rolls the charge class shortly after the bot's `player_spawn` event, adjusts its health, size and damage (and its fire rate and movement when TF2Attributes is available), and may teleport that same bot to a random cached navigation hiding spot. The candidate is ground-snapped and full-hull traced before use, so staging-room anchors and blocked positions are rejected. The map's MvM wave still owns the population, route, bomb, and lifecycle.

## Charged robots

| Class | Tint |
| --- | --- |
| Overcharged | Electric blue `#5E98D9` |
| Australium | Gold `#FFD700` |
| Cursed | Purple `#8650AC` |

The class is also in text over the robot's head, with a Cursed robot's two
Curses on a second line (`robot_labels.inc`). It is one `point_worldtext` for
each robot: TF2 gives an entity one colour for its whole text, so the Curses
have the class's colour. An entity goes to the next charged robot when its own
is gone, and all of them are removed after the wave.

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_robot_labels` | 1 | 0 turns the labels off |
| `renown_robot_labels_max` | 24 | Most labels at once (32 is the limit) |
| `renown_robot_labels_reserve` | 400 | No new label with this many free edicts or fewer |
| `renown_robot_labels_size` | 7.5 | Text size at normal robot size, grows with the robot |
| `renown_robot_labels_gap` | 4 | Units between the head and the text |
| `renown_robot_labels_orientation` | 1 | 1 faces the viewer, 2 faces the viewer but stays upright |

Each Expedition wave ends with one log line: `Renown robot labels, wave 3: 12
shown, 5 at once at most, 0 skipped, 912 of 2048 edicts at most`. Skipped
robots got no label because of the cap or the reserve.

## Arrival and random placement

The `teleporter_mvm_bot` particle starts only after an existing MvM bot's
`player_spawn` event. The same bot is moved to a random cached navigation
hiding-spot origin (with no teleport fallback when the map cache is unavailable),
then the particle is removed after 1.15 seconds. Ground-snapped locations are
deduplicated in SQLite and sampled again over time; a short post-teleport check
uses `FL_ONGROUND` and retries another validated location up to three times.
Renown never invents a free-world coordinate or a fake enemy to represent a charged robot.

## Token drops

Renown uses the seven supplied `robotarm_*_gem.mdl` workshop models as
representative token pickups: iron, bronze, silver, gold, platinum, donator
rainbow, and donator. The pickup is a `tf_halloween_pickup`, TF2's plain
pickup that wears any model, with an `item_bonuspack` fallback. It is never an
`item_teamflag`: TF2's MvM HUD shows everyone an intelligence icon for each flag
on the map. The server precaches the gems, chooses one from
the token quality band, applies a bounded random `modelscale`, and associates
the entity with one SQLite drop record and a picker-only touch path. The player
who picks it up is told exactly which class/weapon token and quality was
secured; damage, proximity, and team membership do not grant it retroactively.

## Stars

Missions and individual waves have five-star records. Time thresholds are
Mission/map and wave specific; the fastest valid outcome gets five stars.
Stars pay XP, and all XP fills the season pass. The paid shop never grants a token or upgrades a
combat stat.

## Spells and skeletons

Magic spells are enabled in Expeditions only (expedition_extras.inc turns
`tf_spells_enabled` on for Mode_Expedition and off otherwise), plus `tf_halloween_unlimited_spells`. Players can find native `tf_spell_pickup`
books, earn a persistent spell token, and equip one type through the Renown
spell slot. The Halloween loop also places random `tf_zombie` skeletons with
the stock skeleton/zombie presentation around valid map spawns.

The Civilian model from the existing Titan server asset set is used for the
human-side Engineer escort objective. Seasonal model assets are precached at
map start, including the stock skeleton model used by the Halloween loop, and
the active seasonal announcement is delivered through both `game_text_tf` and
`KeyHintText`.

Trails Chroma supplies cosmetic trails, auras, and sheens.
Renown's own revive code lets every class revive at the MvM marker.
