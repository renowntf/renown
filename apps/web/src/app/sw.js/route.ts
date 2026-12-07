import { BUILD_ID, SERVICE_WORKER_OFF } from "@/lib/build-id";
import { WORKER_CACHE_CONTROL } from "@/lib/cache-control";
import { workerScript } from "@/lib/sw-script";

// The service worker (src/lib/sw-script.ts, public/sw/). Written once at
// build time with this build's id in it. Asked again on every check
// (lib/cache-control.ts), so a deploy reaches the browser at once.

export const dynamic = "force-static";

export function GET(): Response {
	return new Response(workerScript(BUILD_ID, SERVICE_WORKER_OFF), {
		headers: {
			"Cache-Control": WORKER_CACHE_CONTROL,
			"Content-Type": "text/javascript; charset=utf-8",
			"Service-Worker-Allowed": "/",
		},
	});
}
