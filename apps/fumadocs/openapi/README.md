# API reference spec

Put the public Renown API's OpenAPI file here as `renown-public.json`. The docs
build turns it into one page per route under `/docs/api` (src/lib/openapi.ts),
with a "Send" playground. Public routes only: no admin routes, no game server
sync routes, no secrets in examples. Without the file the docs build has no API
section.
