import { FLEET_CAP_HISTORY_MAX, type FleetCapChange } from "@renown/game-data";
import { Effect } from "effect";
import type { Collection } from "mongodb";

import { fleetCapOf, type StoredFleetCap } from "./fleet-cap-setting";
import { insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";

// The hard cap on game servers running at once (game-data fleet-cap.ts), as
// Admin saved it, with who changed it when. One document,
// `renown_fleet_cap/current` (read by fleet-cap-setting.ts). The fleet reads
// it (services/fleet.ts) and the admin page edits it (routes/fleet-cap.ts).

const COLLECTION = "renown_fleet_cap";

/** The cap document's collection, through the Database service. */
const caps = Effect.gen(function* () {
	const database = yield* Database;
	return <A>(query: (cap: Collection<StoredFleetCap>) => Promise<A>) =>
		database.run((db) => query(db.collection<StoredFleetCap>(COLLECTION)));
});

/** The cap Admin saved, or the default. */
export const readFleetCap = Effect.gen(function* () {
	const run = yield* caps;
	return fleetCapOf(yield* run((cap) => cap.findOne({ _id: "current" })));
});

/**
 * Saves a cap Admin set (checked with fleetCapProblem before) and notes the
 * change in the history, keeping the last FLEET_CAP_HISTORY_MAX. Saving the
 * cap in force again changes nothing. `from` is the cap the change was made
 * from: null when another one is in force by now. Without it the save goes
 * over whatever is there.
 */
export const saveFleetCap = Effect.fn("saveFleetCap")(function* (
	maxActive: number,
	by: { id: string; name: string },
	at: Date,
	from?: number
) {
	const run = yield* caps;
	const stored = yield* run((cap) => cap.findOne({ _id: "current" }));
	const before = fleetCapOf(stored);
	if (before.set && before.maxActive === maxActive) {
		return before;
	}
	if (from !== undefined && from !== before.maxActive) {
		return null;
	}
	const change: FleetCapChange = {
		at: at.toISOString(),
		by,
		new: maxActive,
		old: before.maxActive,
	};
	const history = [...[...before.history].reverse(), change].slice(
		-FLEET_CAP_HISTORY_MAX
	);
	const fields = { history, maxActive, updatedAt: at, updatedBy: by };
	const written = yield* run(async (cap) => {
		if (from === undefined) {
			await cap.updateOne(
				{ _id: "current" },
				{ $set: fields },
				{ upsert: true }
			);
			return true;
		}
		if (!stored) {
			return await insertOnce(cap, "current", fields);
		}
		const saved = await cap.updateOne(
			{ _id: "current", updatedAt: stored.updatedAt ?? null },
			{ $set: fields }
		);
		return saved.matchedCount === 1;
	});
	return written ? fleetCapOf({ _id: "current", ...fields }) : null;
});
