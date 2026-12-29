# Discord bot: internal notes

Updated 30 Dec 2026 (the bot is switched on; first written 10 Dec 2026). Two public values on the API switch it on: `DISCORD_APPLICATION_ID` (the Renown app is `1580484039440080898`) and `DISCORD_PUBLIC_KEY`. Slash commands need no bot token. The API reads `DISCORD_BOT_TOKEN` only to give linked members their Discord roles ("Linked accounts" in `infra/dokploy/README.md`).

## Is it on?

Three checks from outside, with no key and no sign-in:

- `POST https://api.renown.tf/api/discord/interactions` with any JSON and no signature answers 401. A 404 means the API lacks one of the two values.
- `https://discord.com/api/v10/applications/1580484039440080898/rpc` shows the app as Discord has it. In `flags`, bit 23 (8388608) is set when the app has global commands. In the bot's `public_flags`, bit 19 (524288) marks a bot that answers over HTTP.
- `https://docs.renown.tf/docs/discord-bot` is the player page.

They do not show which commands Discord holds. After a change in `apps/discord/src/commands.ts`, run the registration again (step 4 below) and look at the list in Discord.

## Off until the app's values are set

- Every Discord route answers 404 while `DISCORD_APPLICATION_ID` or `DISCORD_PUBLIC_KEY` is unset on the API: `POST /api/discord/interactions`, and `GET`, `POST` and `DELETE /api/renown/discord/link` with `POST /api/renown/discord/link/preview`.
- The link page `/account/discord` is the site's 404 while those routes are off (`apps/web/src/lib/discord-link-gate.ts`). No page on renown.tf links to it; the bot's /link hands out the address.
- The player guide's page is `apps/fumadocs/content/docs/discord-bot.mdx`. The Discord row of Linked accounts on `/account` offers to add the Renown app to the merc's own Discord account.

## How it works

- `apps/discord` holds the slash commands, their handlers and embeds, with tests: `/rank`, `/leaderboard`, `/profile`, `/stats`, `/live`, `/playlist`, `/locker`, `/equip`, `/unequip`, `/bars`, `/report`, `/link`, `/unlink`. `/bars` is the wallet: it shows the caller's own Australium bars (linked account only, ephemeral), as the site shows a balance only to the signed-in merc. `/report` opens a support ticket (`report-handlers.ts`). The API imports the handlers and runs them in process.
- Interactions (`apps/server/src/routes/discord-interactions.ts`): Discord signs every request with the app's Ed25519 key over the timestamp header and the raw body. The route checks that signature (`apps/server/src/discord/signature.ts`) before it parses anything, refuses a timestamp more than 300 seconds from the API's clock, refuses an `application_id` that is not this app's, and takes at most 64 KiB. A failed check is a 401 or 400 and runs no handler.
- Data (`apps/server/src/discord/data.ts`): public reads go through the API's own public routes in process, so the bot shows what renown.tf shows anyone, with the same data gate and privacy. A board kind with no rows is not read, and a board with no rows (worldwide or one country's) is refused, never shown empty.
- Country boards: `/leaderboard` takes a two-letter `country` option and reads `/api/renown/leaderboards?country=`. Rows without a country field are never passed off as one country's board.

## Who sees each answer

`COMMAND_VISIBILITY` in `apps/discord/src/commands.ts` lists every command as private or public, and the dispatcher (`handleInteraction`) enforces it: a private command's answer always carries Discord's ephemeral flag (64), whatever its handler returned. A command missing from the table is private. `visibility.test.ts` fails when a command has no entry or a private answer is not ephemeral.

- Private, shown to the caller only: `/link`, `/unlink`, `/bars`, `/equip`, `/unequip`, `/locker`, `/report`. Also every refusal and error of every command (no link, unknown player, outage, unknown command) and every answer to a button.
- Public, posted in the channel: `/rank`, `/leaderboard`, `/live`, `/playlist`, `/profile`, `/stats`. These show the same records renown.tf shows anyone.
- A command run in a DM with the bot is answered in that DM. Outside interactions the bot writes only in DMs, from the presence service: a short card of commands when someone messages it (`dm-reply.ts`), and staff answers to that player's own `/report` tickets (`ticket-relay.ts`).

## Linking a Discord account to a Steam account

The link page alone links nothing. The Discord user who ran /link is shown the Steam account that pressed Link and makes the link with a button, in Discord, where Discord vouches for who they are. So a link page that reaches someone else (a screenshot, a forwarded address) cannot link that person's Steam account to the caller's Discord account.

