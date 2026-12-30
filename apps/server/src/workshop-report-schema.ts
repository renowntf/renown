import { PLAYER_MISSION_ID } from "@renown/game-data";
import { z } from "zod";

// What a game server's heartbeat says about Mission workshop missions (#360).
// The plugin's side is renown/player_mission.inc, the rules are in
// workshop-run-store.ts.

const workshopReportSchema = z
	.object({
		order: z.string().regex(PLAYER_MISSION_ID),
		reason: z.string().max(96).optional(),
		state: z.enum(["failed", "loading", "over", "ready"]),
	})
	.strict();

/** How far a game server is with its order. */
export type WorkshopReport = z.infer<typeof workshopReportSchema>;

/**
 * Both are missing from an older plugin. A report this build cannot read
 * counts as none: refusing the whole heartbeat would take the server off the
 * live list.
 */
export const workshopHeartbeatFields = {
	/** Its build plays workshop missions, so a party may start one there. */
	playsWorkshop: z.boolean().optional(),
	workshop: workshopReportSchema.optional().catch(undefined),
};
