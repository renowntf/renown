import { evlogMiddleware } from "evlog/next";
import type { NextRequest, NextResponse } from "next/server";

import { boardPlaceOpen } from "@/lib/records-gate";
import { recordsProxy } from "@/lib/records-proxy";

const logged = evlogMiddleware();

/** evlog types its answer loosely; at run time it is Next's own response. */
function logRequest(request: NextRequest): Promise<NextResponse> {
	return logged(request) as unknown as Promise<NextResponse>;
}

// The API routes are logged; a Records page answers a real 404 while every
// board on it is empty (lib/records-proxy.ts). /stats sends to /records
// (app/stats/page.tsx).
export const proxy = recordsProxy((place) => boardPlaceOpen(place), logRequest);

export const config = {
	matcher: ["/api/:path*", "/records", "/records/:path*"],
};
