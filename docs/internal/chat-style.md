# Renown chat style

One voice for every server line on Missions, Expeditions and Attack on Teufort.
Every player-facing chat line prints through
`game/tf/addons/sourcemod/scripting/include/renown_chat.inc`. Plugins Renown
ships prebuilt (Attack on Teufort, Defender TFBots) are restyled or
silenced in game by `renown/chat_filter.inc`.

## Look

| Part | Colour | Use |
| --- | --- | --- |
| `{cmd}` | TF2 BLU chat blue `#99CCFF` | Every command and link: `{cmd}!renown{reset}`, `{cmd}renown.tf/records{reset}` |
| `{value}` | Green `#99CC66` | Highlights that are not a reward: numbers, names of contracts, missions and players. Two per line at most. A reward wears its TF2 quality instead (`{xp}`, `{item}`, `{title}`, `{spell}`, a grade). |
| `{error}` | TF2 RED chat red `#FF4040` | Only the reason something failed |
| `{ahead}` `{behind}` `{gold}` | green, red, gold | Run timer splits |
| text | TF2's own chat colour | Everything else |

No tag in front of a line: the message alone is clean enough. Never write
`[Renown]`, `[AOT]`, `[SM]`, `Renown:` or any other prefix in the text; the
filter strips them from other plugins' lines too. Never use `{value}` for a command.

## Length: one line, always

TF2's default chat box fits about 56 characters, so the text, with names and
numbers filled in, is 56 characters or less.
`bun run check:chat` counts every line (`%N` as 16, `%s` as 14, `%d` as 4).

## Copy

- One idea per line. Never split a line into two chat lines.
- Plain words, sentence case, no trailing period, no exclamation marks in
  prose (a `!command` is fine). No em dashes, no "Note:", "Hey", "Please",
  "Don't forget", "You can now", "Tip:".
- Lead with the thing: "Contract done: {value}%s{reset}".
- Commands as the action: "{cmd}!renown{reset} for your career".
- Links are short renown.tf paths with no scheme and no query string, such as
  `renown.tf/records`. Tracking tags stay behind a redirect: `renown.tf/host`
  sends players to the live Alchemy campaign with its UTM tags.
- Keep TF2 words: merc, wave, robots, credits, Mann Co., BLU, RED.

## Where long or internal text goes

- Usage, lists, help, debug dumps: `RenownConsole(client, ...)`, the asker's
  console, plain, no length limit.
- Internal state, debug, "lineup changed", sync notes, anything a player cannot
  act on: `RenownChatLog(ADMFLAG_GENERIC, ...)`, server log and admin console.
- Command answers: `RenownReply`.

## Adverts

`configs/renown_adverts.cfg`: one line every `renown_adverts_interval` seconds
(300 by default), never during an MvM wave, never within a minute of a join
greeting or of the last line, so lines never stack.
