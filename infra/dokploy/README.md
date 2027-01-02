# Dokploy deployment plan

The intended Dokploy project is named **renown** and contains four services:

1. `mongo` — the durable Better Auth, profile, activity, contract-config,
   leaderboard, and commerce database.
2. `server` — the Bun/Hono API on port 3000.
3. `web` — the Next.js portal on port 3001.
4. `docs`: the field manual (`apps/fumadocs`) on port 3002, served on
   `docs.renown.tf`. `renown.tf/docs` redirects there. Optional:
   `DOCS_OPENROUTER_API_KEY` (and `DOCS_OPENROUTER_MODEL`) turn on Ask AI;
   without them the manual ships without it. `RENOWN_DOCS_URL` overrides the
   docs address on a staging host.

The docs host needs a DNS A record for `docs.renown.tf`, the name in the
nginx `server_name` lines (`infra/nginx/renown.conf`), the certificate in
`/etc/nginx/ssl/renown/` reissued with that name, and the domain set on the
`docs` service in Dokploy (port 3002).

Create the project in Dokploy, connect the chosen GitHub repository, and use
the checked-in root `docker-compose.yml` as the compose source. The
`infra/dokploy/docker-compose.yml` file remains a wrapper for local tooling. Set the
public domain for the web service to `renown.tf` and the API domain used by
`BETTER_AUTH_URL`, `RENOWN_WEB_URL`, and `NEXT_PUBLIC_SERVER_URL` to the same
deployment's API origin. Configure the values in Dokploy's secret store; do
not commit `.env.server` or `.env.web`. The Compose file interpolates these
values from Dokploy's Environment tab. The root Compose file uses standard
`${NAME}` interpolation, and Dokploy creates the `.env` file beside that root
Compose file so builds and runtime containers receive the same values.

Required server variables include:

```text
DATABASE_URL=mongodb://renown:<app password>@mongo:27017/renown
BETTER_AUTH_SECRET=<32+ random characters>
BETTER_AUTH_URL=https://api.renown.tf
RENOWN_WEB_URL=https://renown.tf
CORS_ORIGIN=https://renown.tf
POLAR_ACCESS_TOKEN=<Polar token>
POLAR_SERVER=production
POLAR_SUCCESS_URL=https://renown.tf/success?checkout_id={CHECKOUT_ID}
RENOWN_SYNC_SERVER_ID=<server id>
RENOWN_SYNC_SERVER_IDS=missions-sg,expeditions-sg
RENOWN_SYNC_TOKEN=<long random server token>
STEAM_API_KEY=<optional Steam Web API key for profile enrichment>
```

Mail goes through A Major's useSend from `@renown/emails/send`: the link that
confirms an address, the password reset link and the notice after a reset
(`packages/auth`), and the monthly report of players who turned it on
(`apps/server/src/mail`, sent in the first week of the month):

```text
EMAIL_ENABLED=true
USESEND_API_KEY=<useSend sending key for renown.tf>
USESEND_URL=https://send.amajor.ai
EMAIL_FROM=Renown <no-reply@renown.tf>
EMAIL_REPLY_TO=support@titan.tf
```

The key only sends from renown.tf, so `EMAIL_FROM` must stay on that domain
(any other domain answers 403, which is not retried). Mail is on only with
`EMAIL_ENABLED=true`, `USESEND_API_KEY` and `EMAIL_FROM`; `USESEND_URL` (https)
and `EMAIL_REPLY_TO` are optional. With one missing or unusable the server runs
as before: nothing is sent, and the site shows neither the monthly report switch
nor "Forgot your password?". `EMAIL_ENABLED=` turns mail off again. To look at
every mail without sending one, run
`bun run --cwd packages/emails preview <folder> --no-shots`. The log names a
mail's template and the recipient's domain only. Mail is never sent to the `steam-<id>@renown.tf` placeholder
addresses that Steam sign-in gives new accounts.

`RENOWN_PLAY` is optional and defaults to `closed`: the site takes sign-ups
only, each account gets a place on the enlistment list, and nobody is given a
server address. Set `RENOWN_PLAY=open` and redeploy on the day play opens.

Set the matching `renown_api_url`, `renown_sync_url`, `renown_sync_token`, and
the server-specific `renown_server_id` in each TF2 server's private
`cfg/sourcemod/renown.cfg`. On the game VM, `game-ship.sh` writes that file
from the checked-in Missions and Expeditions profiles, which keep the two IDs
distinct, and sets the sync token and public address itself (see
the private deployment runbook in renown-ops).

