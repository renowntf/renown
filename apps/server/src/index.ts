import { devToolsMiddleware } from "@ai-sdk/devtools";
import { google } from "@ai-sdk/google";
import { serve } from "@hono/node-server";
import { auth } from "@renown/auth";
import { client } from "@renown/db";
import { env } from "@renown/env/server";
import {
	DEFAULT_ACTIVITY,
	DEFAULT_LEADERBOARDS,
	DEFAULT_PROFILE,
	DEFAULT_RUNS,
	DEFAULT_SEASON,
	getPortalSnapshot,
	SPELL_SHOP_ITEMS,
} from "@renown/game-data";
import {
	convertToModelMessages,
	createUIMessageStreamResponse,
	streamText,
	toUIMessageStream,
	wrapLanguageModel,
} from "ai";
import { initLogger } from "evlog";
import { createAILogger, createEvlogIntegration } from "evlog/ai";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import { createFsDrain } from "evlog/fs";
import { type EvlogVariables, evlog } from "evlog/hono";
import { Hono } from "hono";
import { fileURLToPath } from "node:url";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { z } from "zod";

import {
	renownSyncPayloadSchema,
	validateRenownSyncSemantics,
} from "./renown-sync-schema";

initLogger({
	env: { service: "renown-server" },
});

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

const app = new Hono<EvlogVariables>();
const aiTextPartSchema = z
	.object({
		text: z.string().max(20_000),
		type: z.literal("text"),
	})
	.strict();
const aiMessageSchema = z
	.object({
		id: z.string().max(128).optional(),
		parts: z.array(aiTextPartSchema).max(64),
		role: z.enum(["user", "assistant"]),
	})
	.passthrough();
const aiRequestSchema = z
	.object({
		messages: z.array(aiMessageSchema).min(1).max(64),
	})
	.strict();
const motdTicketRequestSchema = z
	.object({
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: z.string().regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/),
	})
	.strict();
const playerConfigQuerySchema = z
	.object({
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: z.string().regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/),
	})
	.strict();
const seasonConfigSchema = z
	.object({
		endDate: z.iso.date().nullable(),
		id: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		label: z.string().min(1).max(96),
		number: z.number().int().nonnegative().max(999),
		passLevels: z.number().int().min(1).max(100),
		startDate: z.iso.date(),
	})
	.strict();
const contractDefinitionSchema = z
	.object({
		actorField: z.string().regex(/^[a-z0-9_]{1,32}$/),
		actorType: z.enum(["auto", "index", "userid", "team"]),
		amountField: z.string().regex(/^[a-z0-9_]{0,32}$/),
		cadence: z.enum(["daily", "weekly", "season", "loop"]),
		displayName: z.string().min(1).max(96),
		event: z.string().regex(/^[a-z0-9_]{1,64}$/),
		filters: z
			.record(z.string().regex(/^[a-z0-9_]{1,32}$/), z.string().max(64))
			.default({}),
		id: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		map: z.string().regex(/^[a-z0-9_*]{1,64}$/),
		mission: z.string().max(96),
		mode: z.enum(["any", "rift", "expedition", "aot"]),
		rewards: z
			.object({
				badge: z.string().max(96),
				bonusXp: z.number().int().nonnegative().max(1_000_000),
				cosmetic: z.string().max(96),
				title: z.string().max(96),
			})
			.strict(),
		target: z.number().int().positive().max(1_000_000_000),
	})
	.strict();
const adminConfigSchema = z
	.object({
		contracts: z.array(contractDefinitionSchema).max(128).default([]),
		mapContracts: z
			.record(
				z.string().regex(/^[a-z0-9_]{1,64}$/),
				z.array(z.string().regex(/^[a-z0-9_-]{1,64}$/)).max(64)
			)
			.default({}),
		season: seasonConfigSchema,
	})
	.strict();
