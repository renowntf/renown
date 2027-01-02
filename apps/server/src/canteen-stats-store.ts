import {
	addCanteens,
	type CanteenUse,
	canteenUseOf,
	parseCanteenUse,
} from "@renown/game-data";
import type { Db } from "mongodb";

// A merc's canteens by kind over every run that counted kinds, for their
// stats. The totals (canteensUsed, canteensShared) are in stat-totals-store.ts
// and take in the runs from before the kinds too, so they can be higher.

/** Undefined when no run of the merc has a canteen of a known kind. */
export async function readCareerCanteens(
	db: Db,
	steamId: string
): Promise<CanteenUse | undefined> {
	const rows = await db
		.collection("renown_run_sessions")
		.find(
			{ canteens: { $exists: true }, steamId },
			{ projection: { "canteens.shared": 1, "canteens.used": 1 } }
		)
		.toArray();
	return parseCanteenUse(
		addCanteens(rows.map((row) => canteenUseOf(row.canteens)))
	);
}