### Changing the sync token

The API accepts a second token while the change lasts, so no server is refused
on the way. Do it while nobody is in a run.

1. Make the new token (32 or more characters). Set it as `RENOWN_SYNC_TOKEN`,
   move the old one to `RENOWN_SYNC_TOKEN_PREVIOUS`, and redeploy the API.
2. Give each game server the new `renown_sync_token`. The staff list falls back
   to the same setting unless `staff_sync_token` is set.
3. When every server has reported with the new token, clear
   `RENOWN_SYNC_TOKEN_PREVIOUS` and redeploy. The old token is refused from
   then on.

Until step 3 a server can go back to the old token at once.

## Image builds

Dokploy builds the `server`, `web` and `docs` images on the same host that
serves the site, so a deploy must leave memory for the running containers. On
4 Dec 2026 a deploy rebuilt all three at the same time from a cold cache and
the host ran out of memory.

- Build one image at a time: set `COMPOSE_PARALLEL_LIMIT=1` in the Environment
  tab. Dokploy writes that tab to the `.env` beside the root Compose file, and
  Compose reads its `COMPOSE_*` settings from there. Without it Compose builds
  every service in parallel. No key in the Compose file can set this.
- Each Dockerfile keeps one cold build inside a 3 GiB memory limit: Bun
  installs only the app being built (`--filter '<app>...'`), the install layer
  depends on the workspace manifests and `bun.lock` only, and the Next builds
  run `next build --webpack` with `RENOWN_IMAGE_BUILD=1`
  (`packages/config/next-image-build.mjs`): standalone output, compile in a
  webpack build worker with webpack's memory optimizations, two static
  workers, Node heap capped at 2 GB, and no TypeScript pass. Turbopack, the
  local and CI default, held over 5 GiB on an 8-core host. Types are checked
  by the repo checks (`check-types`, `types:check` in `apps/fumadocs`) before
  anything lands, not in the image builds.
- A Bun version bump changes the base image of every build stage, so it still
  reinstalls and rebuilds all three images; with the limit above they build
  one after another. The `web` and `docs` runtime images are plain Node and do
  not change with Bun.

## Discord presence

The optional `discord-presence` service keeps one Discord Gateway connection
open so the Renown bot shows as online (`apps/discord/src/presence.ts`,
`Dockerfile.discord-presence`). It is behind the Compose profile
`discord-presence`, so deploys neither build nor start it until it is turned
on. To turn it on, after the owner agrees to the bot token being on the host,
set in the Environment tab and redeploy:

```text
COMPOSE_PROFILES=discord-presence
DISCORD_BOT_TOKEN=<the Renown bot's token>
DISCORD_PRESENCE_TEXT=renown.tf      # optional, the activity line
DISCORD_PRESENCE_TYPE=0              # optional: 0 Playing, 2 Listening, 3 Watching, 5 Competing
```

The image is the `oven/bun:1.4.5` base the server already uses plus one
bundled script, and the container is capped at 128 MB. It has no port or
domain; `GET /health` on port 3020 inside the container (200 online, 503
otherwise) feeds the Docker health check. A bad token (close code 4004) or a
bad intents or shard setting (4010 to 4014) stops it with one `FATAL` log line
and exit code 1; anything else reconnects with backoff. More in
`docs/internal/discord-bot.md`.

With `RENOWN_BOT_API_TOKEN` also set (see "Support tickets" below), the
presence DMs players the staff answers to their `/report` tickets.

## Support tickets

Players report problems from `/report` on the site, `/report` in Discord, the
Steam bot, or the in-game report; staff answer in the admin control room
(Tickets). The API keeps staff answers for the bots in an outbox they pull
with one shared service token. Generate it on the host (32+ characters) and
put it in the Environment tab; the Compose file hands it to `server`,
`discord-presence` and `steam-bot`:

```text
RENOWN_BOT_API_TOKEN=<openssl rand -hex 32>
```

Unset, the bot routes (`/api/renown/bot/*`) answer 503: the site and the
Discord command still open tickets, but answers reach players only on their
account page and as site notifications.

## Browser notifications

