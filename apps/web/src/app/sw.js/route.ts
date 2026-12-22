import { env } from "@renown/env/web";

import { BUILD_ID, SERVICE_WORKER_OFF } from "@/lib/build-id";
import { NO_CACHE } from "@/lib/cache-control";
import { workerScript } from "@/lib/sw-script";

// The service worker (src/lib/sw-script.ts, public/sw/), with this build's
// id in it. Dynamic, so the answer carries this header and not the one Next
// gives a prerendered file: the browser asks again on every check and a
// deploy reaches it at once.

export const dynamic = "force-dynamic";

export function GET(): Response {
	return new Response(
		workerScript(BUILD_ID, SERVICE_WORKER_OFF, env.NEXT_PUBLIC_SERVER_URL),
		{
			headers: {
				"Cache-Control": NO_CACHE,
				"Content-Type": "text/javascript; charset=utf-8",
			},
		}
	);
}