const leaderboardQuerySchema = z
	.object({
		map: z
			.string()
			.regex(/^[a-z0-9_]{1,64}$/)
			.optional(),
		mode: z.enum(["rift", "expedition", "aot"]).optional(),
		scope: z.enum(["wave", "mission", "season", "career"]).default("season"),
	})
	.strict();
const profileUpdateSchema = z
	.object({
		badges: z.array(z.string().max(64)).max(5),
		statDisplays: z
			.array(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/))
			.max(9),
	})
	.strict();
const spellPurchaseSchema = z
	.object({
		itemId: z.string().regex(/^[a-z0-9-]{1,64}$/),
		slot: z.enum(["primary", "secondary", "melee"]),
	})
	.strict();

type StoredRenownConfig = {
	_id: string;
	season: z.infer<typeof seasonConfigSchema>;
	mapContracts: Record<string, string[]>;
	contracts: Array<z.infer<typeof contractDefinitionSchema>>;
	updatedAt: Date;
};

type StoredServerProgress = {
	steamId: string;
	syncedAt?: Date;
	xp?: { spellShards?: number };
};

type StoredSpellLoadout = {
	_id: string;
	ownedSpellItems?: string[];
	spellShards?: number;
	updatedAt?: Date;
	weaponSpells?: {
		melee?: string | null;
		primary?: string | null;
		secondary?: string | null;
	};
};

async function readRenownConfig() {
	try {
		const stored = await client
			.collection<StoredRenownConfig>("renown_game_config")
			.findOne({ _id: "current" });
		return stored
			? {
					contracts: stored.contracts ?? [],
					mapContracts: stored.mapContracts,
					season: stored.season,
				}
			: { contracts: [], mapContracts: {}, season: DEFAULT_SEASON };
	} catch {
		return { contracts: [], mapContracts: {}, season: DEFAULT_SEASON };
	}
}

async function isRenownAdmin(c: { req: { raw: Request } }): Promise<boolean> {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	return (session?.user as { role?: unknown } | undefined)?.role === "admin";
}

async function findSteamIdForUser(userId: string): Promise<string | undefined> {
	try {
		const account = await client
			.collection<{ accountId?: string; providerId?: string; userId?: string }>(
				"account"
			)
			.findOne({ providerId: "steam", userId });
		if (
			account?.providerId === "steam" &&
			typeof account.accountId === "string" &&
			/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/.test(account.accountId)
		) {
			return account.accountId;
		}
	} catch {
		// Steam account lookup is optional for email-only Better Auth accounts.
	}
	return;
}

async function findLatestServerProgress(
	steamId: string
): Promise<StoredServerProgress | undefined> {
	const rows = await client
		.collection<StoredServerProgress>("renown_server_progress")
		.find({ steamId })
		.sort({ syncedAt: -1 })
		.limit(1)
		.toArray();
	return rows[0];
}

async function hashMotdTicket(ticket: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(ticket)
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("");
}

app.use(
	evlog({
		drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain(),
	})
);
app.use("*", async (c, next) => {
	await identifyUser(c.get("log"), c.req.raw.headers, c.req.path);
	await next();
});

app.use(
	"/*",
	cors({
		allowHeaders: ["Content-Type", "Authorization"],
		allowMethods: ["GET", "POST", "OPTIONS"],
		credentials: true,
		origin: env.CORS_ORIGIN,
	})
);
app.use(
	"/api/renown/server-sync",
	bodyLimit({
		maxSize: 1_000_000,
		onError: (c) => c.json({ error: "Sync payload is too large" }, 413),
	})
);
app.use(
	"/api/renown/motd-ticket",
	bodyLimit({
		maxSize: 4096,
		onError: (c) => c.json({ error: "MOTD ticket request is too large" }, 413),
	})
);
app.use(
	"/api/renown/admin/config",
	bodyLimit({
		maxSize: 250_000,
		onError: (c) => c.json({ error: "Admin configuration is too large" }, 413),
	})
);
app.use(
	"/api/renown/profile",
	bodyLimit({
		maxSize: 16_384,
		onError: (c) => c.json({ error: "Profile payload is too large" }, 413),
	})
);
app.use(
	"/api/renown/spell-shop/purchase",
	bodyLimit({
		maxSize: 4096,
		onError: (c) =>
			c.json({ error: "Spell purchase payload is too large" }, 413),
	})
);
app.use(
	"/ai",
	bodyLimit({
		maxSize: 200_000,
		onError: (c) => c.json({ error: "AI request is too large" }, 413),
	})
);