Mercs can turn on notifications in their browser on the account page
(`apps/server/src/push`). They need one key pair, made once and kept: with a
new pair, a browser gets nothing until its merc opens the site again. Make it
on the host, straight into the secret store: the private key never goes on a
screen, in a log or in a chat (`npx web-push generate-vapid-keys` prints it).
Set all four values, then start `server` again:

```text
WEB_PUSH_ENABLED=true
VAPID_PUBLIC_KEY=<the public key>
VAPID_PRIVATE_KEY=<the private key>
VAPID_SUBJECT=https://renown.tf
```

With any of them unset or malformed the feature is off: nothing is sent and
the account page shows no setting. `WEB_PUSH_ENABLED=` turns it off again
without losing anyone's settings.

## Steam bot

The optional `steam-bot` service (`apps/steam-bot`, `Dockerfile.steam-bot`)
signs in to Steam as the Renown bot account, accepts friend requests and
turns chat messages into tickets for the sender's SteamID64. It needs a
Steam account of its own (never one of another product), with Steam Guard
on a mobile authenticator so it can sign in unattended. Set in the
Environment tab and redeploy:

```text
COMPOSE_PROFILES=discord-presence,steam-bot
STEAM_BOT_ACCOUNT=<the bot's account name>
STEAM_BOT_PASSWORD=<its password>
STEAM_BOT_SHARED_SECRET=<the authenticator's shared_secret, base64>
RENOWN_BOT_API_TOKEN=<as above>
```

Without all of them it logs `steam bot: off, not configured: ...` once and
idles, so it never restart-loops. A refused sign-in waits 15 minutes (an
hour when Steam rate-limits) before trying again. Its sign-in files stay in
the `renown-steam-bot` volume.

## Linked accounts

GitHub and Discord linking on the account page, the Contributor badge and the
Discord roles (`apps/server/src/link-sync.ts`). In the Environment tab:

```text
GITHUB_CLIENT_SECRET=<the renowntf OAuth app's secret>   # shows Link GitHub
GITHUB_WEBHOOK_SECRET=<random, 32 characters or more>     # the webhook
GITHUB_TOKEN=<read-only token>                            # optional
DISCORD_BOT_TOKEN=<the Renown bot's token>                # role sync
DISCORD_GUILD_ID=<Renown's Discord server id>             # role sync
```

The OAuth callback is `https://renown.tf/api/auth/callback/github`. The
renowntf/renown webhook sends `pull_request` events as JSON to
`https://api.renown.tf/api/github/webhook` with the same secret; an unsigned
or wrongly signed delivery gets 401, and 503 means the secret is not set.
Without the webhook the badge still comes, only later: the API reads the merged
pull requests from GitHub again every six hours.
The bot gives the `Renown Contributor` and `Renown Staff` roles only with
Manage Roles, and only roles below its own; it makes a missing one itself.
Until then the server logs the role names it cannot give. No Discord role
grants anything on the site; a boost only earns a cosmetic title.

## Caching

No visitor needs a hard refresh after a deploy. The work is split:

- At the edge (Cloudflare, set by Infra, not in this repo): pages are sent
  with `Cache-Control: no-cache` and never stored, files that keep their name
  (art, icons, models, the manifest) reach browsers with `max-age=0`, hashed
  `/_next/static` files stay a year, and `Clear-Site-Data: "cache"` is sent
  once per browser. The code sends none of these headers.
- The art in `/assets` stays at the edge for a minute
  (`apps/web/src/lib/art-cache.ts`, `Cloudflare-CDN-Cache-Control`), so a busy
  page does not ask the web server about each picture for each visitor. Changed
  art shows a minute after its deploy at the latest.
- The ETag of every file in `public/` comes from its content
  (`apps/web/scripts/art-etags.mjs`): the image build writes the list
  `.next/art-etags.json`, and the server puts the tag on the answer. A browser
  that comes back after a release gets a 304 for art that did not change. Next's
  own ETag has the file's time in it, which is new in every build; a file that
  is not on the list still gets that one.
- Resized pictures (`next/image`) have the address
  `/pictures/<hash>/picture.webp?url=...` instead of `/_next/image`, which has
  no file extension and so was never kept at the edge. The hash is of every
  picture in `public/`, so browsers and the edge keep a picture for a week and
  a deploy that changes one gives them all a new address
  (`apps/web/src/lib/picture-cache.ts`). The code sends
  `Cloudflare-CDN-Cache-Control: no-store` for the answers the edge must not
  keep: to a browser without WebP, and to another build's address.
