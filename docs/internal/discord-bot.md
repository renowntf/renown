# Discord bot: internal notes

Updated 10 Dec 2026 (ship/renown-1210-final). The bot is built and tested against fakes and on the real routes, and is switched on by two public values on the API: `DISCORD_APPLICATION_ID` (the Renown app is `1580484039440080898`) and `DISCORD_PUBLIC_KEY`. The API needs no bot token and its env schema has no slot for one.

## Off until the app's values are set

- Every Discord route answers 404 while `DISCORD_APPLICATION_ID` or `DISCORD_PUBLIC_KEY` is unset on the API: `POST /api/discord/interactions`, and `GET`, `POST` and `DELETE /api/renown/discord/link` with `POST /api/renown/discord/link/preview`.
- The confirm page `/account/discord` is the site's 404 while those routes are off (`apps/web/src/lib/discord-link-gate.ts`). No page on renown.tf links to it; the bot's /link hands out the address.
- The player guide has no Discord page: it documents only what a player can use today (D-03). renown.tf links to no Discord server or bot invite. The site only offers "Copy link, for Discord or Steam chat" on its share bars.

## How it works

- `apps/discord` holds the slash commands, their handlers and embeds, with tests: `/rank`, `/leaderboard`, `/profile`, `/stats`, `/live`, `/playlist`, `/locker`, `/equip`, `/unequip`, `/bars`, `/link`, `/unlink`. `/bars` shows the caller's own Australium bars (linked account only, ephemeral), as the site shows a balance only to the signed-in merc. The API imports the handlers and runs them in process.
- Interactions (`apps/server/src/routes/discord-interactions.ts`): Discord signs every request with the app's Ed25519 key over the timestamp header and the raw body. The route checks that signature (`apps/server/src/discord/signature.ts`) before it parses anything, refuses a timestamp more than 300 seconds from the API's clock, refuses an `application_id` that is not this app's, and takes at most 64 KiB. A failed check is a 401 or 400 and runs no handler.
- Data (`apps/server/src/discord/data.ts`): public reads go through the API's own public routes in process, so the bot shows what renown.tf shows anyone, with the same data gate and privacy. A board kind with no rows is not read, and a board with no rows (worldwide or one country's) is refused, never shown empty.
- Country boards: `/leaderboard` takes a two-letter `country` option and reads `/api/renown/leaderboards?country=`. Rows without a country field are never passed off as one country's board.

## Linking a Discord account to a Steam account

