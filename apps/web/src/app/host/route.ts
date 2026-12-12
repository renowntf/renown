import { env } from "@renown/env/web";
import {
	EVERGREEN_RENOWN_TO_ALCHEMY,
	type XpromoSurface,
	xpromoUrl,
} from "@renown/game-data";

// renown.tf/host: the one short link Renown's in-game chat shows for hosting
// a server. Chat never prints a query string, so the campaign tags live here:
// the API says which promo runs now (a tentpole, else the evergreen one) and
// its link, UTM tags included; this answers with a redirect to it. When the
// API does not answer, the evergreen link.

export const dynamic = "force-dynamic";

const SURFACE: XpromoSurface = "renown-chat";
const ASK_MS = 2000;

function evergreenUrl(): string {
	return xpromoUrl(
		{ campaign: "evergreen", copy: EVERGREEN_RENOWN_TO_ALCHEMY, loud: false },
		SURFACE
	);
}

async function promoUrl(): Promise<string> {
	const api = new URL("/api/renown/tentpoles", env.NEXT_PUBLIC_SERVER_URL);
	api.searchParams.set("surface", SURFACE);
	try {
		const response = await fetch(api, {
			cache: "no-store",
			signal: AbortSignal.timeout(ASK_MS),
		});
		if (!response.ok) {
			return evergreenUrl();
		}
		const body = (await response.json()) as {
			promo?: { url?: unknown } | null;
		};
		const url = body.promo?.url;
		return typeof url === "string" && url.startsWith("https://")
			? url
			: evergreenUrl();
	} catch {
		return evergreenUrl();
	}
}

export async function GET(): Promise<Response> {
	return new Response(null, {
		headers: { "Cache-Control": "private, no-cache", Location: await promoUrl() },
		status: 302,
	});
}