- Share cards (the picture a link shows, `apps/web/src/lib/og.tsx`) are drawn
  in a thread of their own (`apps/web/scripts/og-worker.mjs`), one at a time,
  so a crawler that opens all of them does not hold up the pages. The web
  process keeps about 70 of them in memory until it restarts
  (`apps/web/src/lib/og-draw.ts`).
- In the web app: `/version.json` answers the build id, no-cache, and every
  page carries the same id (`<meta name="renown-build">`). An open tab asks
  `/version.json` on focus, when it is shown again and every 3 minutes; on a
  new id it loads the new build at the next change of screen (or at once on a
  page that has just loaded and was not touched), never on a tab left idle,
  hidden or behind the game, never while a field has the keyboard, holds
  typing that was not sent, or the player is in the queue
  (`apps/web/src/lib/build-watch.ts`). A
  script that fails to load is asked for once more. A chunk of code or styles
  that still fails to load reloads the page at once, and up
  to twice more after 4 and 15 seconds when it still fails, as it can while a
  deploy swaps the site. Three times in five minutes is all, guarded in
  `sessionStorage` (`apps/web/src/lib/stale-code-guard.ts`). A page that works
  and was touched does not reload after a wait: the screen that misses its file
  says so and offers it. A page whose code never started shows a note with a
  "Load again" link.
