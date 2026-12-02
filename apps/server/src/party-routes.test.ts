import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import type {
	FriendsAnswer,
	PartyStatus,
	PlaylistEntry,
} from "@renown/game-data";

import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";

// Example data only: the mercs, servers and Steam answers below are made up.

type AuthSession = {
	user: {
		id: string;
		image?: string | null;
		name: string;
		role?: "admin" | "member";
	};
};

type MiddlewareContext = {
	set(name: string, value: unknown): void;
};

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
const syncToken = "renown-test-sync-token-012345678901234567890123";
const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: "http://localhost:3000",
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: "http://localhost:3000",
	STEAM_API_KEY: steamKey as string | undefined,
};
mock.module("@renown/env/server", () => ({ env: testEnv }));
mock.module("@renown/auth", () => ({
	auth: {
		api: { getSession: async () => authSession },
		handler: async () => new Response("Not implemented", { status: 501 }),
	},
}));
mock.module("evlog", () => ({ initLogger: () => undefined }));
mock.module("evlog/better-auth", () => ({
	createAuthMiddleware:
		() => async (_log: unknown, _headers: Headers, _path: string) =>
			undefined,
}));
mock.module("evlog/hono", () => ({
	evlog:
		() => async (context: MiddlewareContext, next: () => Promise<void>) => {
			context.set("log", {});
			await next();
		},
}));
mock.module("evlog/fs", () => ({ createFsDrain: () => undefined }));

const { default: app } = await import("./index");
const { queueTuning } = await import("./services/queue");
const { partyTuning } = await import("./services/party");
const { forgetSteamFriends } = await import("./steam-friends");
const { MEMBER_AWAY_MS, MEMBER_GONE_MS } = await import("./party-rules");
const { PREPARE_MS } = await import("./matchmaking");

const AVATAR = "https://avatars.steamstatic.com/example_medium.jpg";
const mercs = Array.from({ length: 8 }, (_, index) => ({
	id: `merc-${index + 1}`,
	name: `Example Merc ${index + 1}`,
	steamId: `7656119800000000${index + 1}`,
}));
const [leader, second, third] = mercs as [
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
];
/** A Steam friend of the leader who never signed up for Renown. */
const STRANGER_TO_RENOWN = "76561198000000091";
/** A Renown player who is nobody's Steam friend. */
const NOT_A_FRIEND = mercs[7] as (typeof mercs)[number];

/** What the made-up Steam answers for the leader's friends list. */
let steamFriends: "private" | "down" | string[] = [];
const steamCalls: string[] = [];

function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	steamCalls.push(url.pathname);
	if (url.searchParams.get("key") !== steamKey) {
		return Promise.resolve(new Response("Forbidden", { status: 403 }));
	}
	if (url.pathname.includes("GetFriendList")) {
		if (steamFriends === "private") {
			return Promise.resolve(new Response("{}", { status: 401 }));
		}
		if (steamFriends === "down") {
			return Promise.resolve(new Response("oops", { status: 503 }));
		}
		return Promise.resolve(
			Response.json({
				friendslist: {
					friends: steamFriends.map((steamid) => ({
						friend_since: 1,
						relationship: "friend",
						steamid,
					})),
				},
			})
		);
	}
	const ids = (url.searchParams.get("steamids") ?? "").split(",");
	return Promise.resolve(
		Response.json({
			response: {
				players: ids.map((steamid) => ({
					avatarmedium:
						steamid === second.steamId ? AVATAR : "http://evil.example/a.png",
					gameid: steamid === second.steamId ? "440" : undefined,
					personaname: `Steam Name ${steamid.slice(-2)}`,
					personastate: steamid === STRANGER_TO_RENOWN ? 0 : 1,
					steamid,
				})),
			},
		})
	);
}

function signIn(merc: (typeof mercs)[number], role?: "admin"): void {
	authSession = { user: { id: merc.id, image: AVATAR, name: merc.name, role } };
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return app.request(new Request(`http://renown.test${path}`, init));
}

