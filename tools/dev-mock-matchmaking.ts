// Matchmaking settings in the mock API (see dev-mock-api.ts and
// dev-mock-party.ts): the example merc's own settings on
// /api/renown/matchmaking-settings, each example merc's ping limit and pings
// for the party answer, the queue's "who blocks" line, and the friends list's
// parties. Example data only, kept in memory until the mock stops.
//
//   MOCK_PARTY=ping   start in a party with Example Heavy (limit 350, far
//                     from Asia) and Example Medic, with your limit at 80 and
//                     Example Engie asking to join: no region suits everyone

import type {
	FriendParty,
	MatchmakingSettings,
	NamedPingLimitMember,
	PartyPending,
	RegionPingMap,
} from "../packages/game-data/src/index";
import {
	cleanRegionPings,
	DEFAULT_MATCHMAKING_SETTINGS,
	isPartyInviteMode,
	isPingLimit,
	MATCHMAKING_SETTINGS_GAP_MS,
	pingLimitBlock,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";

export const PING_SCENARIO = process.env.MOCK_PARTY === "ping";

let settings: MatchmakingSettings = {
	...DEFAULT_MATCHMAKING_SETTINGS,
	pingLimit: PING_SCENARIO ? 80 : null,
};
let savedAt = 0;
/** The example merc's own pings, as their browser last sent them. */
let myPings: RegionPingMap | null = null;

/** EXAMPLE DATA: each example merc's own limit and pings. */
const MERCS: Readonly<
	Record<string, { pingLimit: number | null; pings: RegionPingMap }>
> = {
	"76561198000000011": {
		pingLimit: 350,
		pings: {
			"ap-southeast": 380,
			"eu-central": 60,
			"us-east": 120,
			"us-west": 150,
		},
	},
	"76561198000000012": {
		pingLimit: null,
		pings: {
			"ap-southeast": 120,
			"eu-central": 40,
			"us-east": 110,
			"us-west": 160,
		},
	},
	"76561198000000013": {
		pingLimit: 200,
		pings: {
			"ap-southeast": 190,
			"eu-central": 150,
			"us-east": 30,
			"us-west": 70,
		},
	},
};

/** EXAMPLE DATA: friends' own parties, and a friend who ignores invites. */
const FRIEND_PARTIES: Readonly<Record<string, FriendParty>> = {
	"76561198000000012": { members: 3, mode: "request", requested: false },
	"76561198000000015": { members: 2, mode: "invite_only", requested: false },
};
const IGNORES_INVITES = new Set(["76561198000000014"]);
const asked = new Set<string>();

/** Friends asking to join the example merc's party (MOCK_PARTY=ping). */
export const requests: PartyPending[] = PING_SCENARIO
	? [
			{
				displayName: "Example Engie",
				image: null,
				sentAt: new Date().toISOString(),
				steamId: "76561198000000013",
			},
		]
	: [];

export function inviteMode() {
	return settings.inviteMode;
}

/** The example merc's auto-queue setting (dev-mock-post-match.ts). */
export function mockAutoQueue(): boolean {
	return settings.autoQueue;
}

/** Turns it on or off, as the post-match toggle does. */
export function setMockAutoQueue(on: boolean): void {
	settings = { ...settings, autoQueue: on };
}

/** The ping facts of one member of the party answer. */
export function memberPingFacts(steamId: string, you: boolean) {
	if (you) {
		return { pingLimit: settings.pingLimit, pings: myPings };
	}
	return MERCS[steamId] ?? { pingLimit: null, pings: null };
}

/** Why no region suits the whole party, or null. */
export function pingBlockOf(members: readonly NamedPingLimitMember[]) {
	return members.length > 1 ? (pingLimitBlock(members)?.reason ?? null) : null;
}

/** Keeps the pings a /party/ping or /party/queue body carries. */
export function notePings(body: Record<string, unknown>) {
	const pings = cleanRegionPings(body.pings);
	if (pings) {
		myPings = pings;
	}
}

export function friendFacts(steamId: string) {
	const party = FRIEND_PARTIES[steamId];
	return {
		party: party ? { ...party, requested: asked.has(steamId) } : null,
		takesInvites: !IGNORES_INVITES.has(steamId),
	};
}

/** A join from the friends list: "join", "asked", or the refusal's words. */
export function friendJoin(steamId: string): "asked" | "join" | string {
	const mode = FRIEND_PARTIES[steamId]?.mode ?? "freely";
	if (mode === "invite_only") {
		return "That party is invite only. Ask for an invite or the invite link.";
	}
	if (mode === "request") {
		asked.add(steamId);
		return "asked";
	}
	return "join";
}

/** The API's check of a PUT, from the game-data rules. */
function valid(
	value: Record<string, unknown>
): value is Record<string, unknown> & Partial<MatchmakingSettings> {
	return (
		(value.autoQueue === undefined || typeof value.autoQueue === "boolean") &&
		(value.ignoreInvites === undefined ||
			typeof value.ignoreInvites === "boolean") &&
		(value.inviteMode === undefined || isPartyInviteMode(value.inviteMode)) &&
		(value.pingLimit === undefined ||
			value.pingLimit === null ||
			isPingLimit(value.pingLimit))
	);
}

/** GET and PUT /api/renown/matchmaking-settings, or null for another path. */
export async function handleMockMatchmaking(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	if (new URL(request.url).pathname !== "/api/renown/matchmaking-settings") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (request.method === "PUT") {
		const body = await readJsonBody(request);
		if (!valid(body)) {
			return refuse("Invalid matchmaking settings", 400);
		}
		if (Date.now() - savedAt < MATCHMAKING_SETTINGS_GAP_MS) {
			return refuse("Settings save once a second at most", 429);
		}
		savedAt = Date.now();
		settings = {
			autoQueue: body.autoQueue ?? settings.autoQueue,
			ignoreInvites: body.ignoreInvites ?? settings.ignoreInvites,
			inviteMode: body.inviteMode ?? settings.inviteMode,
			pingLimit:
				body.pingLimit === undefined ? settings.pingLimit : body.pingLimit,
		};
	}
	return ok(settings);
}