app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

app.get("/api/renown/portal", async (c) => {
	const config = await readRenownConfig();
	const snapshot = getPortalSnapshot(new Date());
	let recentRuns = snapshot.recentRuns;
	try {
		const rows = await client
			.collection("renown_run_sessions")
			.find({})
			.sort({ syncedAt: -1 })
			.limit(12)
			.toArray();
		if (rows.length > 0) {
			recentRuns = rows.map((row) => ({
				completed: row.completed === true,
				displayName:
					typeof row.displayName === "string"
						? row.displayName
						: `Steam ${typeof row.steamId === "string" ? row.steamId.slice(-6) : "player"}`,
				ducksEarned: typeof row.ducksEarned === "number" ? row.ducksEarned : 0,
				durationSeconds:
					typeof row.durationSeconds === "number" ? row.durationSeconds : 0,
				id: `${String(row.runId ?? row._id)}-${String(row.steamId ?? "player")}`,
				mapId: typeof row.map === "string" ? row.map : "unknown",
				mission: typeof row.missionId === "string" ? row.missionId : "run",
				mode: row.mode as "rift" | "expedition" | "aot",
				serverLabel:
					typeof row.serverId === "string" ? row.serverId : "Renown server",
				stars: typeof row.stars === "number" ? row.stars : 0,
				wave: typeof row.wave === "number" ? row.wave : 0,
				waveStars: Array.isArray(row.waveStars) ? row.waveStars : [],
			}));
		}
	} catch {
		// Use the seeded preview records until the live collection has data.
	}
	return c.json({ ...snapshot, recentRuns, season: config.season }, 200, {
		"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
	});
});

app.get("/api/renown/leaderboards", async (c) => {
	const parsed = leaderboardQuerySchema.safeParse({
		map: c.req.query("map"),
		mode: c.req.query("mode"),
		scope: c.req.query("scope"),
	});
	if (!parsed.success) {
		return c.json({ error: "Invalid leaderboard query" }, 400);
	}

	const fallback = DEFAULT_LEADERBOARDS[parsed.data.scope];
	try {
		const filter: Record<string, string> = {};
		if (parsed.data.map) {
			filter.mapId = parsed.data.map;
		}
		if (parsed.data.mode) {
			filter.mode = parsed.data.mode;
		}
		const sortDirection = parsed.data.scope === "mission" ? 1 : -1;
		const entries = await client
			.collection("renown_leaderboard_entries")
			.find({ scope: parsed.data.scope, ...filter })
			.sort({ updatedAt: 1, value: sortDirection })
			.limit(50)
			.toArray();
		if (entries.length > 0) {
			return c.json({ entries, scope: parsed.data.scope });
		}
	} catch {
		// Public portal data must still render while Mongo is unavailable.
	}
	return c.json({ entries: fallback, scope: parsed.data.scope });
});

