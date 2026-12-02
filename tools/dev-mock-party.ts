// Parties, Steam friends and the party queue of the mock API (see
// dev-mock-api.ts). Example data only, kept in memory until the mock stops.
//
//   MOCK_PARTY=invited    start with an invite from another example party
//   MOCK_FRIENDS=private  the example merc's Steam friends list is private
//
// An invited friend who has Renown joins by themselves after 3 seconds, and a
// queue moves from searching to ready in about 20 seconds, so every stage of
// the party bar can be looked at.

import type {
	PartyPlaylistId,
	PartyStatus,
	QueueSelection,
	SteamFriend,
} from "../packages/game-data/src/index";
import {
	getPortalSnapshot,
	PARTY_MAX_MEMBERS,
	resolveSelection,
} from "../packages/game-data/src/index";

const ME = {
	displayName: "Example Merc",
	image: null as string | null,
	steamId: "76561198000000001",
};

const FRIENDS: (Omit<SteamFriend, "invited" | "inParty"> & {})[] = [
	{
		displayName: "Example Heavy",
		image: null,
		onRenown: true,
		status: "in_tf2",
		steamId: "76561198000000011",
	},
	{
		displayName: "Example Medic",
		image: null,
		onRenown: true,
		status: "online",
		steamId: "76561198000000012",
	},
	{
		displayName: "Example Engie",
		image: null,
		onRenown: true,
		status: "away",
		steamId: "76561198000000013",
	},
	{
		displayName: "Example Scout",
		image: null,
		onRenown: false,
		status: "online",
		steamId: "76561198000000014",
	},
	{
		displayName: "Example Demo",
		image: null,
		onRenown: true,
		status: "offline",
		steamId: "76561198000000015",
	},
	{
		displayName: "Example Sniper",
		image: null,
		onRenown: false,
		status: "offline",
		steamId: "76561198000000016",
	},
];

type Member = {
	displayName: string;
	image: string | null;
	joinedAt: number;
	steamId: string;
};

type MockParty = {
	code: string;
	id: string;
	invites: {
		displayName: string;
		image: string | null;
		sentAt: number;
		steamId: string;
	}[];
	leaderId: string;
	members: Member[];
	selection: QueueSelection;
};

let party: MockParty | null = null;
let queue: { entryIds: string[]; joinedAt: number } | null = null;
let incoming = process.env.MOCK_PARTY === "invited";
const friendsPrivate = process.env.MOCK_FRIENDS === "private";

function entries() {
	return getPortalSnapshot(new Date()).playlists.flatMap(
		(state) => state.current.entries
	);
}

/** Each example merc has cleared a few of the current entries. */
function clearedOf(steamId: string): string[] {
	const ids = entries().map((entry) => entry.id);
	const seed = Number(steamId.slice(-2));
	return ids.filter((_, index) => (index * 7 + seed) % 3 === 0);
}

function newParty(): MockParty {
	return {
		code: "K7MV3QXR",
		id: "00000000-0000-4000-8000-000000000001",
		invites: [],
		leaderId: ME.steamId,
		members: [{ ...ME, joinedAt: Date.now() }],
		selection: { entryIds: [], pick: "chosen" },
	};
}

/** Invited friends who have Renown say yes after 3 seconds. */
function settle() {
	if (!party) {
		return;
	}
	for (const invite of [...party.invites]) {
		if (
			Date.now() - invite.sentAt > 3000 &&
			party.members.length < PARTY_MAX_MEMBERS
		) {
			party.invites = party.invites.filter((entry) => entry !== invite);
			party.members.push({ ...invite, joinedAt: Date.now() });
		}
	}
}

function queueStatus(): PartyStatus["queue"] {
	if (!queue) {
		return null;
	}
	const seconds = (Date.now() - queue.joinedAt) / 1000;
	const entryId = queue.entryIds[0] ?? entries()[0]?.id ?? null;
	const label =
		entries().find((entry) => entry.id === entryId)?.title ?? "Any mission";
	const base = {
		entryIds: queue.entryIds,
		joinedAt: new Date(queue.joinedAt).toISOString(),
	};
	if (seconds < 6) {
		return {
			...base,
			etaSeconds: null,
			match: null,
			position: seconds < 3 ? 2 : 1,
			stage: "searching",
		};
	}
	const match = {
		entryId,
		expiresAt: new Date(queue.joinedAt + 120_000).toISOString(),
		label,
		serverId: "example-sg-01",
	};
	if (seconds < 12) {
		return {
			...base,
			etaSeconds: Math.ceil(12 - seconds) + 6,
			match: null,
			position: 1,
			stage: "starting",
		};
	}
	if (seconds < 18) {
		return {
			...base,
			etaSeconds: Math.ceil(18 - seconds),
			match: { ...match, connectAddress: null },
			position: 0,
			stage: "preparing",
		};
	}
	return {
		...base,
		etaSeconds: 0,
		match: { ...match, connectAddress: "203.0.113.10:27015" },
		position: 0,
		stage: "ready",
	};
}