async function post(
	path: string,
	body: unknown = {}
): Promise<{ data: PartyStatus; error?: string; response: Response }> {
	const response = await request(`/api/renown/party${path}`, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
		method: "POST",
	});
	const data = (await response.json()) as PartyStatus & { error?: string };
	return { data, error: data.error, response };
}

async function status(): Promise<PartyStatus> {
	const response = await request("/api/renown/party");
	expect(response.status).toBe(200);
	return (await response.json()) as PartyStatus;
}

/** The leader invites a merc, who accepts. Ends signed in as the leader. */
async function partyUp(...others: (typeof mercs)[number][]): Promise<string> {
	signIn(leader);
	const created = await post("/create");
	const code = created.data.party?.code ?? "";
	for (const other of others) {
		signIn(other);
		expect((await post("/join", { code })).response.status).toBe(200);
	}
	signIn(leader);
	return code;
}

function heartbeat(fields: FakeMongoDocument = {}): FakeMongoDocument {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_example",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players: 0,
		playlistId: "missions",
		sequence: 1,
		serverId: "teufort-01",
		status: "live",
		syncedAt: new Date(),
		...fields,
	};
}

/** A server that runs the given entry of the schedule. */
function serverOn(
	entry: PlaylistEntry,
	fields: FakeMongoDocument = {}
): FakeMongoDocument {
	return heartbeat({
		map: entry.mapId,
		missionId: (entry.popfile ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
		...fields,
	});
}

async function missions(): Promise<PlaylistEntry[]> {
	const response = await request("/api/renown/playlists");
	const body = (await response.json()) as {
		playlists: {
			current: { entries: PlaylistEntry[] };
			playlist: { id: string };
		}[];
	};
	return (
		body.playlists.find((state) => state.playlist.id === "missions")?.current
			.entries ?? []
	);
}

/** What the game server is told when it asks what to run. */
async function serverAsks(
	entry: PlaylistEntry | null,
	token: string | null = syncToken
): Promise<{
	inWindow: boolean;
	next: { mapId: string; popfile: string | null };
}> {
	const query = new URLSearchParams({ serverId: "teufort-01" });
	if (entry) {
		query.set("map", entry.mapId);
		query.set("popfile", entry.popfile ?? "");
	}
	const response = await request(
		`/api/renown/playlists/missions/server?${query}`,
		token ? { headers: { authorization: `Bearer ${token}` } } : undefined
	);
	expect(response.status).toBe(200);
	return (await response.json()) as never;
}

beforeEach(() => {
	database.clear();
	authSession = null;
	setSystemTime();
	queueTuning.lobbyMs = 0;
	queueTuning.statusMs = 0;
	queueTuning.wakeAfterMs = 0;
	queueTuning.changesPerWindow = 1000;
	partyTuning.clearedMs = 0;
	partyTuning.invitesPerWindow = 1000;
	partyTuning.codesPerMinute = 1000;
	testEnv.RENOWN_PLAY = "open";
	testEnv.STEAM_API_KEY = steamKey;
	steamFriends = [second.steamId, third.steamId, STRANGER_TO_RENOWN];
	steamCalls.length = 0;
	forgetSteamFriends();
	globalThis.fetch = fakeSteam as typeof fetch;
	database.seed(
		"account",
		mercs.map((merc) => ({
			accountId: merc.steamId,
			providerId: "steam",
			userId: merc.id,
		}))
	);
});

afterAll(() => {
	globalThis.fetch = realFetch;
	setSystemTime();
});

describe("Parties", () => {
	test("a party needs a signed-in Steam account and a request from Renown", async () => {
		expect((await request("/api/renown/party")).status).toBe(401);
		expect((await post("/create")).response.status).toBe(401);
		expect((await request("/api/renown/friends")).status).toBe(401);

		authSession = { user: { id: "email-only", name: "Example Email Merc" } };
		const noSteam = await request("/api/renown/party");
		expect(noSteam.status).toBe(409);
		expect(noSteam.headers.get("cache-control")).toContain("no-store");

		signIn(leader);
		const foreign = await request("/api/renown/party", {
			headers: { origin: "https://evil.example" },
		});
		expect(foreign.status).toBe(403);
		// A form another site submits is not JSON and is turned away.
		const form = await request("/api/renown/party/leave", {
			body: "x=1",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_parties")).toHaveLength(0);
	});

	test("a player alone has no party until they make one", async () => {
		signIn(leader);
		const alone = await status();
		expect(alone.party).toBeNull();
		expect(alone.queue).toBeNull();
		expect(alone.open).toBe(true);
		expect(alone.me).toEqual({
			cleared: [],
			displayName: "Example Merc 1",
			image: AVATAR,
			steamId: leader.steamId,
		});

		const made = await post("/create");
		expect(made.data.party?.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
		expect(made.data.party?.members).toEqual([
			{
				away: false,
				cleared: [],
				displayName: "Example Merc 1",
				image: AVATAR,
				leader: true,
				steamId: leader.steamId,
				you: true,
			},
		]);
		// Asking again keeps the same party and code.
		expect((await post("/create")).data.party?.id).toBe(made.data.party?.id);
		expect(database.documents("renown_parties")).toHaveLength(1);
	});

	test("only one of Steam's pictures is shown to other players", async () => {
		authSession = {
			user: {
				id: leader.id,
				image: "https://tracker.example/pixel.gif",
				name: "  ",
			},
		};
		const made = await post("/create");
		const [member] = made.data.party?.members ?? [];
		expect(member?.image).toBeNull();
		// A blank name falls back to a placeholder.
		expect(member?.displayName).toBe("Unlinked merc");
	});

	test("a Steam friend with a Renown account can be invited and accepts", async () => {
		signIn(leader);
		const sent = await post("/invite", { steamId: second.steamId });
		expect(sent.response.status).toBe(200);
		expect(sent.data.party?.pending).toEqual([
			{
				displayName: "Steam Name 02",
				image: AVATAR,
				sentAt: expect.any(String),
				steamId: second.steamId,
			},
		]);
		// Inviting twice changes nothing.
		expect(
			(await post("/invite", { steamId: second.steamId })).data.party?.pending
		).toHaveLength(1);

		signIn(second);
		const invited = await status();
		expect(invited.party).toBeNull();
		expect(invited.invites).toEqual([
			{
				from: {
					displayName: "Example Merc 1",
					image: AVATAR,
					steamId: leader.steamId,
				},
				members: 1,
				partyId: sent.data.party?.id ?? "",
				sentAt: expect.any(String),
			},
		]);

		const joined = await post("/join", { partyId: sent.data.party?.id });
		expect(joined.response.status).toBe(200);
		expect(joined.data.invites).toEqual([]);
		expect(joined.data.party?.pending).toEqual([]);
		expect(
			joined.data.party?.members.map((member) => [
				member.steamId,
				member.leader,
				member.you,
			])
		).toEqual([
			[leader.steamId, true, false],
			[second.steamId, false, true],
		]);
	});

	test("an invite can be declined, taken back, and runs out", async () => {
		signIn(leader);
		const sent = await post("/invite", { steamId: second.steamId });
		const partyId = sent.data.party?.id;
		signIn(second);
		expect((await post("/decline", { partyId })).data.invites).toEqual([]);
		expect((await post("/join", { partyId })).response.status).toBe(404);

		signIn(leader);
		await post("/invite", { steamId: second.steamId });
		expect(
			(await post("/kick", { steamId: second.steamId })).data.party?.pending
		).toEqual([]);

		await post("/invite", { steamId: second.steamId });
		setSystemTime(new Date(Date.now() + 601_000));
		signIn(second);
		expect((await status()).invites).toEqual([]);
		expect((await post("/join", { partyId })).response.status).toBe(404);
	});

	test("strangers cannot be invited, and nobody without an account", async () => {
		signIn(leader);
		const stranger = await post("/invite", { steamId: NOT_A_FRIEND.steamId });
		expect(stranger.response.status).toBe(403);
		const noAccount = await post("/invite", { steamId: STRANGER_TO_RENOWN });
		expect(noAccount.response.status).toBe(404);
		expect(noAccount.error).toContain("party link");
		expect((await post("/invite", { steamId: leader.steamId })).response.status).toBe(
			400
		);
		expect((await post("/invite", { steamId: "nope" })).response.status).toBe(
			400
		);

		steamFriends = "private";
		forgetSteamFriends();
		const hidden = await post("/invite", { steamId: second.steamId });
		expect(hidden.response.status).toBe(409);
		expect(hidden.error).toContain("not public");
		expect((await status()).party?.pending).toEqual([]);
	});

	test("the invite code lets a player in until the party is full", async () => {
		const code = await partyUp(second);
		expect((await status()).party?.members).toHaveLength(2);

		// Typed by hand: lower case and spaced.
		signIn(third);
		const typed = `${code.slice(0, 4)} ${code.slice(4)}`.toLowerCase();
		expect((await post("/join", { code: typed })).data.party?.members).toHaveLength(
			3
		);
		expect((await post("/join", { code: "AAAAAAAA" })).response.status).toBe(404);
		expect((await post("/join", { code: "not a code" })).response.status).toBe(
			400
		);

		for (const merc of mercs.slice(3, 6)) {
			signIn(merc);
			expect((await post("/join", { code })).response.status).toBe(200);
		}
		signIn(mercs[6] as (typeof mercs)[number]);
		const full = await post("/join", { code });
		expect(full.response.status).toBe(409);
		expect(full.error).toBe("That party is full");
	});

	test("joining another party leaves the first one", async () => {
		await partyUp(second);
		signIn(third);
		const other = await post("/create");
		signIn(second);
		const moved = await post("/join", { code: other.data.party?.code });
		expect(moved.data.party?.id).toBe(other.data.party?.id);
		signIn(leader);
		expect((await status()).party?.members).toHaveLength(1);
	});

	test("only the leader removes members, hands over and picks missions", async () => {
		await partyUp(second, third);
		const entries = await missions();
		const pick = { entryIds: [entries[0]?.id ?? ""], pick: "uncompleted" as const };

		signIn(second);
		expect((await post("/kick", { steamId: third.steamId })).response.status).toBe(
			403
		);
		expect(
			(await post("/promote", { steamId: second.steamId })).response.status
		).toBe(403);
		expect((await post("/selection", pick)).response.status).toBe(403);
		expect((await post("/queue")).response.status).toBe(403);

		signIn(leader);
		expect((await post("/selection", pick)).data.party?.selection).toEqual(pick);
		expect(
			(await post("/selection", { entryIds: ["../etc"], pick: "chosen" }))
				.response.status
		).toBe(400);
		const kicked = await post("/kick", { steamId: third.steamId });
		expect(kicked.data.party?.members.map((member) => member.steamId)).toEqual([
			leader.steamId,
			second.steamId,
		]);
		signIn(third);
		expect((await status()).party).toBeNull();

		signIn(leader);
		const handed = await post("/promote", { steamId: second.steamId });
		expect(handed.data.party?.members.find((member) => member.leader)?.steamId).toBe(
			second.steamId
		);
		expect((await post("/selection", pick)).response.status).toBe(403);
	});

	test("the next member leads when the leader leaves, and an empty party goes", async () => {
		await partyUp(second, third);
		expect((await post("/leave")).data.party).toBeNull();
		signIn(second);
		const rest = await status();
		expect(rest.party?.members.map((member) => [member.steamId, member.leader])).toEqual(
			[
				[second.steamId, true],
				[third.steamId, false],
			]
		);
		await post("/leave");
		signIn(third);
		await post("/leave");
		expect(database.documents("renown_parties")).toHaveLength(0);
	});

	test("a member who is gone shows as away and then drops out", async () => {
		await partyUp(second);
		setSystemTime(new Date(Date.now() + MEMBER_AWAY_MS + 1000));
		const away = await status();
		expect(away.party?.members.map((member) => member.away)).toEqual([
			false,
			true,
		]);
		setSystemTime(new Date(Date.now() + MEMBER_GONE_MS));
		expect((await status()).party?.members).toHaveLength(1);
		// The dropped member's browser comes back to no party.
		signIn(second);
		expect((await status()).party).toBeNull();
	});
});

describe("Steam friends", () => {
	async function friends(): Promise<FriendsAnswer> {
		const response = await request("/api/renown/friends");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("no-store");
		const text = await response.text();
		// The Web API key never leaves the server.
		expect(text).not.toContain(steamKey);
		return JSON.parse(text) as FriendsAnswer;
	}

	test("lists friends, who is on Renown and who is in the party", async () => {
		signIn(leader);
		await post("/invite", { steamId: third.steamId });
		signIn(second);
		// The second merc joins by code, so the leader's list shows them in.
		signIn(leader);
		const code = (await status()).party?.code;
		signIn(second);
		await post("/join", { code });

		signIn(leader);
		const answer = await friends();
		expect(answer.problem).toBeNull();
		expect(answer.more).toBe(0);
		expect(answer.friends).toEqual([
			{
				displayName: "Steam Name 02",
				image: AVATAR,
				inParty: true,
				invited: false,
				onRenown: true,
				status: "in_tf2",
				steamId: second.steamId,
			},
			{
				displayName: "Steam Name 03",
				// A picture from anywhere but Steam is not passed on.
				image: null,
				inParty: false,
				invited: true,
				onRenown: true,
				status: "online",
				steamId: third.steamId,
			},
			{
				displayName: "Steam Name 91",
				image: null,
				inParty: false,
				invited: false,
				onRenown: false,
				status: "offline",
				steamId: STRANGER_TO_RENOWN,
			},
		]);
	});

	test("asks Steam once and remembers the answer for a while", async () => {
		signIn(leader);
		await friends();
		await friends();
		expect(
			steamCalls.filter((path) => path.includes("GetFriendList"))
		).toHaveLength(1);
		expect(
			steamCalls.filter((path) => path.includes("GetPlayerSummaries"))
		).toHaveLength(1);
	});

	test("says why the list is empty", async () => {
		signIn(leader);
		steamFriends = "private";
		expect(await friends()).toEqual({ friends: [], more: 0, problem: "private" });
		forgetSteamFriends();
		steamFriends = "down";
		expect((await friends()).problem).toBe("unavailable");
		forgetSteamFriends();
		testEnv.STEAM_API_KEY = undefined;
		expect((await friends()).problem).toBe("off");
		expect(steamCalls.filter((path) => path.includes("GetFriendList"))).toHaveLength(
			2
		);
	});
});

describe("The party queue", () => {
	test("a party gets slots on one server, and any member can cancel", async () => {
		database.seed("renown_server_heartbeats", [
			heartbeat({ players: 5, serverId: "teufort-01" }),
			heartbeat({
				connectAddress: "203.0.113.6:27015",
				players: 3,
				serverId: "expeditions-01",
			}),
		]);
		await partyUp(second, third);
		const queued = await post("/queue");
		expect(queued.response.status).toBe(200);
		// The fuller server has one slot, so the party of three goes to the other.
		expect(queued.data.queue).toMatchObject({
			entryIds: [],
			match: { connectAddress: "203.0.113.6:27015", serverId: "expeditions-01" },
			position: 0,
			stage: "ready",
		});
		for (const merc of [second, third]) {
			signIn(merc);
			expect((await status()).queue?.match?.serverId).toBe("expeditions-01");
		}
		expect(
			database
				.documents("renown_queue_tickets")
				.map((ticket) => (ticket.match as { serverId: string }).serverId)
		).toEqual(["expeditions-01", "expeditions-01", "expeditions-01"]);

		signIn(third);
		expect((await post("/queue/leave")).data.queue).toBeNull();
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
		signIn(leader);
		expect((await status()).queue).toBeNull();
	});

	test("a party too big for the open slots waits in line", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 4 })]);
		await partyUp(second, third);
		const queued = await post("/queue");
		expect(queued.data.queue).toMatchObject({
			match: null,
			position: 1,
			stage: "searching",
		});
		expect(
			queued.data.lobby.playlists.find((entry) => entry.playlistId === "missions")
		).toMatchObject({ openSlots: 2, queued: 3 });
	});

	test("the queue stops when the party changes", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 4 })]);
		const code = await partyUp(second);
		await post("/queue");
		expect(database.documents("renown_queue_tickets")).toHaveLength(2);

		signIn(third);
		await post("/join", { code });
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);

		signIn(leader);
		await post("/queue");
		expect(database.documents("renown_queue_tickets")).toHaveLength(3);
		signIn(second);
		await post("/leave");
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
	});

	test("everyone has to be here to start, and nobody queues before the servers open", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 1 })]);
		await partyUp(second);
		setSystemTime(new Date(Date.now() + MEMBER_AWAY_MS + 1000));
		const away = await post("/queue");
		expect(away.response.status).toBe(409);
		expect(away.error).toContain("Example Merc 2 is away");

		setSystemTime();
		testEnv.RENOWN_PLAY = "closed";
		signIn(second);
		const closed = await status();
		expect(closed.open).toBe(false);
		expect(closed.party?.members).toHaveLength(2);
		signIn(leader);
		expect((await post("/queue")).response.status).toBe(403);
		expect(database.documents("renown_queue_tickets")).toHaveLength(0);
		// An admin can still go in to test.
		signIn(leader, "admin");
		expect((await status()).open).toBe(true);
	});

	test("without a server to wait for the queue says so", async () => {
		signIn(leader);
		const none = await post("/queue");
		expect(none.response.status).toBe(409);
		expect(none.error).toBe("No server is running these missions right now");
	});
});

