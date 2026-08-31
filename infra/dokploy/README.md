# Dokploy deployment plan

The intended Dokploy project is named **renown** and contains three services:

1. `mongo` — the durable Better Auth, profile, activity, contract-config,
   leaderboard, and commerce database.
2. `server` — the Bun/Hono API on port 3000.
3. `web` — the Next.js portal on port 3001.

Create the project in Dokploy, connect the chosen GitHub repository, and use
the checked-in `infra/dokploy/docker-compose.yml` as the compose source. Set the
public domain for the web service to `renown.tf` and the API domain used by
`BETTER_AUTH_URL`, `RENOWN_WEB_URL`, and `NEXT_PUBLIC_SERVER_URL` to the same
deployment's API origin. Configure the values in Dokploy's secret store; do
not commit `.env.server` or `.env.web`. The Compose file interpolates these
values from Dokploy's Environment tab using Dokploy's `${{environment.NAME}}`
references and passes them only to the relevant service.

Required server variables include:

```text
DATABASE_URL=mongodb://mongo:27017/renown
BETTER_AUTH_SECRET=<32+ random characters>
BETTER_AUTH_URL=https://api.renown.tf
RENOWN_WEB_URL=https://renown.tf
CORS_ORIGIN=https://renown.tf
POLAR_ACCESS_TOKEN=<Polar token>
POLAR_SUCCESS_URL=https://renown.tf/success?checkout_id={CHECKOUT_ID}
RENOWN_SYNC_SERVER_ID=<server id>
RENOWN_SYNC_TOKEN=<long random server token>
```

Set the matching `renown_api_url`, `renown_sync_url`, `renown_sync_token`, and
`renown_server_id` in each TF2 server's private `cfg/sourcemod/renown.cfg`.

## First-time host setup

Install Dokploy through its current official installer on a clean supported
Linux host, then create the project and Git deployment from the Dokploy UI:

- [Dokploy installation](https://docs.dokploy.com/docs/core/installation)
- [Dokploy Git deployments](https://docs.dokploy.com/docs/core/projects)

The deployment workflow only triggers a Dokploy webhook after the repository
CI artifact has passed. The FTP step uploads an allow-listed set of plugin,
config, gamedata, translation, and material files and never deletes remote
files. If Dokploy is installed behind an existing reverse proxy, keep the
Dokploy UI and Traefik host ports private and proxy only the configured web/API
domains.
