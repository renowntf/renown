import { BUILD_INFO } from "@/lib/build-id";
import { NO_CACHE } from "@/lib/cache-control";

// The build that is deployed now. An open page compares its `build` with its
// own (lib/build-watch.ts) and loads again, quietly, when a deploy has
// replaced it. The other fields say what that build is: its version (the day
// of its commit, "2026.12.13"), the full commit, when it was built and the
// commit's page; null for a build from a checkout. Never kept by a cache,
// the service worker included (public/sw/routes.js).

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json(BUILD_INFO, { headers: { "Cache-Control": NO_CACHE } });
}
