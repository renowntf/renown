import { BUILD_ID } from "@/lib/build-id";
import { WORKER_CACHE_CONTROL } from "@/lib/cache-control";

// The build that is deployed now. An open page compares it with its own
// (components/fresh-build.tsx) and loads again, quietly, when a deploy has
// replaced it. Never kept by a cache, the service worker included
// (public/sw/routes.js).

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json(
		{ build: BUILD_ID },
		{ headers: { "Cache-Control": WORKER_CACHE_CONTROL } }
	);
}