app.get("/api/renown/activity", async (c) => {
	try {
		const cutoff = new Date(Date.now() - 180_000);
		const rows = await client
			.collection("renown_server_progress")
			.find({ syncedAt: { $gte: cutoff } })
			.limit(500)
			.toArray();
		const grouped = new Map<
			string,
			{
				id: string;
				label: string;
				mapId: string;
				mode: "rift" | "expedition" | "aot";
				mission: string;
				players: number;
				maxPlayers: number;
				status: "live" | "starting" | "quiet";
				connectAddress: null;
				members: Array<{ displayName: string; status: string }>;
			}
		>();
		for (const row of rows) {
			if (
				typeof row.serverId !== "string" ||
				typeof row.map !== "string" ||
				!["rift", "expedition", "aot"].includes(row.mode)
			) {
				continue;
			}
			const current = grouped.get(row.serverId) ?? {
				connectAddress: null,
				id: row.serverId,
				label: row.serverId,
				mapId: row.map,
				maxPlayers: row.mode === "aot" ? 12 : 10,
				members: [],
				mission:
					typeof row.mode === "string" && row.mode === "rift"
						? "Mission in progress"
						: "Run in progress",
				mode: row.mode as "rift" | "expedition" | "aot",
				players: 0,
				status: "live",
			};
			current.players += 1;
			if (typeof row.steamId === "string") {
				current.members.push({
					displayName: `Steam ${row.steamId.slice(-6)}`,
					status: "In game",
				});
			}
			grouped.set(row.serverId, current);
		}
		if (grouped.size > 0) {
			return c.json({ servers: [...grouped.values()] });
		}
	} catch {
		// The lobby must remain useful while the analytics collection is cold.
	}
	return c.json({ servers: DEFAULT_ACTIVITY });
});

app.get("/api/renown/runs", async (c) => {
	try {
		const rows = await client
			.collection("renown_run_sessions")
			.find({})
			.sort({ syncedAt: -1 })
			.limit(50)
			.toArray();
		const sessions = rows.map((row) => ({
			completed: row.completed === true,
			displayName:
				typeof row.displayName === "string"
					? row.displayName
					: `Steam ${typeof row.steamId === "string" ? row.steamId.slice(-6) : "player"}`,
			ducksEarned: typeof row.ducksEarned === "number" ? row.ducksEarned : 0,
			durationSeconds:
				typeof row.durationSeconds === "number" ? row.durationSeconds : 0,
			id:
				typeof row.runId === "string"
					? `${row.runId}-${row.steamId}`
					: String(row._id),
			mapId: typeof row.map === "string" ? row.map : "unknown",
			mission: typeof row.missionId === "string" ? row.missionId : "run",
			mode: row.mode,
			serverLabel:
				typeof row.serverId === "string" ? row.serverId : "Renown server",
			stars: typeof row.stars === "number" ? row.stars : 0,
			wave: typeof row.wave === "number" ? row.wave : 0,
			waveStars: Array.isArray(row.waveStars) ? row.waveStars : [],
		}));
		if (sessions.length > 0) {
			return c.json({ sessions });
		}
	} catch {
		// Fall through to the safe demo board while the database is unavailable.
	}
	return c.json({ sessions: DEFAULT_RUNS });
});

app.get("/api/renown/profile", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	try {
		const stored = await client
			.collection<{
				_id: string;
				badges?: string[];
				ownedSpellItems?: string[];
				spellShards?: number;
				statDisplays?: string[];
			}>("renown_profiles")
			.findOne({ _id: session.user.id });
		const steamId = await findSteamIdForUser(session.user.id);
		const latest = steamId
			? await findLatestServerProgress(steamId)
			: undefined;
		const loadout = steamId
			? await client
					.collection<StoredSpellLoadout>("renown_spell_loadouts")
					.findOne({ _id: steamId })
			: undefined;
		return c.json({
			...DEFAULT_PROFILE,
			badges: stored?.badges ?? DEFAULT_PROFILE.badges,
			displayName: session.user.name || DEFAULT_PROFILE.displayName,
			ownedSpellItems:
				loadout?.ownedSpellItems ??
				stored?.ownedSpellItems ??
				DEFAULT_PROFILE.ownedSpellItems,
			spellShards:
				loadout?.spellShards ??
				stored?.spellShards ??
				latest?.xp?.spellShards ??
				DEFAULT_PROFILE.spellShards,
			statDisplays: stored?.statDisplays ?? DEFAULT_PROFILE.statDisplays,
		});
	} catch {
		return c.json({
			...DEFAULT_PROFILE,
			displayName: session.user.name || DEFAULT_PROFILE.displayName,
		});
	}
});

