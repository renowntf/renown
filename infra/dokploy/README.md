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
RENOWN_SYNC_SERVER_IDS=missions-chicago,expeditions-chicago
RENOWN_SYNC_TOKEN=<long random server token>
STEAM_API_KEY=<optional Steam Web API key for profile enrichment>
```

`RENOWN_PLAY` is optional and defaults to `closed`: the site takes sign-ups
only, each account gets a place on the enlistment list, and nobody is given a
server address. Set `RENOWN_PLAY=open` and redeploy on the day play opens.

Set the matching `renown_api_url`, `renown_sync_url`, `renown_sync_token`, and
the server-specific `renown_server_id` in each TF2 server's private
`cfg/sourcemod/renown.cfg`. The CI FTP deploy uses the checked-in Missions and
Expeditions profiles to keep those IDs and public connection addresses distinct.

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

The manual FTP step of the deploy workflow uploads an allow-listed set of plugin,
config, gamedata, translation, and material files and never deletes remote
files. If Dokploy is installed behind an existing reverse proxy, keep the
Dokploy UI and Traefik host ports private and proxy only the configured web/API
domains.