describe("A queue for chosen missions", () => {
	test("an empty server is told to load the mission, then the party is let in", async () => {
		const [running, wanted, other] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		await partyUp(second);
		await post("/selection", { entryIds: [wanted.id, other.id], pick: "chosen" });

		// Before any order the server hears the usual rotation.
		expect((await serverAsks(running)).inWindow).toBe(true);

		const queued = await post("/queue");
		expect(queued.data.queue).toMatchObject({
			entryIds: [wanted.id, other.id],
			etaSeconds: 45,
			match: { connectAddress: null, entryId: wanted.id },
			position: 0,
			stage: "preparing",
		});
		expect(database.documents("renown_server_orders")).toMatchObject([
			{ _id: "teufort-01", entryId: wanted.id, wanted: [wanted.id, other.id] },
		]);

		// Without the sync token the order stays secret and changes nothing.
		const stranger = await serverAsks(running, null);
		expect(stranger.inWindow).toBe(true);
		expect((await serverAsks(running, "wrong-token")).inWindow).toBe(true);

		// The game server asks while it is empty: its map is out, the ordered
		// mission is next.
		const told = await serverAsks(running);
		expect(told.inWindow).toBe(false);
		expect(told.next).toMatchObject({
			mapId: wanted.mapId,
			popfile: wanted.popfile,
		});
		signIn(second);
		expect((await status()).queue?.stage).toBe("preparing");

		// It changed map and asks again from the ordered mission.
		const loaded = await serverAsks(wanted);
		expect(loaded.inWindow).toBe(true);
		// After it, the party's other mission comes next.
		expect(loaded.next.popfile).toBe(other.popfile);

		for (const merc of [leader, second]) {
			signIn(merc);
			expect((await status()).queue).toMatchObject({
				etaSeconds: null,
				match: {
					connectAddress: "203.0.113.5:27015",
					entryId: wanted.id,
					serverId: "teufort-01",
				},
				stage: "ready",
			});
		}
	});

	test("a server that runs a chosen mission is joined right away", async () => {
		const [first, wanted] = (await missions()) as [PlaylistEntry, PlaylistEntry];
		database.seed("renown_server_heartbeats", [
			serverOn(first, { players: 2, serverId: "teufort-01" }),
			serverOn(wanted, {
				connectAddress: "203.0.113.6:27015",
				players: 1,
				serverId: "expeditions-01",
			}),
		]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		const queued = await post("/queue");
		expect(queued.data.queue).toMatchObject({
			match: { entryId: wanted.id, serverId: "expeditions-01" },
			stage: "ready",
		});
		expect(database.documents("renown_server_orders")).toHaveLength(0);
	});

	test("a mission the server never loads sends the party back in line", async () => {
		const [running, wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		expect((await post("/queue")).data.queue?.stage).toBe("preparing");

		setSystemTime(new Date(Date.now() + PREPARE_MS + 1000));
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		const after = await status();
		// The server is not asked for that mission again for a while.
		expect(after.queue).toMatchObject({ match: null, stage: "searching" });
		expect(database.documents("renown_server_orders")).toHaveLength(0);
	});

	test("leaving the queue calls the order off", async () => {
		// Not the mission of the test before: the server is not asked for
		// that one again for a while.
		const [running, , wanted] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		database.seed("renown_server_heartbeats", [serverOn(running)]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		await post("/queue");
		expect(database.documents("renown_server_orders")).toHaveLength(1);
		await post("/queue/leave");
		expect(database.documents("renown_server_orders")).toHaveLength(0);
		expect((await serverAsks(running)).inWindow).toBe(true);
	});

	test("only uncompleted: missions every member cleared are left out", async () => {
		const [cleared, half, fresh] = (await missions()) as [
			PlaylistEntry,
			PlaylistEntry,
			PlaylistEntry,
		];
		const run = (steamId: string, entry: PlaylistEntry, completed = true) => ({
			completed,
			map: entry.mapId,
			missionId: (entry.popfile ?? "").replace(/[^A-Za-z0-9_-]/g, "-"),
			mode: "rift",
			playlistId: "missions",
			runId: `${steamId}-${entry.id}`,
			stars: completed ? 3 : 0,
			steamId,
			syncedAt: new Date(),
		});
		database.seed("renown_run_sessions", [
			run(leader.steamId, cleared),
			run(second.steamId, cleared),
			run(leader.steamId, half),
			// A run that was lost does not count.
			run(second.steamId, fresh, false),
		]);
		database.seed("renown_server_heartbeats", [heartbeat({ players: 5 })]);
		await partyUp(second);
		const picked = await post("/selection", {
			entryIds: [cleared.id, half.id, fresh.id],
			pick: "uncompleted",
		});
		expect(
			picked.data.party?.members.map((member) => member.cleared)
		).toEqual([[cleared.id, half.id], [cleared.id]]);
		expect(picked.data.me.cleared).toEqual([cleared.id, half.id]);

		const queued = await post("/queue");
		// Nobody cleared the third, one member still needs the second.
		expect(queued.data.queue?.entryIds).toEqual([fresh.id, half.id]);

		// With everything cleared the whole pick is queued again.
		await post("/queue/leave");
		await post("/selection", { entryIds: [cleared.id], pick: "uncompleted" });
		expect((await post("/queue")).data.queue?.entryIds).toEqual([cleared.id]);
	});
});