1. `/link` in Discord: the bot makes a one-time code, `<nonce>.<signature>` (16 random bytes, and an HMAC-SHA256 over them with a key derived from `BETTER_AUTH_SECRET` under a label of its own), and stores only the SHA-256 of the nonce in `renown_discord_link_codes`, bound to the caller's Discord id as Discord signed it, with their name and @ name. The code works for 10 minutes; a newer /link drops the caller's open code. The answer is ephemeral: only the caller sees the "Open the link page" button to `/account/discord#<code>` and the "Finish linking" button. The code rides in the address's hash, so no server log holds it.
2. The page previews whose Discord account the code belongs to (`POST .../preview`, which takes nothing): the name and @ name, a warning to press Link only if that is the reader's own Discord account, and when the page ends.
3. Link on the page (`POST /api/renown/discord/link`): from the site's own origin only, JSON only, at most 1 KiB, signed in, with Steam on the account. A code the API did not sign is refused (400) before any read, with a constant-time compare. This only records the Steam account that asked (`askedBy`, with its site name), in one atomic `findOneAndUpdate` on "nobody asked, not used, not ended". The first account to ask keeps the code: the same account may ask again, any other account gets 410, as does a used, ended or replaced code. A typed SteamID is never taken. The page then says to finish in Discord and looks every 4 seconds for the result.
4. "Finish linking" in Discord (button `link:check`): the bot reads the caller's own open code and shows the Steam account that asked (site name, SteamID64, profile address) with "Yes, link it" and "No, not mine". Before anyone pressed Link it says so and links nothing.
5. "Yes, link it" (`link:yes:<steamId>`): one atomic `findOneAndUpdate` on "this Discord user's code, asked by this Steam account, not used, not ended", then the link is saved. So a code links once even when presses race, only to the account the caller was shown, and only by the Discord user it was made for. "No, not mine" (`link:no`) deletes the open code, so the page stops working for everyone.
6. Each button acts for the Discord user who pressed it and on their own open code only. A press on someone else's /link message is refused, and a forged press reaches only the presser's own code.
7. One Steam account links to one Discord user (unique index on `steamId` in `renown_discord_links`): linking it again moves it, and the page names the Discord user it moves from.
8. Unlink: `/unlink` in Discord, or Unlink on the page (`DELETE`, the signed-in Steam account's link only).

Ended codes are dropped an hour after they end (TTL index), so a replay within that hour is told the code was used.

## Tests

- The bot's handlers run on the fake data port with `bun test` in `apps/discord`. `visibility.test.ts` holds the private and public list; `link.test.ts` the buttons. `player-page.test.ts` fails when the player page and the registered commands differ.
- The server's `test` list runs `discord-crypto`, `discord-standing`, `discord-interactions-routes` and `discord-link-routes` on the fake database.
- `apps/server/src/discord-link-store-mongo.test.ts` runs the link store on a real MongoDB (25 Steam accounts pressing Link on one code, 25 confirms racing one code, ended, replaced and declined codes, a Steam account moving). It is skipped unless `TEST_MONGO_URL` is set. It mocks `@renown/db` for its process, so the server's `test` script runs it in a `bun test` of its own after the main list; a build pool job with `--mongo` sets the URL.
- The site's tests are `src/lib/discord-link.test.ts`, `src/lib/discord-link-gate.test.ts` and `src/components/discord` in `apps/web`, covering the page's states, its API calls and its steps.

## Switching it on, in short

1. Create the Renown app in the Discord Developer Portal (not titan.tf's app). Note its application id and public key, and make its bot token.
2. Set `DISCORD_APPLICATION_ID` and `DISCORD_PUBLIC_KEY` on the API service in Dokploy and redeploy.
3. In the Developer Portal, set the Interactions Endpoint URL to `https://api.renown.tf/api/discord/interactions`. Discord tests the signature check before it saves the URL.
4. Register the commands from `apps/discord` with `bun src/register-commands.ts --apply`, with `DISCORD_APPLICATION_ID` and `DISCORD_BOT_TOKEN` (and `DISCORD_GUILD_ID` for one server) set for that one run only.
5. For the green dot, answers to DMs and ticket answers, start the presence service (below).

## Presence (the green dot)

A bot that only answers interactions never shows as online in Discord; only a Gateway connection does. `apps/discord/src/presence.ts` is a small service that holds that one connection. It identifies with the direct messages intent only (it reads no server messages or members), answers a DM with a short card of commands, sends staff answers to `/report` tickets when `RENOWN_API_URL` and `RENOWN_BOT_API_TOKEN` are set, sets the bot's presence, heartbeats, and resumes or reconnects when Discord asks (op 7, op 9) or the connection goes quiet (no heartbeat ACK). Slash commands do not depend on it. It has no dependencies beyond Bun (`presence-gateway.ts` holds the Gateway client).

- `DISCORD_BOT_TOKEN`: required. This service, the one-off `register-commands.ts` run and the API's role sync read it.
- `DISCORD_PRESENCE_TEXT`: optional activity line, default `renown.tf` (cut at 128 characters).
- `DISCORD_PRESENCE_TYPE`: optional, `0` Playing (default), `2` Listening, `3` Watching, `5` Competing.
- `PORT`: optional health port, default `3020`. `GET /health` answers `{"connected":true}` with 200 while the bot is online and `{"connected":false}` with 503 while it connects or reconnects.

Run it locally from `apps/discord` with `bun run presence` (token in the environment, never in a file in the repo). Reconnects back off from 1 s, doubling to 60 s, with jitter, and the count resets on READY or RESUMED. Close code 4004 (bad or reset token) and 4010 to 4014 (shard, API version or intents) are fatal: one `presence: FATAL gateway close <code>` log line and exit code 1. With `restart: unless-stopped` Docker restarts it after that with its own growing delay (up to a minute), so after a FATAL line fix the token or stop the service. SIGTERM closes the connection (the bot goes offline at once) and exits 0. The token is only in the IDENTIFY and RESUME frames: never logged, never in an error, never in the health answer.

On the host it is the `discord-presence` Compose service (`infra/dokploy/Dockerfile.discord-presence`, target `discord-presence`), behind the Compose profile of the same name, so deploys do not build or start it until `COMPOSE_PROFILES=discord-presence` and the token are set. See "Discord presence" in `infra/dokploy/README.md`. Tests: `presence-gateway.test.ts` and `presence.test.ts` in `apps/discord` (fake socket and fake clock).

## Player page

`apps/fumadocs/content/docs/discord-bot.mdx` is live at `docs.renown.tf/docs/discord-bot`. It says what each command shows, who sees the answer, how to link and how to add the bot. Change it in the same commit as `apps/discord/src/commands.ts`: `player-page.test.ts` compares the two.