1. `/link` in Discord: the bot makes a one-time code, `<nonce>.<signature>` (16 random bytes, and an HMAC-SHA256 over them with a key derived from `BETTER_AUTH_SECRET` under a label of its own), and stores only the SHA-256 of the nonce in `renown_discord_link_codes`, bound to the caller's Discord id as Discord signed it. The code works for 10 minutes; a newer /link drops the caller's open code. The answer is ephemeral: only the caller sees the button to `/account/discord#<code>`. The code rides in the address's hash, so no server log holds it.
2. The page previews whose Discord account the code would link (`POST .../preview`, which takes nothing), says that only the person who ran /link should press Link, and shows when the page ends.
3. Link (`POST /api/renown/discord/link`): from the site's own origin only, JSON only, at most 1 KiB, signed in, with Steam on the account. A code the API did not sign is refused (400) before any read, with a constant-time compare. The code is taken by one atomic `findOneAndUpdate` on "not used and not ended", so it links once even when confirms race; a used, ended or replaced code is 410. The link is made for the Steam account signed in to the site: a typed SteamID never links anything.
4. One Steam account links to one Discord user (unique index on `steamId` in `renown_discord_links`): linking it again moves it, and the preview names the Discord user it moves from.
5. Unlink: `/unlink` in Discord, or Unlink on the page (`DELETE`, the signed-in Steam account's link only).

Ended codes are dropped an hour after they end (TTL index), so a replay within that hour is told the code was used.

## Tests

- The bot's handlers run on the fake data port with `bun test` in `apps/discord`.
- The server's `test` list runs `discord-crypto`, `discord-standing`, `discord-interactions-routes` and `discord-link-routes` on the fake database.
- `apps/server/src/discord-link-store-mongo.test.ts` runs the link store on a real MongoDB (25 confirms racing one code, ended and replaced codes, a Steam account moving). It is skipped unless `TEST_MONGO_URL` is set. It mocks `@renown/db` for its process, so the server's `test` script runs it in a `bun test` of its own after the main list; a build pool job with `--mongo` sets the URL.
- The site's tests are `src/lib/discord-link.test.ts`, `src/lib/discord-link-gate.test.ts` and `src/components/discord` in `apps/web`, covering the page's states, its API calls and its steps.

## Switching it on, in short

1. Create the Renown app in the Discord Developer Portal (not titan.tf's app). Note its application id and public key, and make its bot token.
2. Set `DISCORD_APPLICATION_ID` and `DISCORD_PUBLIC_KEY` on the API service in Dokploy and redeploy. The bot token never goes on the server.
3. In the Developer Portal, set the Interactions Endpoint URL to `https://api.renown.tf/api/discord/interactions`. Discord tests the signature check before it saves the URL.
4. Register the commands from `apps/discord` with `bun src/register-commands.ts --apply`, with `DISCORD_APPLICATION_ID` and `DISCORD_BOT_TOKEN` (and `DISCORD_GUILD_ID` for one server) set for that one run only.
5. Publish the player page (below) and take the shots of `/account/discord`.

## Presence (the green dot)

A bot that only answers interactions never shows as online in Discord; only a Gateway connection does. `apps/discord/src/presence.ts` is a small service that holds that one connection and nothing else: it identifies with no intents (it reads no messages or members), sets the bot's presence, heartbeats, and resumes or reconnects when Discord asks (op 7, op 9) or the connection goes quiet (no heartbeat ACK). Slash commands do not depend on it. It has no dependencies beyond Bun (`presence-gateway.ts` holds the Gateway client).

- `DISCORD_BOT_TOKEN`: required. Only this service and the one-off `register-commands.ts` run read it; the API's env schema still has no slot for it.
- `DISCORD_PRESENCE_TEXT`: optional activity line, default `renown.tf` (cut at 128 characters).
- `DISCORD_PRESENCE_TYPE`: optional, `0` Playing (default), `2` Listening, `3` Watching, `5` Competing.
- `PORT`: optional health port, default `3020`. `GET /health` answers `{"connected":true}` with 200 while the bot is online and `{"connected":false}` with 503 while it connects or reconnects.

Run it locally from `apps/discord` with `bun run presence` (token in the environment, never in a file in the repo). Reconnects back off from 1 s, doubling to 60 s, with jitter, and the count resets on READY or RESUMED. Close code 4004 (bad or reset token) and 4010 to 4014 (shard, API version or intents) are fatal: one `presence: FATAL gateway close <code>` log line and exit code 1. With `restart: unless-stopped` Docker restarts it after that with its own growing delay (up to a minute), so after a FATAL line fix the token or stop the service. SIGTERM closes the connection (the bot goes offline at once) and exits 0. The token is only in the IDENTIFY and RESUME frames: never logged, never in an error, never in the health answer.

On the host it is the `discord-presence` Compose service (`infra/dokploy/Dockerfile.discord-presence`, target `discord-presence`), behind the Compose profile of the same name, so deploys do not build or start it until `COMPOSE_PROFILES=discord-presence` and the token are set. See "Discord presence" in `infra/dokploy/README.md`. Tests: `presence-gateway.test.ts` and `presence.test.ts` in `apps/discord` (fake socket and fake clock).

## Player page when the bot ships

Add `apps/fumadocs/content/docs/discord-bot.mdx`, listed in `meta.json` under "Items and people", from the commands in `apps/discord/src/commands.ts`. It covers what each command shows, the `player` option (Steam profile link, SteamID64, vanity name or a linked mention), the `country` option of `/leaderboard`, how /link and /unlink work (the one-time page, signed in with Steam), that refusals only show to the caller, and how to add the bot. Link it from the Stats page. The ready text is in the blitz go-live note (`discord-go-live.md`).
