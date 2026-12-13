import { GameCloud, type ServerStatus } from "@amajorai/gamecloud";
import {
	AlchemyFleet,
	type LiveServer,
	parseFleetPools,
} from "./services/alchemy-fleet";

// The fleet runs against the real SDK here. Only the network is replaced: a
// small stand-in answers the two Alchemy routes the fleet calls.

export const NOW = Date.parse("2026-11-28T12:00:00.000Z");
const KEY = "agc_example_key_0123456789";

export type FakeServer = {
	autoHibernate?: boolean;
	/** Empty minutes before the server sleeps by itself. */
	idleMinutes?: number;
	/** The Alchemy location id the server runs in, such as "nbg1". */
	location?: string;
	/** Alchemy answers a read of this server with 404. */
	missing?: boolean;
	/** A read of this server gets no answer. */
	readTimesOut?: boolean;
	status: ServerStatus;
	/** Alchemy starts the wake, then answers with a 500. */
	wakeBreaks?: boolean;
	/** Alchemy answers a wake of this server with an error. */
	wakeFails?: boolean;
	/** The wake reaches Alchemy, but its answer never arrives. */
	wakeTimesOut?: boolean;
};

/** A report to Renown from the game on Alchemy server `id`. */
export function report(id: string): LiveServer {
	return { connectAddress: `${id}.example:27015`, serverId: id };
}

export function alchemy(servers: Record<string, FakeServer>, apiKey = KEY) {
	const calls: string[] = [];
	let down = false;
	const fetch = (async (input: Request | string | URL, init?: RequestInit) => {
		const request =
			input instanceof Request
				? new Request(input, init)
				: new Request(String(input), init);
		const { pathname } = new URL(request.url);
		calls.push(`${request.method} ${pathname}`);
		if (down) {
			throw new TypeError("fetch failed");
		}
		if (request.headers.get("authorization") !== `Bearer ${KEY}`) {
			return Response.json(
				{ error: { code: "unauthorized", message: "No key" } },
				{ status: 401 }
			);
		}
		const [, id, action] =
			/^\/api\/servers\/([^/]+)(?:\/(wake|hibernate))?$/.exec(pathname) ?? [];
		const server = id ? servers[id] : undefined;
		if (!(id && server) || server.missing) {
			return Response.json(
				{ error: { code: "not_found", message: "No such server" } },
				{ status: 404 }
			);
		}
		if (action !== "wake" && server.readTimesOut) {
			throw new TypeError("fetch failed");
		}
		if (action === "wake") {
			if (server.wakeBreaks) {
				server.status = "waking";
				return Response.json(
					{ error: { code: "internal", message: "Try again" } },
					{ status: 500 }
				);
			}
			if (server.wakeFails || server.status !== "hibernated") {
				return Response.json(
					{ error: { code: "conflict", message: "Not asleep" } },
					{ status: 409 }
				);
			}
			if (server.wakeTimesOut) {
				throw new TypeError("fetch failed");
			}
			server.status = "waking";
		}
		if (action === "hibernate") {
			server.status = "hibernating";
		}
		return Response.json({
			autoHibernate: {
				enabled: server.autoHibernate ?? true,
				idleMinutes: server.idleMinutes ?? 15,
			},
			connectAddress: `${id}.example:27015`,
			id,
			...(server.location ? { location: server.location } : {}),
			name: `Renown ${id}`,
			slug: id,
			status: server.status,
		});
	}) as typeof globalThis.fetch;

	const client = new GameCloud({
		apiKey,
		baseUrl: "https://alchemy.example",
		fetch,
		maxRetries: 0,
	});
	return {
		calls,
		client,
		fail(on: boolean) {
			down = on;
		},
		wakes: () => calls.filter((call) => call.endsWith("/wake")),
	};
}

export function fleetOf(
	servers: Record<string, FakeServer>,
	pools = "missions=m1,m2;expeditions=e1"
) {
	const fake = alchemy(servers);
	const fleet = new AlchemyFleet(fake.client, parseFleetPools(pools).pools);
	return { ...fake, fleet, servers };
}