function status(): PartyStatus {
	settle();
	const now = new Date().toISOString();
	const snapshot = getPortalSnapshot(new Date());
	return {
		generatedAt: now,
		invites: incoming
			? [
					{
						from: {
							displayName: "Example Pyro",
							image: null,
							steamId: "76561198000000021",
						},
						members: 3,
						partyId: "00000000-0000-4000-8000-000000000002",
						sentAt: now,
					},
				]
			: [],
		lobby: {
			generatedAt: now,
			playlists: snapshot.playlists.map((state, index) => ({
				etaSeconds: index === 0 ? null : 90,
				fleet: index === 0 ? "busy" : "idle",
				openSlots: index === 0 ? 2 : 0,
				playlistId: state.playlist.id as PartyPlaylistId,
				queued: index === 0 ? 3 : 0,
				servers: index === 0 ? 1 : 0,
			})),
		},
		me: { ...ME, cleared: clearedOf(ME.steamId) },
		open: true,
		party: party && {
			code: party.code,
			id: party.id,
			members: party.members.map((member) => ({
				away: member.steamId === "76561198000000013",
				cleared: clearedOf(member.steamId),
				displayName: member.displayName,
				image: member.image,
				leader: member.steamId === party?.leaderId,
				steamId: member.steamId,
				you: member.steamId === ME.steamId,
			})),
			pending: party.invites.map((invite) => ({
				...invite,
				sentAt: new Date(invite.sentAt).toISOString(),
			})),
			selection: party.selection,
		},
		queue: queueStatus(),
	};
}

function refuse(error: string, status = 409) {
	return { body: { error }, status };
}

/** Answers a party or friends request, or null when the path is another one. */
export async function handleMockParty(
	request: Request,
	signedIn: boolean
): Promise<{ body: unknown; status: number } | null> {
	const { pathname } = new URL(request.url);
	if (
		!(
			pathname === "/api/renown/friends" ||
			pathname.startsWith("/api/renown/party")
		)
	) {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (pathname === "/api/renown/friends") {
		if (friendsPrivate) {
			return {
				body: { friends: [], more: 0, problem: "private" },
				status: 200,
			};
		}
		const inParty = new Set(party?.members.map((member) => member.steamId));
		const invited = new Set(party?.invites.map((invite) => invite.steamId));
		return {
			body: {
				friends: FRIENDS.map((friend) => ({
					...friend,
					inParty: inParty.has(friend.steamId),
					invited: invited.has(friend.steamId),
				})),
				more: 0,
				problem: null,
			},
			status: 200,
		};
	}
	if (request.method === "GET") {
		return { body: status(), status: 200 };
	}
	const body = ((await request.json().catch(() => null)) ?? {}) as Record<
		string,
		unknown
	>;
	const action = pathname.slice("/api/renown/party".length);
	const leads = !party || party.leaderId === ME.steamId;
	switch (action) {
		case "/create":
			party ??= newParty();
			break;
		case "/invite": {
			const friend = FRIENDS.find((entry) => entry.steamId === body.steamId);
			if (!friend?.onRenown) {
				return refuse("That player has no Renown account yet");
			}
			party ??= newParty();
			if (party.members.length + party.invites.length >= PARTY_MAX_MEMBERS) {
				return refuse("The party is full");
			}
			if (!party.invites.some((invite) => invite.steamId === friend.steamId)) {
				party.invites.push({
					displayName: friend.displayName,
					image: friend.image,
					sentAt: Date.now(),
					steamId: friend.steamId,
				});
			}
			break;
		}
		case "/join":
			incoming = false;
			queue = null;
			party = {
				...newParty(),
				code: "P2RWD9TA",
				id: "00000000-0000-4000-8000-000000000002",
				leaderId: "76561198000000021",
				members: [
					{
						displayName: "Example Pyro",
						image: null,
						joinedAt: Date.now() - 60_000,
						steamId: "76561198000000021",
					},
					{
						displayName: "Example Spy",
						image: null,
						joinedAt: Date.now() - 50_000,
						steamId: "76561198000000022",
					},
					{
						displayName: "Example Soldier",
						image: null,
						joinedAt: Date.now() - 40_000,
						steamId: "76561198000000023",
					},
					{ ...ME, joinedAt: Date.now() },
				],
			};
			break;
		case "/decline":
			incoming = false;
			break;
		case "/leave":
			party = null;
			queue = null;
			break;
		case "/kick":
			if (!(party && leads)) {
				return refuse("Only the party leader can do that", 403);
			}
			party.members = party.members.filter(
				(member) =>
					member.steamId !== body.steamId || member.steamId === ME.steamId
			);
			party.invites = party.invites.filter(
				(invite) => invite.steamId !== body.steamId
			);
			break;
		case "/promote":
			if (!(party && leads)) {
				return refuse("Only the party leader can do that", 403);
			}
			if (party.members.some((member) => member.steamId === body.steamId)) {
				party.leaderId = String(body.steamId);
			}
			break;
		case "/selection":
			if (!leads) {
				return refuse("Only the party leader can do that", 403);
			}
			party ??= newParty();
			party.selection = {
				entryIds: Array.isArray(body.entryIds) ? body.entryIds.map(String) : [],
				pick: body.pick === "uncompleted" ? "uncompleted" : "chosen",
			};
			queue = null;
			break;
		case "/queue": {
			if (!leads) {
				return refuse("Only the party leader can do that", 403);
			}
			const selection = party?.selection ?? { entryIds: [], pick: "chosen" };
			const members = party?.members ?? [{ ...ME, joinedAt: 0 }];
			const resolved = resolveSelection(
				selection,
				entries().map((entry) => entry.id),
				members.map((member) => clearedOf(member.steamId))
			);
			queue = { entryIds: [...resolved.entryIds], joinedAt: Date.now() };
			break;
		}
		case "/queue/leave":
			queue = null;
			break;
		default:
			return refuse("Not in the mock API", 404);
	}
	return { body: status(), status: 200 };
}
