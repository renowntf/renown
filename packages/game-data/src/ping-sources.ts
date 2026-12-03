// Where a browser times its ping to a game server. The site and matchmaking
// only call `probeUrlFor`, so a better source later is a data change:
// 1. `probeUrl`: a probe the server provider runs in that location (Alchemy,
//    once its SDK has one);
// 2. `pingUrl`: the game host's own responder, from the server's heartbeat;
// 3. the AWS health page in the same metro (regions.ts), which is close but
//    not the server itself, so its number reads "about".

import { isServerLocationId, locationProbeUrl } from "./regions";

export type PingSourceKind = "provider" | "server" | "metro";

export interface PingSource {
	/** True when the number is only about the server's ping (the metro). */
	about: boolean;
	kind: PingSourceKind;
	url: string;
}

/** What is known of where a server runs. */
export interface PingTarget {
	/** The Alchemy location id, such as "nbg1". */
	location?: string | null;
	/** The game host's own responder (heartbeat `pingUrl`). */
	pingUrl?: string | null;
	/** A provider probe for the location, when the API has one. */
	probeUrl?: string | null;
}

/** An https address without a query or a fragment, else null. */
function cleanProbeUrl(value: string | null | undefined): string | null {
	if (typeof value !== "string" || value.length > 300) {
		return null;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" && !url.search && !url.hash
			? url.toString()
			: null;
	} catch {
		return null;
	}
}

/** The best way to time the ping to a server, or null when nothing is known. */
export function probeUrlFor(target: PingTarget): PingSource | null {
	const provider = cleanProbeUrl(target.probeUrl);
	if (provider) {
		return { about: false, kind: "provider", url: provider };
	}
	const server = cleanProbeUrl(target.pingUrl);
	if (server) {
		return { about: false, kind: "server", url: server };
	}
	return isServerLocationId(target.location)
		? { about: true, kind: "metro", url: locationProbeUrl(target.location) }
		: null;
}