- The service worker (`/sw.js`, `apps/web/src/app/sw.js/route.ts` and
  `apps/web/public/sw/`) names its stores `renown-<build id>-*`, asks art
  that keeps its name with `cache: "no-cache"`, deletes every other store
  when it takes over (the first worker's `renown-v1-*` too), and never
  reloads the open pages it takes over. After a visit it stores the screens
  that were not opened and their small art, not the large map pictures and
  backgrounds, and nothing on a connection that saves data or is 3G or slower.

The build id is the build argument `RENOWN_BUILD_ID` (the git commit), read by
`apps/web/next.config.ts`, which falls back to a random id per build. Set it
in Dokploy's Environment tab for each deploy; Compose passes it to
`Dockerfile.web`.

`/version.json` also answers `version` (the UTC day of the build commit as
`YYYY.MM.DD`), `commit` (its full sha), `builtAt` and `url` (the commit on
GitHub), shown in the system menu as "Version … · Build …". They come from
`apps/web/build-stamp.txt`, which `git archive` fills in (`export-subst` in
`.gitattributes`), so an autoship build knows its commit with no setting; a
build from a checkout takes `RENOWN_BUILD_ID` when it is a full commit sha,
and otherwise shows no link. The game plugin is
stamped the same way from `tools/build-stamp.txt`
(`tools/plugin-build-stamp.ts`) and answers `!version` in game.

Kill switch: a build with `RENOWN_SW_OFF=1` serves a worker that deletes the
site's stores, unregisters itself and reloads open pages, and registers none.

## Database login

MongoDB runs with `--auth`, so every connection needs a user and a password.
The users are stored in the `renown-mongo` volume, not in the Compose file:

- `renown` in the `renown` database, role `readWrite` on `renown`. The server
  logs in as this user through `DATABASE_URL`.
- `root` in the `admin` database, role `root`. For backups and maintenance only.

On the production host the passwords are in
`/etc/dokploy/renown/secrets/mongo.env` (readable by root only). To open a
shell as the admin user:

```sh
docker exec -it --env-file /etc/dokploy/renown/secrets/mongo.env renown-vxlumx-mongo-1 \
  sh -c 'mongosh -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin'
```

On a new, empty volume MongoDB lets a local shell in the container create the
first user without a password. Create both users once, then set `DATABASE_URL`:

```sh
docker exec -it <mongo container> mongosh
```

```js
db.getSiblingDB("admin").createUser({ user: "root", pwd: passwordPrompt(), roles: [{ role: "root", db: "admin" }] });
db.getSiblingDB("admin").auth("root", passwordPrompt());
db.getSiblingDB("renown").createUser({ user: "renown", pwd: passwordPrompt(), roles: [{ role: "readWrite", db: "renown" }] });
```

Use passwords made of letters and digits only (for example
`openssl rand -hex 24`), so they need no escaping inside `DATABASE_URL`.

## First-time host setup

Install Dokploy through its current official installer on a clean supported
Linux host, then create the project and Git deployment from the Dokploy UI:

- [Dokploy installation](https://docs.dokploy.com/docs/core/installation)
- [Dokploy Git deployments](https://docs.dokploy.com/docs/core/projects)

Deploys do not use GitHub Actions, which is turned off for this repository
because runner minutes are paid. A GitHub repository webhook (push events)
posts to `https://renown.tf/__dokploy/compose/<token>`; Nginx passes that one
path to the private Dokploy panel, and Dokploy builds the images on this host
for every push to `master`. Keep that location in `infra/nginx/renown.conf`
when the Nginx site file changes, or pushes stop deploying. The token is the
compose refresh token from the Deployments tab in Dokploy.

The origin answers only requests that come through Cloudflare. A visitor who
reaches the host address directly gets 403 on both ports, on the deploy webhook
path too; only `/.well-known/acme-challenge/` stays open for certificate
renewal. Nine files in `infra/nginx/` make up the site, and all nine must be
installed together:

- `renown.conf` goes to `/etc/nginx/sites-available/renown.tf`.
- `conf.d/renown-cf-only.conf` goes to `/etc/nginx/conf.d/`. It holds the
  Cloudflare ranges and decides, from the address of the connection, whether a
  request came through Cloudflare.
- `conf.d/renown-hook-log.conf` goes to `/etc/nginx/conf.d/` too. It defines
  the log format that writes the deploy webhook's request line without the
  token.
- `snippets/renown-cf-only.conf`, `snippets/renown-cloudflare-realip.conf` and
  `snippets/renown-proxy.conf` go to `/etc/nginx/snippets/`.
- `snippets/renown-tf-models.conf`, `snippets/renown-tf-extra.conf` and
  `snippets/renown-tf-icons.conf` go there too. They serve models, skins and
  icons from the host's shared asset folders, `/srv/hype-assets/tf` and
  `/srv/renown-assets/tf`. A model or icon that is missing there comes from
  the site's own image; a missing skin is a 404.

The API takes up to 13 MB on `/api/renown/reports` and `/api/renown/tickets/`
(a report or a reply with three files), so Nginx lets 14 MB through there and
its default of 1 MB everywhere else. When a limit in
`apps/server/src/body-limits.ts` goes over 1 MB on another path, add that path
to both locations in `renown.conf`. `test/nginx.test.sh` installs the nine
files on a real Nginx in CI and checks this.

The lock checks `$realip_remote_addr`, the address of the connection, and not
`$remote_addr`, which the real-IP snippet replaces with the visitor's address.
An `allow`/`deny` list of the Cloudflare ranges would test the visitor's
address and answer 403 to everyone. When Cloudflare changes its ranges
(https://www.cloudflare.com/ips-v4 and /ips-v6), update both
`conf.d/renown-cf-only.conf` and `snippets/renown-cloudflare-realip.conf`.
Check with `nginx -t` before `systemctl reload nginx`.

The API's limiters (chat lines, event streams, xpromo clicks) key on the
visitor's address, and they read it from one header only:
`X-Renown-Client-IP`, which `snippets/renown-proxy.conf` sets with
`proxy_set_header X-Renown-Client-IP $remote_addr;`. Traefik rewrites
`X-Real-IP` and `X-Forwarded-For` to Nginx's address on the Docker bridge, so
the API never reads those two. Any proxy put in front of the API must set
`X-Renown-Client-IP` itself, to one IPv4 or IPv6 address, over whatever the
visitor sent. Without it every visitor shares one limiter key, and the API
logs that once after it starts. The API must not be reachable around the
proxy, or a caller could set the header directly.

The deploy webhook works over HTTPS only. The port 80 server answers 403 on the
webhook path and passes nothing to Dokploy, so set the webhook URL in GitHub
with `https://`. The token in the path is a secret: both webhook locations log
with the `renown_hook` format, which leaves it out, and the HTTPS location
keeps upstream errors out of the error log for the same reason. A failed call
still shows as a 5xx status in the access log. Keep the Cloudflare zone on
Full (strict) with a minimum TLS version of 1.2.

If Dokploy is installed behind an existing reverse proxy, keep the
Dokploy UI and Traefik host ports private and proxy only the configured web/API
domains.
