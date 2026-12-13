import {
	cleanCustomName,
	TF_CLASS_IDS,
	TF_CUSTOM_NAME_LENGTH,
	TF_POSITIONS,
} from "@renown/game-data";
import { z } from "zod";

import { tfStrangeSchema } from "./loadout-schema";

// The optional `tfLoadout` part of a game server's sync: the TF2 items a merc
// wears on the class being played (tf-loadout-store.ts keeps it). An older
// plugin sends only defindex, quality and slot; a newer one adds the loadout
// position (from tf_econ_data) and the details tf2attributes can read.

const colourSchema = z.number().int().min(0).max(0xff_ff_ff);

/** A custom name, cleaned as the Steam path cleans it; empty is dropped. */
const customNameSchema = z
	.string()
	.max(TF_CUSTOM_NAME_LENGTH * 4)
	.transform(cleanCustomName);

const tfLoadoutItemSchema = z
	.object({
		australium: z.literal(true).optional(),
		customName: customNameSchema.optional(),
		defindex: z.number().int().nonnegative().max(65_535),
		effect: z.number().int().min(1).max(65_535).optional(),
		killstreak: z.number().int().min(1).max(3).optional(),
		paint: colourSchema.optional(),
		paintBlu: colourSchema.optional(),
		// The item's loadout position for the class, when the game server
		// can read it. Without it the API places the item by its slot.
		position: z.enum(TF_POSITIONS).optional(),
		quality: z.number().int().nonnegative().max(31),
		sheen: z.number().int().min(1).max(255).optional(),
		// TF2's weapon slot 0 to 4, or -1 for a wearable.
		slot: z.number().int().min(-1).max(4),
		// A Strange item's counters, read from its kill eater attributes.
		strange: tfStrangeSchema.optional(),
		style: z.number().int().min(1).max(255).optional(),
	})
	.strict()
	.transform(({ customName, ...item }) =>
		customName ? { ...item, customName } : item
	);

/** What a game server saw a merc wear on one class. */
export const tfLoadoutReportSchema = z
	.object({
		classId: z.enum(TF_CLASS_IDS),
		items: z.array(tfLoadoutItemSchema).max(12),
	})
	.strict();

export type TfLoadoutReport = z.output<typeof tfLoadoutReportSchema>;
