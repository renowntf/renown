import {
	RADAR_GOAL_KINDS,
	RADAR_GOAL_LABEL,
	RADAR_ICON_NAME,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { z } from "zod";

import {
	anySteamIdSchema,
	aotSideSchema,
	gameModeSchema,
	mapIdSchema,
	playlistIdSchema,
	shortIdSchema,
	steamId64Schema,
} from "./schema-fields";
import { serverPlaceFields } from "./server-place-schema";
import { workshopHeartbeatFields } from "./workshop-report-schema";

// What game servers send: the MOTD ticket ask, the player config ask, the
// playlist server ask, the heartbeat and the live match report.

/** The address players join by, empty while the server has none. One that is
 * set wrong counts as none: the rest of the report still holds. */
const connectAddressSchema = z
	.string()
	.trim()
	.regex(/^[A-Za-z0-9._:-]{0,128}$/)
	.catch("");

export const motdTicketRequestSchema = z
	.object({
		// "pick" opens the Gauntlet perk pick page (/pick), "mastery" the class
		// mastery board (/contracts#mastery), "records" the records pages
		// (/records), "store" the Mann Co. Store (/mann-co) and "pass" the
		// season pass (/pass).
		purpose: z
			.enum(["mastery", "match", "pass", "pick", "portal", "records", "store"])
			.default("portal"),
		// The plugin sends "" for no run.
		runId: z
			.string()
			.regex(/^[a-z0-9_-]{0,64}$/)
			.optional(),
		serverId: shortIdSchema,
		steamId: anySteamIdSchema,
	})
	.strict()
	.superRefine((value, context) => {
		if (value.purpose === "match" && !value.runId) {
			context.addIssue({
				code: "custom",
				message: "A match ticket requires a run ID",
				path: ["runId"],
			});
		}
		if (value.purpose !== "match" && value.runId) {
			context.addIssue({
				code: "custom",
				message: `A ${value.purpose} ticket cannot include a run ID`,
				path: ["runId"],
			});
		}
	});
export const playlistServerQuerySchema = z
	.object({
		// "admin" while an admin's sm_renown_mode holds the mode (#151), so
		// the walk-in rule leaves the server alone. A queue order still wins.
		held: z.literal("admin").optional(),
		map: z
			.string()
			.regex(/^[a-z0-9_]{0,64}$/)
			.optional(),
		// The modifiers its plugin build runs, "glass_cannon,fog,..." (#195).
		// Missing from an older build, which is then told none of the newer
		// ones (modifiersForServer in game-data).
		modifiers: z
			.string()
			.regex(/^[a-z0-9_,]{0,512}$/)
			.optional(),
		popfile: z
			.string()
			.regex(/^[a-z0-9_+.-]{0,96}$/)
			.optional(),
		// The side the server plays its AOT mission on (#177), so the API
		// tells an Attack entry from the Defend one of the same popfile.
		// Empty or missing: Defend, or not an AOT map.
		side: z.union([aotSideSchema, z.literal("")]).optional(),
	})
	.strict();
/** A full git commit sha, as the plugin's build stamp has it. */
const commitSchema = z.string().regex(/^[0-9a-f]{40}$/);

/**
 * A number an older plugin still sends and nothing reads any more: the threat
 * and the robots at once of an Expedition (#147). It is taken, so the report
 * of a server that is not updated yet still counts, and never kept.
 */
const retiredNumber = z.number().optional();

/**
 * The playlist a server says it runs. A game server can load a new plugin
 * minutes before the API is updated, and then names a playlist this build
 * does not know. That counts as none: refusing the whole report took the
 * server off the live list and out of the queue (#347).
 */
const reportedPlaylistSchema = playlistIdSchema.optional().catch(undefined);

export const serverHeartbeatSchema = z
	.object({
		// True while an admin's sm_renown_mode holds its mode (#151): the
		// walk-in rule never moves it. Optional: not held, or an older plugin.
		adminHeld: z.boolean().optional(),
		// The builds it runs (renown/version.inc), for the staff list of
		// server builds. Optional: an older or a local plugin sends none.
		aotCommit: commitSchema.optional(),
		// It has the AOT build and an AOT map, so the pool may move it to AOT.
		// Optional: an older plugin sends none, and is never moved to AOT.
		aotReady: z.boolean().optional(),
		// The side its AOT mission plays (#177). Optional: an MvM map, or an
		// older plugin, sends none.
		aotSide: aotSideSchema.optional(),
		aotVersion: z
			.string()
			.regex(/^[0-9A-Za-z.+-]{1,32}$/)
			.optional(),
		buildCommit: commitSchema.optional(),
		buildVersion: z
			.string()
			.regex(/^\d{4}\.\d{2}\.\d{2}$/)
			.optional(),
		connectAddress: connectAddressSchema.nullable(),
		// People still loading in, whom `players` leaves out: a server they are
		// about to join is not empty (#1196). Optional: an older plugin sends none.
		connecting: z.number().int().min(0).max(255).optional(),
		// The mercs of a full Expedition (32) and up to 10 held seats; 64 is
		// every slot TF2 has here.
		crewHeld: z.array(steamId64Schema).max(64).optional(),
		crewHeldUntil: z.iso.datetime().optional(),
		label: z.string().min(1).max(96),
		map: mapIdSchema,
		// Up to 100: a free-for-all Expedition takes 30 mercs by default, and
		// TF2 allows 100 with -unrestricted_maxplayers.
		maxPlayers: z.number().int().min(1).max(100),
		missionId: z.string().max(96),
		mode: gameModeSchema,
		// Short-handed runs (short-handed.ts). Optional: an older plugin sends
		// none, and its server counts as not in a run.
		openRedSlots: z.number().int().min(0).max(10).optional(),
		players: z.number().int().min(0).max(100),
		playlistId: reportedPlaylistSchema,
		// The playlists its plugin build runs, with commas between, so the
		// pool never sends it to a newer one (playlist-support.ts). Optional:
		// an older plugin sends none.
		playlists: z
			.string()
			.regex(/^[a-z0-9_,]{0,256}$/)
			.optional(),
		robotsAtOnce: retiredNumber,
		runInProgress: z.boolean().optional(),
		sequence: z.number().int().nonnegative(),
		serverId: shortIdSchema,
		// "aot" when the server runs Attack on Teufort off every playlist and
		// takes queue orders (game-data server-types.ts). Optional: an older
		// plugin sends none, and its AOT server stays out of the pool.
		serverType: z.literal("aot").optional(),
		// The player slots it launched with (maxplayers), so the queue never
		// orders it into a type that needs more. Optional: an older plugin
		// sends none.
		slots: z.number().int().min(1).max(255).optional(),
		status: z.enum(["live", "starting", "quiet"]),
		syncedAt: z.iso.datetime(),
		threat: retiredNumber,
		wave: z.number().int().min(0).max(10_000).optional(),
		waves: z.number().int().min(0).max(10_000).optional(),
		...serverPlaceFields,
		...workshopHeartbeatFields,
	})
	.strict()
	.refine((value) => value.players <= value.maxPlayers, {
		message: "players cannot exceed maxPlayers",
		path: ["players"],
	});
export const playerConfigQuerySchema = z
	.object({
		/** "bars" from a plugin that spends Australium bars (#178). */
		currency: z.literal("bars").optional(),
		serverId: shortIdSchema,
		/** That plugin's old spell balance, converted once (shard-conversion.ts). */
		shards: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
		steamId: anySteamIdSchema,
	})
	.strict();

/** A game server buying a spell or imprint for a merc with their bars. */
export const serverSpellPurchaseSchema = z
	.object({
		itemId: z.string().regex(/^[a-z0-9-]{1,64}$/),
		kind: z.enum(["imprint", "spell"]),
		serverId: shortIdSchema,
		steamId: z.string().regex(/^\d{17}$/),
	})
	.strict();

/** Bars a game server saw a merc earn: level-ups, Cursed crystals and the
 *  gold bars and bundles they picked up. */
export const serverBarGrantSchema = z
	.object({
		grants: z
			.array(
				z.discriminatedUnion("kind", [
					z
						.object({
							kind: z.literal("career-level"),
							level: z.number().int().min(2).max(1200),
						})
						.strict(),
					z
						.object({
							kind: z.literal("season-level"),
							level: z.number().int().min(2).max(1200),
							/** The season it was reached in, for a grant that waited on the
							 *  game server until the next one. */
							seasonNumber: z
								.number()
								.int()
								.nonnegative()
								.max(100_000)
								.optional(),
						})
						.strict(),
					z
						.object({
							id: z.string().regex(/^[a-z0-9-]{1,48}$/),
							kind: z.literal("chaos-crystal"),
						})
						.strict(),
					z
						.object({
							/** What the pickup held; the API cuts it to its caps. */
							bars: z.number().int().min(1).max(100),
							id: z.string().regex(/^[a-z0-9-]{1,48}$/),
							kind: z.enum(["bar-bundle", "gold-bar"]),
							match: z.string().regex(/^[a-z0-9-]{1,48}$/),
						})
						.strict(),
				])
			)
			.min(1)
			.max(16),
		serverId: shortIdSchema,
		steamId: z.string().regex(/^\d{17}$/),
	})
	.strict();

/** A scoreboard number. TF2 keeps them in 32-bit ints. */
const liveCount = z.number().int().min(0).max(2_147_483_647);

/** One merc or bot on the RED team, as the plugin's live report has it. */
export const liveMatchPlayerReportSchema = z
	.object({
		alive: z.boolean(),
		/** Kill assists in this run, for a merc whose record has loaded. The
		 * five scoreboard extras (assists, deaths, kills, ping, score) are
		 * optional: a plugin from before the full scoreboard sends none. */
		assists: liveCount.optional(),
		bot: z.boolean(),
		classId: z.enum(TF_CLASS_IDS).optional(),
		/** Only for mercs whose Renown record has loaded. */
		contracts: z
			.array(
				z
					.object({
						id: z.string().regex(/^[A-Za-z0-9_.:-]{1,96}$/),
						progress: liveCount,
						startProgress: liveCount,
					})
					.strict()
			)
			.max(24)
			.optional(),
		credits: liveCount,
		damage: liveCount,
		deaths: liveCount.optional(),
		/** Expeditions only: bonus XP the merc carries and has not taken out. */
		haul: liveCount.optional(),
		healing: liveCount,
		kills: liveCount.optional(),
		/** Left out when the Steam name is not valid UTF-8. */
		name: z.string().max(128).optional(),
		/** Milliseconds, as the scoreboard shows it. Not sent for a bot. */
		ping: z.number().int().min(0).max(9999).optional(),
		/** Readied up for the next wave. Sent between waves only. */
		ready: z.boolean().optional(),
		/** The scoreboard's Score column. */
		score: liveCount.optional(),
		seasonLevel: z.number().int().min(0).max(100_000).optional(),
		steamId: steamId64Schema.optional(),
		support: liveCount,
		tankDamage: liveCount,
		/** A merc still joining: "none" on the team screen, "spectator" in
		 * spectator. Left out for a merc on the team, and by older plugins. */
		team: z.enum(["none", "spectator"]).optional(),
		uid: z.number().int().min(1).max(2_147_483_647),
		xpEarned: liveCount.optional(),
	})
	.strict();

/** What a game server reports every few seconds while mercs are on it. */
export const liveMatchReportSchema = z
	.object({
		// The side its AOT mission plays (#177). Optional, as in heartbeats.
		aotSide: aotSideSchema.optional(),
		connectAddress: connectAddressSchema,
		ducksEarned: z.number().int().min(0).max(1000),
		/** Expeditions only. A plugin older than extraction does not send it. */
		extraction: z
			.object({
				closesAt: z.iso.datetime().optional(),
				inWaves: z.number().int().min(0).max(50),
				open: z.boolean(),
			})
			.strict()
			.optional(),
		label: z.string().min(1).max(96),
		map: mapIdSchema,
		maxPlayers: z.number().int().min(1).max(100),
		missionId: z.string().max(96),
		mode: gameModeSchema,
		phase: z.enum(["setup", "wave", "won", "lost"]),
		// Seconds a wave was running: the timer leaves out setup and the
		// ready-up wait. Optional: an older plugin sends none.
		playedSeconds: z.number().int().min(0).max(10_000_000).optional(),
		players: z.array(liveMatchPlayerReportSchema).max(100),
		playlistId: reportedPlaylistSchema,
		robotsAtOnce: retiredNumber,
		robotsLeft: z.number().int().min(0).max(100_000).optional(),
		robotsTotal: z.number().int().min(0).max(100_000).optional(),
		runId: z.string().max(128),
		serverId: shortIdSchema,
		startedAt: z.iso.datetime(),
		syncedAt: z.iso.datetime(),
		threat: retiredNumber,
		wave: z.number().int().min(0).max(10_000),
		waveStars: z.array(z.number().int().min(0).max(5)).max(256),
		// When the countdown to the next wave ends. Sent only while one runs.
		waveStartsAt: z.iso.datetime().optional(),
		waves: z.number().int().min(1).max(10_000).optional(),
	})
	.strict()
	.transform(({ robotsAtOnce: _robots, threat: _threat, ...report }) => report);
export type LiveMatchReport = z.infer<typeof liveMatchReportSchema>;

/** A spot on a map, in Hammer units: Source maps stay within +-32768. */
const radarCoord = z.number().int().min(-65_536).max(65_536);

/** A user ID of the game: stable for the match, never a Steam ID. */
const radarUid = z.number().int().min(1).max(2_147_483_647);

/** Health points of a merc or robot: a boss robot has a few hundred thousand. */
const radarHealth = z.number().int().min(0).max(10_000_000);

/** A spot on the map, in Hammer units. */
const radarSpot = z.object({ x: radarCoord, y: radarCoord }).strict();

/** Thousandths of a whole: the cart's track, a goal's progress. */
const radarPermille = z.number().int().min(0).max(1000);

/**
 * The objective of the mode that runs (game-data live-radar-objective.ts).
 * Attack on Teufort names its objective and sends the payload cart with
 * every report, its track and the points once per map and on a change;
 * Renown's Escort, Raid and extraction send their goals. A plugin older than
 * objectives on the radar sends none of it.
 */
const radarObjectiveFields = {
	cart: z
		.object({
			/** How far along its track, in thousandths. */
			progress: radarPermille,
			pushers: z.number().int().min(0).max(100).optional(),
			x: radarCoord,
			y: radarCoord,
		})
		.strict()
		.nullable()
		.optional(),
	goals: z
		.array(
			z
				.object({
					down: z.boolean().optional(),
					health: radarHealth.optional(),
					kind: z.enum(RADAR_GOAL_KINDS),
					label: z.string().regex(RADAR_GOAL_LABEL).optional(),
					maxHealth: radarHealth.min(1).optional(),
					progress: radarPermille.optional(),
					x: radarCoord,
					y: radarCoord,
				})
				.strict()
		)
		.max(8)
		.optional(),
	objective: z.enum(["intel", "koth", "payload", "points"]).optional(),
	points: z
		.array(
			z
				.object({
					index: z.number().int().min(0).max(7),
					owner: z.enum(["red", "blu", "none"]),
					x: radarCoord,
					y: radarCoord,
				})
				.strict()
		)
		.max(8)
		.optional(),
	track: z.array(radarSpot).min(2).max(64).optional(),
};

/**
 * Where the mercs stand (game-data live-radar.ts), sent only on a change.
 * A plugin older than robots on the radar sends only `players`; a newer one
 * adds the Mann vs. Machine horde, Tanks, the bomb, the hatch (once per map)
 * and the wave.
 */
export const liveRadarReportSchema = z
	.object({
		bomb: z
			.object({ carrier: radarUid.optional(), x: radarCoord, y: radarCoord })
			.strict()
			.nullable()
			.optional(),
		...radarObjectiveFields,
		hatch: radarSpot.nullable().optional(),
		map: mapIdSchema,
		players: z
			.array(
				z
					.object({
						alive: z.boolean(),
						bot: z.boolean().optional(),
						classId: z.enum(TF_CLASS_IDS).optional(),
						/** Health now and at full; a plugin older than health
						 * on the radar sends neither. */
						health: radarHealth.optional(),
						maxHealth: radarHealth.min(1).optional(),
						team: z.enum(["red", "blu"]).optional(),
						uid: radarUid,
						x: radarCoord,
						y: radarCoord,
						yaw: z.number().int().min(-360).max(360),
					})
					.strict()
			)
			.max(100),
		robots: z
			.array(
				z
					.object({
						classId: z.enum(TF_CLASS_IDS).optional(),
						giant: z.boolean(),
						health: radarHealth.optional(),
						/** Its wave icon, such as "heavy_gru"; a plugin older
						 * than icons on the radar sends none. */
						icon: z.string().regex(RADAR_ICON_NAME).optional(),
						maxHealth: radarHealth.min(1).optional(),
						uid: radarUid,
						x: radarCoord,
						y: radarCoord,
						yaw: z.number().int().min(-360).max(360),
					})
					.strict()
			)
			.max(100)
			.optional(),
		serverId: shortIdSchema,
		tanks: z
			.array(
				z
					.object({
						/** Health left in thousandths. */
						health: z.number().int().min(0).max(1000),
						id: z.number().int().min(0).max(2_147_483_647),
						x: radarCoord,
						y: radarCoord,
					})
					.strict()
			)
			.max(16)
			.optional(),
		wave: z.number().int().min(0).max(10_000).optional(),
	})
	.strict();
export type LiveRadarReport = z.infer<typeof liveRadarReportSchema>;
