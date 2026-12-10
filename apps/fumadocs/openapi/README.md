# API reference spec

`renown-public.json` is the public Renown API's OpenAPI document. The docs
build turns it into one page per route under `/docs/api` (src/lib/openapi.ts),
with a "Send" playground.

Do not edit it by hand: `bun tools/generate-openapi.ts` writes it from the
API's own code, together with `apps/server/openapi.generated.json`, and
`apps/server/src/openapi-spec.test.ts` fails when the two differ or are stale.
Public routes only: admin routes, game server sync routes and Better Auth's
own routes are left out (apps/server/src/openapi/excluded.ts), and examples
hold no secrets. Without the file the docs build has no API section.