app.post("/api/renown/spell-shop/purchase", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "Spell purchase payload must be JSON" }, 415);
	}
	const parsed = spellPurchaseSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success) {
		return c.json({ error: "Invalid spell purchase" }, 400);
	}
	const item = SPELL_SHOP_ITEMS.find(
		(candidate) => candidate.id === parsed.data.itemId
	);
	if (!item || (item.targetSlot === "melee" && parsed.data.slot !== "melee")) {
		return c.json({ error: "Invalid spell item or weapon lane" }, 400);
	}

	try {
		const steamId = await findSteamIdForUser(session.user.id);
		if (!steamId) {
			return c.json(
				{ error: "Steam account required for spell imprints" },
				409
			);
		}
		const latest = await findLatestServerProgress(steamId);
		const syncedBalance = latest?.xp?.spellShards;
		if (typeof syncedBalance !== "number") {
			return c.json(
				{ error: "Play a Renown round before spending Spell Shards" },
				409
			);
		}

		const loadouts = client.collection<StoredSpellLoadout>(
			"renown_spell_loadouts"
		);
		await loadouts.createIndex({ _id: 1 }, { unique: true });
		await loadouts.updateOne(
			{ _id: steamId },
			{
				$setOnInsert: {
					ownedSpellItems: [],
					spellShards: syncedBalance,
					updatedAt: new Date(),
					weaponSpells: {
						melee: null,
						primary: null,
						secondary: null,
					},
				},
			},
			{ upsert: true }
		);
		const result = await loadouts.updateOne(
			{
				_id: steamId,
				ownedSpellItems: { $ne: item.id },
				spellShards: { $gte: item.costSpellShards },
			},
			{
				$addToSet: { ownedSpellItems: item.id },
				$inc: { spellShards: -item.costSpellShards },
				$set: {
					[`weaponSpells.${parsed.data.slot}`]: item.attributeName,
					updatedAt: new Date(),
				},
			}
		);
		if (result.matchedCount !== 1) {
			return c.json(
				{
					error:
						"Spell Shards are insufficient or the imprint is already owned",
				},
				409
			);
		}
		const updated = await loadouts.findOne({ _id: steamId });
		return c.json(
			{
				itemId: item.id,
				ownedSpellItems: updated?.ownedSpellItems ?? [],
				saved: true,
				slot: parsed.data.slot,
				spellShards: updated?.spellShards ?? 0,
			},
			202
		);
	} catch {
		return c.json({ error: "Could not persist spell imprint" }, 503);
	}
});

app.post("/api/renown/profile", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	const parsed = profileUpdateSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success) {
		return c.json({ error: "Invalid profile layout" }, 400);
	}
	const allowedStats = new Set(
		DEFAULT_PROFILE.statDisplays
			.filter((display) => display.unlocked)
			.map((display) => display.key)
	);
	const allowedBadges = new Set(DEFAULT_PROFILE.badges);
	if (
		parsed.data.statDisplays.some((key) => !allowedStats.has(key as never)) ||
		parsed.data.badges.some((badge) => !allowedBadges.has(badge))
	) {
		return c.json(
			{ error: "Profile contains a locked display or unknown badge" },
			400
		);
	}
	try {
		await client
			.collection<{ _id: string; statDisplays: string[]; badges: string[] }>(
				"renown_profiles"
			)
			.updateOne(
				{ _id: session.user.id },
				{
					$set: {
						badges: parsed.data.badges,
						statDisplays: parsed.data.statDisplays,
						updatedAt: new Date(),
					},
				},
				{ upsert: true }
			);
	} catch {
		return c.json({ error: "Could not save profile layout" }, 503);
	}
	return c.json({ saved: true, ...parsed.data }, 202);
});

app.get("/api/renown/admin/config", async (c) => {
	if (!(await isRenownAdmin(c))) {
		return c.json({ error: "Admin role required" }, 403);
	}
	return c.json(await readRenownConfig());
});

