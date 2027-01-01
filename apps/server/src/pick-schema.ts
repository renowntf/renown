import {
	GAUNTLET_OFFER_SIZE,
	GAUNTLET_PICK_MAX_SECONDS,
	gauntletPerkById,
	isGauntletPerkId,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { z } from "zod";

// The bodies of the Gauntlet pick routes (game-data gauntlet-picks.ts holds
// their shapes): the game server's round of picks, the picks it took in
// game, and the merc's pick on the page.

const STEAM_ID = /^[0-9]{17}$/;
const ID = /^[a-z0-9_-]{1,64}$/;
const perkId = z.string().refine(isGauntletPerkId, "Unknown perk");

/** Perk levels: known perks, from 1 to each perk's max. */
const buildSchema = z.record(z.string(), z.number().int().min(0).max(5)).refine(
	(build) =>
		Object.keys(build).length <= 32 &&
		Object.entries(build).every(([id, level]) => {
			const perk = gauntletPerkById(id);
			return perk !== undefined && level <= perk.maxLevel;
		}),
	"Unknown perk or level past its max"
);

const roundMercSchema = z
	.object({
		build: buildSchema.default({}),
		classId: z.union([z.enum(TF_CLASS_IDS), z.literal("")]).default(""),
		// A name the game could not send must not cost the squad its round.
		name: z
			.string()
			.trim()
			.max(64)
			.default("")
			.transform((name) => name || "Merc"),
		offers: z
			.array(perkId)
			.min(1)
			.max(GAUNTLET_OFFER_SIZE)
			.refine(
				(offers) => new Set(offers).size === offers.length,
				"An offer lists a perk twice"
			),
		steamId: z.string().regex(STEAM_ID),
	})
	.strict();

export const pickRoundRequestSchema = z
	.object({
		map: z.string().regex(ID),
		mercs: z
			.array(roundMercSchema)
			.min(1)
			.max(10)
			.refine(
				(mercs) =>
					new Set(mercs.map((merc) => merc.steamId)).size === mercs.length,
				"A merc is listed twice"
			),
		round: z.number().int().min(1).max(10_000),
		runId: z.string().regex(ID),
		seconds: z.number().int().min(5).max(GAUNTLET_PICK_MAX_SECONDS).optional(),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		wave: z.number().int().min(1).max(10_000),
	})
	.strict();

export const pickChoicesRequestSchema = z
	.object({
		choices: z
			.array(
				z
					.object({ offerId: perkId, steamId: z.string().regex(STEAM_ID) })
					.strict()
			)
			.min(1)
			.max(10),
	})
	.strict();

export const pickRoundIdSchema = z.string().regex(/^[a-f0-9]{32}$/);

export const takePickRequestSchema = z
	.object({
		offerId: z.string().regex(ID),
		pickId: z.string().regex(/^[a-f0-9]{32}$/),
	})
	.strict();
