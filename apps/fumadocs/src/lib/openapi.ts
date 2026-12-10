import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { createOpenAPI } from "fumadocs-openapi/server";

/*
 * The API reference: one page per public Renown API route, made at build time
 * from an OpenAPI file (the same fumadocs-openapi setup as Ryu's docs, but
 * with virtual pages, so there are no generated MDX files to keep in step).
 *
 * The file is openapi/renown-public.generated.json in this app, written from
 * the API's own code by `bun tools/generate-openapi.ts` (see
 * openapi/README.md). Only public routes are in it: no admin, no game-server
 * sync routes. RENOWN_OPENAPI_SPEC points at another file for a local check.
 * Without a file the docs simply have no API section.
 */
export const OPENAPI_SPEC_PATH =
	process.env.RENOWN_OPENAPI_SPEC ?? "./openapi/renown-public.generated.json";

export const hasOpenAPISpec = existsSync(resolve(OPENAPI_SPEC_PATH));

export const openapi = createOpenAPI({
	input: hasOpenAPISpec ? [OPENAPI_SPEC_PATH] : [],
});