app.get("/api/renown/server-config", async (c) => {
	if (
		!(env.RENOWN_SYNC_TOKEN && env.RENOWN_SYNC_SERVER_ID) ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "Server config endpoint is not configured" }, 503);
	}
	if (c.req.query("serverId") !== env.RENOWN_SYNC_SERVER_ID) {
		return c.json({ error: "Unknown sync server" }, 403);
	}
	const config = await readRenownConfig();
	return c.json({ contracts: config.contracts, season: config.season }, 200, {
		"Cache-Control": "no-store",
	});
});

app.get("/api/renown/player-config", async (c) => {
	if (
		!(env.RENOWN_SYNC_TOKEN && env.RENOWN_SYNC_SERVER_ID) ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "Player config endpoint is not configured" }, 503);
	}
	const parsed = playerConfigQuerySchema.safeParse({
		serverId: c.req.query("serverId"),
		steamId: c.req.query("steamId"),
	});
	if (!parsed.success || parsed.data.serverId !== env.RENOWN_SYNC_SERVER_ID) {
		return c.json({ error: "Invalid player config request" }, 403);
	}
	try {
		const loadout = await client
			.collection<StoredSpellLoadout>("renown_spell_loadouts")
			.findOne({ _id: parsed.data.steamId });
		if (!loadout) {
			return c.json({ error: "No remote spell loadout" }, 404);
		}
		const allowedItems = new Set(SPELL_SHOP_ITEMS.map((item) => item.id));
		return c.json(
			{
				ownedSpellItems: (loadout.ownedSpellItems ?? []).filter((item) =>
					allowedItems.has(item)
				),
				spellShards: Math.max(0, loadout.spellShards ?? 0),
				weaponSpells: {
					melee: loadout.weaponSpells?.melee ?? null,
					primary: loadout.weaponSpells?.primary ?? null,
					secondary: loadout.weaponSpells?.secondary ?? null,
				},
			},
			200,
			{ "Cache-Control": "no-store" }
		);
	} catch {
		return c.json({ error: "Could not read player config" }, 503);
	}
});

app.post("/api/renown/admin/config", async (c) => {
	if (!(await isRenownAdmin(c))) {
		return c.json({ error: "Admin role required" }, 403);
	}
	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "Config payload must be JSON" }, 415);
	}
	const parsed = adminConfigSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success) {
		return c.json({ error: "Invalid admin configuration" }, 400);
	}
	try {
		await client.collection<StoredRenownConfig>("renown_game_config").updateOne(
			{ _id: "current" },
			{
				$set: {
					contracts: parsed.data.contracts,
					mapContracts: parsed.data.mapContracts,
					season: parsed.data.season,
					updatedAt: new Date(),
				},
			},
			{ upsert: true }
		);
	} catch {
		return c.json({ error: "Could not persist admin configuration" }, 503);
	}
	return c.json({ saved: true, ...parsed.data }, 202);
});

app.post("/api/renown/motd-ticket", async (c) => {
	if (
		!(env.RENOWN_SYNC_TOKEN && env.RENOWN_SYNC_SERVER_ID) ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "MOTD ticket endpoint is not configured" }, 503);
	}
	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "MOTD ticket payload must be JSON" }, 415);
	}
	const parsed = motdTicketRequestSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success || parsed.data.serverId !== env.RENOWN_SYNC_SERVER_ID) {
		return c.json({ error: "Invalid MOTD ticket request" }, 400);
	}

	const ticket = `${crypto.randomUUID()}${crypto.randomUUID()}`;
	try {
		const collection = client.collection("renown_motd_tickets");
		await collection.createIndex({ tokenHash: 1 }, { unique: true });
		await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
		await collection.insertOne({
			createdAt: new Date(),
			expiresAt: new Date(Date.now() + 60_000),
			serverId: parsed.data.serverId,
			steamId: parsed.data.steamId,
			tokenHash: await hashMotdTicket(ticket),
		});
	} catch {
		return c.json({ error: "Could not create MOTD ticket" }, 503);
	}

	return c.json({ ticket }, 201, { "Cache-Control": "no-store" });
});

