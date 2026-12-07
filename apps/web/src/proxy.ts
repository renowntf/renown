import { evlogMiddleware } from "evlog/next";
import { type NextRequest, NextResponse } from "next/server";

import { PAGE_CACHE_CONTROL } from "@/lib/cache-control";

const logged = evlogMiddleware();

/**
 * The API's requests are logged (evlog). Every page is sent as never to be
 * kept: Next marks a prerendered page "s-maxage=31536000", which would let
 * a cache in front of the site keep last deploy's HTML, and with it the
 * names of code and art that are gone (infra/dokploy/README.md, "Caching").
 */
export function proxy(
	request: NextRequest
): ReturnType<typeof logged> | NextResponse {
	if (request.nextUrl.pathname.startsWith("/api/")) {
		return logged(request);
	}
	const response = NextResponse.next();
	response.headers.set("Cache-Control", PAGE_CACHE_CONTROL);
	return response;
}

export const config = {
	matcher: [
		"/api/:path*",
		// Pages: everything but built code, resized images, the site's files
		// (art, icons, the worker) and any path with a dot in its last part.
		"/((?!api/|_next/|assets/|icons/|brand/|sw/|.*\\.[^/]*$).*)",
	],
};
