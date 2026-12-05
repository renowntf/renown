import {
	HEAD_LIMITS,
	HEAD_SIZES,
	type HeadSize,
	robotHeadId,
} from "@renown/game-data";
import { z } from "zod";

// The robot heads a merc's sync carries when their run ended with them in it
// (plugin heads_sack.inc): the run, and how many heads of each robot and size
// they picked up.
//
//   "heads": { "runId": "mvm_decoy-1764670000",
//              "sack": [{ "robot": "giant-rapid-fire-soldier", "size": "giant", "count": 2 }] }
//
// `robot` is the robot log id (robotIdFromName in robot-log.ts). A head is
// one robot in the Collector's Book, so the sack is read into Book ids here.

/** More heads of one kind than any run drops (RENOWN_HEAD_COUNT_CAP). */
const SACK_COUNT_MAX = 999;

export const headSackReportSchema = z
	.object({
		runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		sack: z
			.array(
				z
					.object({
						count: z.number().int().min(1).max(SACK_COUNT_MAX),
						robot: z.string().regex(/^[a-z0-9][a-z0-9-]{0,46}$/),
						size: z.enum(HEAD_SIZES),
					})
					.strict()
			)
			.max(HEAD_LIMITS.sack),
	})
	.strict();

export type HeadSackReport = z.infer<typeof headSackReportSchema>;

/**
 * The head id of a sack entry (robotHeadId in game-data): the Book id, with
 * an unnamed giant read as the Book's "giant-<class>" the way the
 * Collector's Book counts it (collector-progress.ts), and a Workshop robot
 * not in the Book as "<robot>:<size>" so it keeps its size's cap.
 */
export function sackHeadId(robot: string, size: HeadSize): string {
	return robotHeadId(robot, size);
}

/** The sack by head id, the shape bankHeads takes. */
export function sackByHeadId(report: HeadSackReport): Record<string, number> {
	const sack: Record<string, number> = {};
	for (const entry of report.sack) {
		const headId = sackHeadId(entry.robot, entry.size);
		sack[headId] = Math.min(SACK_COUNT_MAX, (sack[headId] ?? 0) + entry.count);
	}
	return sack;
}