app.post("/api/renown/server-sync", async (c) => {
	if (
		!(env.RENOWN_SYNC_TOKEN && env.RENOWN_SYNC_SERVER_ID) ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "Sync endpoint is not configured" }, 503);
	}

	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "Sync payload must be JSON" }, 415);
	}

	const body = await c.req.json().catch(() => null);
	const parsed = renownSyncPayloadSchema.safeParse(body);
	if (!parsed.success) {
		return c.json({ error: "Invalid sync payload" }, 400);
	}
	if (parsed.data.serverId !== env.RENOWN_SYNC_SERVER_ID) {
		return c.json({ error: "Unknown sync server" }, 403);
	}
	const configuredContractGoals = new Map(
		(await readRenownConfig()).contracts.map(
			(contract) => [contract.id, contract.target] as const
		)
	);
	const semanticError = validateRenownSyncSemantics(
		parsed.data,
		configuredContractGoals
	);
	if (semanticError) {
		return c.json({ error: semanticError }, 400);
	}
	if (Math.abs(Date.now() - Date.parse(parsed.data.syncedAt)) > 300_000) {
		return c.json(
			{ error: "Sync timestamp is outside the accepted window" },
			409
		);
	}

	try {
		const collection = client.collection("renown_server_progress");
		await collection.createIndex({ serverId: 1, steamId: 1 }, { unique: true });
		const existing = await collection.findOne(
			{ serverId: parsed.data.serverId, steamId: parsed.data.steamId },
			{ projection: { sequence: 1 } }
		);
		if (
			existing &&
			typeof existing.sequence === "number" &&
			parsed.data.sequence <= existing.sequence
		) {
			return c.json({ error: "Stale sync snapshot" }, 409);
		}
		await collection.updateOne(
			{
				sequence: { $lt: parsed.data.sequence },
				serverId: parsed.data.serverId,
				steamId: parsed.data.steamId,
			},
			{
				$set: {
					contracts: parsed.data.contracts,
					map: parsed.data.map,
					mode: parsed.data.mode,
					sequence: parsed.data.sequence,
					stats: parsed.data.stats,
					syncedAt: new Date(parsed.data.syncedAt),
					xp: parsed.data.xp,
				},
				$setOnInsert: { firstSeenAt: new Date() },
			},
			{ upsert: true }
		);

		const leaderboard = client.collection("renown_leaderboard_entries");
		await leaderboard.createIndex(
			{ mapId: 1, mode: 1, scope: 1, steamId: 1 },
			{ unique: true }
		);
		await leaderboard.updateOne(
			{
				mapId: "global",
				mode: "global",
				scope: "season",
				steamId: parsed.data.steamId,
			},
			{
				$set: {
					displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
					unit: "level",
					updatedAt: new Date(),
					value: parsed.data.xp.seasonPassLevel,
				},
				$setOnInsert: { firstSeenAt: new Date() },
			},
			{ upsert: true }
		);
		await leaderboard.updateOne(
			{
				mapId: "global",
				mode: "global",
				scope: "career",
				steamId: parsed.data.steamId,
			},
			{
				$set: {
					displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
					unit: "level",
					updatedAt: new Date(),
					value: parsed.data.xp.careerLevel,
				},
				$setOnInsert: { firstSeenAt: new Date() },
			},
			{ upsert: true }
		);

		if (parsed.data.run) {
			const sessions = client.collection("renown_run_sessions");
			await sessions.createIndex(
				{ runId: 1, serverId: 1, steamId: 1 },
				{ unique: true }
			);
			await sessions.updateOne(
				{
					runId: parsed.data.run.runId,
					serverId: parsed.data.serverId,
					steamId: parsed.data.steamId,
				},
				{
					$set: {
						completed: parsed.data.run.completed,
						displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
						ducksEarned: parsed.data.run.ducksEarned,
						durationSeconds: parsed.data.run.durationSeconds,
						map: parsed.data.map,
						missionId: parsed.data.run.missionId,
						mode: parsed.data.mode,
						stars: parsed.data.run.stars,
						syncedAt: new Date(parsed.data.syncedAt),
						wave: parsed.data.run.wave,
						waveStars: parsed.data.run.waveStars,
					},
					$setOnInsert: { firstSeenAt: new Date() },
				},
				{ upsert: true }
			);
			const runFilter = {
				mapId: parsed.data.map,
				mode: parsed.data.mode,
				scope: "wave",
				steamId: parsed.data.steamId,
			};
			const waveValue = parsed.data.run.wave;
			const existingWave = await leaderboard.findOne(runFilter);
			if (
				!existingWave ||
				typeof existingWave.value !== "number" ||
				waveValue > existingWave.value
			) {
				await leaderboard.updateOne(
					runFilter,
					{
						$set: {
							displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
							unit: "waves",
							updatedAt: new Date(),
							value: waveValue,
						},
						$setOnInsert: { firstSeenAt: new Date() },
					},
					{ upsert: true }
				);
			}
			if (parsed.data.run.completed) {
				const missionFilter = {
					mapId: parsed.data.map,
					mode: parsed.data.mode,
					scope: "mission",
					steamId: parsed.data.steamId,
				};
				const existingMission = await leaderboard.findOne(missionFilter);
				if (
					!existingMission ||
					typeof existingMission.value !== "number" ||
					parsed.data.run.durationSeconds < existingMission.value
				) {
					await leaderboard.updateOne(
						missionFilter,
						{
							$set: {
								displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
								unit: "seconds",
								updatedAt: new Date(),
								value: parsed.data.run.durationSeconds,
							},
							$setOnInsert: { firstSeenAt: new Date() },
						},
						{ upsert: true }
					);
				}
			}
		}
	} catch {
		return c.json({ error: "Could not persist sync payload" }, 503);
	}

	return c.json(
		{ accepted: true, contracts: parsed.data.contracts.length },
		202
	);
});

