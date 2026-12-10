# API reference spec

`renown-public.generated.json` is the public Renown API's OpenAPI document. The
docs build turns it into one page per route under `/docs/api`
(src/lib/openapi.ts), grouped by tag. The pages show each route's parameters,
answers and code samples; there is no "Send" playground, since the API's CORS
allows renown.tf only.

Do not edit it by hand: `bun tools/generate-openapi.ts` writes it from the
API's own code, together with `apps/server/openapi.generated.json`, and
`apps/server/src/openapi-spec.test.ts` fails when the two differ or are stale.
The `.generated.json` name keeps Biome and the file line limit off it.
It holds the routes the API describes so far (apps/server/src/openapi/operations):
status, the lobby and the queue, and parties. Admin routes, game server sync
routes, webhooks and Better Auth's own routes are left out
(apps/server/src/openapi/excluded.ts), and examples hold no secrets. Without
the file the docs build has no API section.
