import {
	LEVEL_BOARD_SCOPES,
	PLAYER_REGION_IDS,
	PROFILE_STAT_SLOTS,
} from "@renown/game-data";
import { z } from "zod";

import { gameModeSchema, mapIdSchema, playlistIdSchema } from "./schema-fields";

// The wire contract of the API. Every request body and query is checked
// against one of these before a handler reads it. The admin config
// (admin-config-schema.ts, contract-schemas.ts) and what game servers send
// (game-server-schemas.ts) live in their own modules; this one gathers them.

export {
	adminConfigContractsProblem,
	adminConfigSchema,
	adminConfigTunablesProblem,
} from "./admin-config-schema";
export {
	type LiveMatchReport,
	type LiveRadarReport,
	liveMatchReportSchema,
	liveRadarReportSchema,
	motdTicketRequestSchema,
	playerConfigQuerySchema,
	playlistServerQuerySchema,
	serverHeartbeatSchema,
} from "./game-server-schemas";
export { aotSideSchema, playlistIdSchema } from "./schema-fields";

export const aiTextPartSchema = z
	.object({
		text: z.string().max(20_000),
		type: z.literal("text"),
	})
	.strict();
export const aiMessageSchema = z
	.object({
		id: z.string().max(128).optional(),
		parts: z.array(aiTextPartSchema).max(64),
		role: z.enum(["user", "assistant"]),
	})
	.passthrough();
export const aiRequestSchema = z
	.object({
		messages: z.array(aiMessageSchema).min(1).max(64),
	})
	.strict();
export const matchQuerySchema = z
	.object({
		runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
	})
	.strict();
export const queueJoinSchema = z
	.object({
		// "Join a game in progress" (short-handed.ts). Optional: on by default.
		joinInProgress: z.boolean().optional(),
		playlistId: playlistIdSchema,
	})
	.strict();
export const leaderboardQuerySchema = z
	.object({
		// Level boards (level-boards-store.ts): the class or the weapon.
		class: z
			.string()
			.regex(/^[a-z]{1,16}$/)
			.optional(),
		// Any board: only the mercs of one country (country-boards-store.ts).
		country: z
			.string()
			.regex(/^[A-Z]{2}$/)
			.optional(),
		map: mapIdSchema.optional(),
		mode: gameModeSchema.optional(),
		// Any board: only the mercs of one region (region-store.ts).
		region: z.enum(PLAYER_REGION_IDS).optional(),
		scope: z
			.enum([
				"wave",
				"mission",
				"map",
				"season",
				"career",
				...LEVEL_BOARD_SCOPES,
			])
			.default("season"),
		weapon: z
			.string()
			.regex(/^[a-z0-9-]{1,64}$/)
			.optional(),
	})
	.strict();

export const profileUpdateSchema = z
	.object({
		badges: z.array(z.string().max(64)).max(5).optional(),
		// The stat tiles of the profile hero, in order. None: the default set.
		statDisplays: z
			.array(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/))
			.max(PROFILE_STAT_SLOTS),
	})
	.strict();
export const spellPurchaseSchema = z
	.object({
		itemId: z.string().regex(/^[a-z0-9-]{1,64}$/),
		slot: z.enum(["primary", "secondary", "melee"]),
	})
	.strict();

/** The boards of renown_leaderboard_entries; level boards rank elsewhere. */
export type LeaderboardScope = Exclude<
	z.infer<typeof leaderboardQuerySchema>["scope"],
	(typeof LEVEL_BOARD_SCOPES)[number]
>;