const nativeAppUrl = "renown://";
const allowedNativeProtocols = new Set([
	"exp:",
	new URL(nativeAppUrl).protocol,
]);

app.get("/polar/success", (c) => {
	const requestUrl = new URL(c.req.url);
	const returnUrl = requestUrl.searchParams.get("returnUrl") || nativeAppUrl;

	let redirectUrl: URL;
	try {
		redirectUrl = new URL(returnUrl);
	} catch {
		return c.text("Invalid return URL", 400);
	}

	if (!allowedNativeProtocols.has(redirectUrl.protocol)) {
		return c.text("Invalid return URL", 400);
	}

	return c.redirect(redirectUrl.toString(), 302);
});

app.post("/ai", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	const parsedBody = aiRequestSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsedBody.success) {
		return c.json({ error: "Invalid AI request" }, 400);
	}
	const uiMessages = parsedBody.data.messages;
	const ai = createAILogger(c.get("log"));
	const model = wrapLanguageModel({
		middleware: devToolsMiddleware(),
		model: google("gemini-2.5-flash"),
	});
	const result = streamText({
		messages: await convertToModelMessages(uiMessages),
		model: ai.wrap(model),
		telemetry: {
			integrations: [createEvlogIntegration(ai)],
			isEnabled: true,
		},
	});

	return createUIMessageStreamResponse({
		stream: toUIMessageStream({ stream: result.stream }),
	});
});

app.get("/", (c) => c.text("OK"));

app.get("/health", (c) =>
	c.json({ ok: true, service: "renown-server", time: new Date().toISOString() })
);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	serve({
		fetch: app.fetch,
		port: Number.parseInt(process.env.PORT ?? "3000", 10),
	});
}

export default app;
