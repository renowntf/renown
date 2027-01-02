import { CANTEEN_KINDS, CANTEEN_MAX_WAVES } from "@renown/game-data";
import { z } from "zod";

// A merc's canteens by kind in a run as a game server sends them
// (canteens.ts). Sent with every run once the plugin has read `canteenKinds`
// in a sync's answer; empty counts mean that none was used.

const counts = z.partialRecord(
	z.enum(CANTEEN_KINDS),
	z.number().int().nonnegative().max(1_000_000)
);

const use = { shared: counts, used: counts };
const wave = z.number().int().min(1).max(10_000);

export const runCanteensSchema = z
	.object({
		...use,
		/** The bots of the run, apart from the merc's own. */
		bots: z.object(use).strict(),
		waves: z.array(z.object({ ...use, wave }).strict()).max(CANTEEN_MAX_WAVES),
	})
	.strict();
