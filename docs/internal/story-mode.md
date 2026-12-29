# Story mode: design note and prototype

Issue: renowntf/renown#235. The prototype is off on every server.

## What a story mode would be

- **A story is a side activity of a normal run, not a mode of its own.** The
  mission, the robots and the waves stay as they are. A character on the map
  gives the squad one small job between or during waves.
- **The squad shares it.** One merc talks, any merc does the next step, so
  nobody waits for one player.
- **Chapters are short.** One chapter is one map and three to five steps
  (talk, fetch, carry back, hold a place, take down one robot). A season tells
  its story over several maps.
- **Text is chat and one line on the HUD.** No voice lines and no cut scenes:
  they stop a wave game.

## Can CBaseNPC carry it?

Yes for characters who walk or fight, but the first chapters do not need it.

| | Plain props (the prototype) | CBaseNPC |
| --- | --- | --- |
| Stands, plays an animation, talks | ✓ | ✓ |
| Walks, follows, fights | — | ✓ |
| Extra extension on every game server | — | ✓ |
| Needs a nav mesh | — | ✓ |

CBaseNPC is a SourceMod extension with its own gamedata. A TF2 update can
break it until a new version is out, on every server that loads it. So: start
with props, and add CBaseNPC only when a chapter needs a character who walks.

## The prototype

`renown/story.inc` (steps), `story_npc.inc` (the props), `story_rules.inc`
(the rules alone). Only on `mvm_decoy`: an Engineer stands on the map and
wants his ammo crate back. Call MEDIC (E) next to him, walk to the crate,
bring it back, call MEDIC again. It pays nothing and saves nothing.

| Setting or command | Default | Meaning |
| --- | --- | --- |
| `renown_story` | `0` | 1 lets an admin start the story on `mvm_decoy` |
| `sm_renown_story start`, `stop` | | Admins: start or stop it. Alone: the step it is at |

A lost wave, a new round or a map change ends the story and removes its props.

## Checks

- Rules: `story_tests.inc`, in the unit suite.
- In game: `gh workflow run plugin-check.yml -f check=story`. A stand-in merc
  plays it from the first step to the last.

## What the owner decides

Whether Renown gets story content at all, and who writes it. The next step
would be one chapter for one Expeditions map.
