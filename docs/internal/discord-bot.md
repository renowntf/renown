# Discord bot: internal notes

Not built into the site. Written 7 Dec 2026 for the docs audit (D-09).

## Why the player guide has no Discord bot page

The player guide documents only what a player can use today (D-03). The bot is not live:

- `apps/discord` holds the slash commands, their handlers and embeds, with tests: `/rank`, `/leaderboard`, `/profile`, `/stats`, `/live`, `/playlist`, `/locker`, `/equip`, `/unequip`, `/link`, `/unlink`.
- No route serves Discord's interactions. `packages/env/src/server.ts` names `apps/server/src/discord`, which does not exist, and nothing outside `apps/discord` imports `handleInteraction`.
- `/link` and `/unlink` answer "opens soon": the Discord to Steam link flow is security-owned and not built.
- renown.tf links to no Discord server or bot invite (checked on the live home and /brand pages, 7 Dec 2026). The site only offers "Copy link, for Discord or Steam chat" on its share bars.

## When the bot ships

Write a short player page (`apps/fumadocs/content/docs/discord-bot.mdx`, listed in `meta.json` under "Items and people") from the commands in `apps/discord/src/commands.ts`. Say what each command shows, the `player` option (Steam profile link, SteamID64, vanity name or a linked mention), that refusals only show to the caller, and how to add the bot. Link it from the Stats page.
