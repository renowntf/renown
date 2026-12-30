// Private servers in the mock API (see dev-mock-api.ts and game-data
// private-server.ts). EXAMPLE DATA ONLY: the mercs, the server and its
// address are made up for previews. Nothing of it may reach the app.
//
//   MOCK_PRIVATE=none     (default) no Pass and no server, as for most mercs
//   MOCK_PRIVATE=holder   a Pass holder, who can open a server, edit the
//                         list and close it; it is ready 5 seconds after
//   MOCK_PRIVATE=invited  another merc let the example merc on theirs
//   MOCK_PRIVATE=closed   answer 404, as an API from before private servers

import type {
	PrivateServerAnswer,
	PrivateServerPerson,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY } from "./dev-mock/time";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const PATH = "/api/renown/private-server";
const READY_AFTER_MS = 5000;
const mode = process.env.MOCK_PRIVATE ?? "none";

const LABEL = "Example Missions 02";
const ADDRESS = "private.example.test:27015";

let openedAt: number | null = null;
let listed: string[] = [];

const personOf = (steamId: string): PrivateServerPerson => ({
	image: null,
	name: steamId === EXAMPLE_MERC.steamId ? EXAMPLE_MERC.displayName : null,
	steamId,
});

function answer(): PrivateServerAnswer {
	const ready = openedAt !== null && Date.now() - openedAt > READY_AFTER_MS;
	return {
		invited:
			mode === "invited"
				? [
						{
							connectAddress: ADDRESS,
							host: {
								image: null,
								name: "Example Heavy",
								steamId: "76561198000000002",
							},
							label: LABEL,
							ready: true,
						},
					]
				: [],
		pass:
			mode === "holder"
				? { until: new Date(Date.now() + 30 * DAY).toISOString() }
				: null,
		server:
			openedAt === null
				? null
				: {
						allow: [EXAMPLE_MERC.steamId, ...listed].map(personOf),
						closing: false,
						connectAddress: ready ? ADDRESS : null,
						label: LABEL,
						maxPlayers: 6,
						players: 0,
						ready,
					},
	};
}

const idsOf = (value: unknown): string[] =>
	Array.isArray(value)
		? value.filter((entry): entry is string => typeof entry === "string")
		: [];

export async function handleMockPrivateServer(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (!pathname.startsWith(PATH)) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (request.method !== "POST") {
		return ok(answer());
	}
	if (pathname === `${PATH}/close`) {
		openedAt = null;
		listed = [];
		return ok(answer());
	}
	if (mode !== "holder") {
		return refuse("You have no Renown Pass.", 403);
	}
	if (pathname === `${PATH}/open`) {
		openedAt ??= Date.now();
	}
	if (pathname === `${PATH}/list`) {
		const change = await readJsonBody(request);
		const gone = new Set(idsOf(change.remove));
		listed = [
			...new Set([
				...listed.filter((steamId) => !gone.has(steamId)),
				...idsOf(change.add),
			]),
		].filter((steamId) => steamId !== EXAMPLE_MERC.steamId);
	}
	return ok(answer());
}
