import {
	TF_STRANGE_COUNT_LIMIT,
	TF_STRANGE_COUNTERS,
	TF_STRANGE_TYPE_LIMIT,
} from "@renown/game-data";
import { z } from "zod";

// The wire contract of a merc's TF2 loadout: the classes, the worn positions
// and one worn item, as the site's TfWornItem reads them. The game server
// route checks a report against these, and the store checks what it reads
// back, so a malformed item never reaches an answer.

/** The nine classes, by the ids the site uses. */
export const tfClassIdSchema = z.enum([
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
]);

/** The worn positions, in the order a class loadout lists them. */
export const tfPositionSchema = z.enum([
	"primary",
	"secondary",
	"melee",
	"pda",
	"pda2",
	"building",
	"head",
	"misc",
	"misc2",
]);

/** An individual Steam account as a SteamID64: 7656119..., newer 7656120... */
export const steamId64Schema = z.string().regex(/^76561(?:19|20)[0-9]{10}$/);

/** Where a class loadout was read: the Steam backpack or a game server. */
export const loadoutSourceSchema = z.enum(["game", "steam"]);

/** TF2 shows at most 40 characters of a custom name. */
const CUSTOM_NAME_LENGTH = 40;

// Control characters have no place in a name shown on the site.
const CONTROL_CHARACTERS = /\p{Cc}/gu;

/**
 * A custom name as the site shows it: no control characters, trimmed, and
 * cut to 40 characters (not UTF-16 units, so an emoji is never split).
 */
const customNameSchema = z
	.string()
	.max(CUSTOM_NAME_LENGTH * 4)
	.transform((value) =>
		Array.from(value.replace(CONTROL_CHARACTERS, "").trim())
			.slice(0, CUSTOM_NAME_LENGTH)
			.join("")
			.trim()
	);

const colourSchema = z.number().int().min(0).max(0xff_ff_ff);

/**
 * A Strange item's counters, its own first, then its Strange parts: each a
 * count and TF2's score type id (game-data tf-strange.ts).
 */
export const tfStrangeSchema = z
	.array(
		z
			.object({
				count: z.number().int().min(0).max(TF_STRANGE_COUNT_LIMIT),
				type: z.number().int().min(0).max(TF_STRANGE_TYPE_LIMIT),
			})
			.strict()
	)
	.min(1)
	.max(TF_STRANGE_COUNTERS);

/** One worn item. Colours are 0xRRGGBB numbers, as TF2 stores them. */
export const tfWornItemSchema = z
	.object({
		australium: z.literal(true).optional(),
		customName: customNameSchema.optional(),
		defindex: z.number().int().min(0).max(65_535),
		effect: z.number().int().min(1).max(65_535).optional(),
		killstreak: z.number().int().min(1).max(3).optional(),
		paint: colourSchema.optional(),
		paintBlu: colourSchema.optional(),
		position: tfPositionSchema,
		quality: z.number().int().min(0).max(255),
		sheen: z.number().int().min(1).max(255).optional(),
		strange: tfStrangeSchema.optional(),
		style: z.number().int().min(1).max(255).optional(),
		warPaint: z.number().int().min(0).max(65_535).optional(),
		wear: z.number().int().min(1).max(5).optional(),
	})
	.strict()
	.transform(({ customName, ...item }) =>
		customName ? { ...item, customName } : item
	);

export type LoadoutClassId = z.infer<typeof tfClassIdSchema>;
export type LoadoutSource = z.infer<typeof loadoutSourceSchema>;
export type WornItem = z.output<typeof tfWornItemSchema>;

/** The items of one class: at most one per position. */
export const classItemsSchema = z
	.array(tfWornItemSchema)
	.max(tfPositionSchema.options.length)
	.refine(
		(items) =>
			new Set(items.map((item) => item.position)).size === items.length,
		{ message: "Each position holds one item" }
	);

/**
 * What a game server reports when a merc's inventory is applied: the items
 * of the one class being played.
 */
export const serverLoadoutReportSchema = z
	.object({
		classId: tfClassIdSchema,
		items: classItemsSchema,
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: steamId64Schema,
	})
	.strict();

/** Items in position order, primary first and the last cosmetic last. */
export function sortByPosition(items: readonly WornItem[]): WornItem[] {
	const order = tfPositionSchema.options;
	return [...items].sort(
		(left, right) =>
			order.indexOf(left.position) - order.indexOf(right.position)
	);
}
