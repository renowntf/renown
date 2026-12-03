import {
	FLEET_CAP_DEFAULT,
	type FleetCapChange,
	fleetCapProblem,
} from "@renown/game-data";

// The saved server cap document and how it is read, without the database, so
// it can be tested on its own. fleet-cap-store.ts reads and writes it.

export interface StoredFleetCap {
	_id: "current";
	history?: unknown;
	maxActive?: unknown;
	updatedAt?: unknown;
	updatedBy?: unknown;
}

export interface FleetCapSetting {
	/** Newest first. */
	history: FleetCapChange[];
	maxActive: number;
	/** False while Admin never saved a cap, or the saved one is broken. */
	set: boolean;
	updatedAt: string | null;
	updatedBy: { id: string; name: string } | null;
}

function isChange(value: unknown): value is FleetCapChange {
	const entry = value as Partial<FleetCapChange> | null;
	return (
		typeof entry === "object" &&
		entry !== null &&
		typeof entry.at === "string" &&
		typeof entry.new === "number" &&
		typeof entry.old === "number" &&
		typeof entry.by?.id === "string"
	);
}

function personOf(value: unknown): { id: string; name: string } | null {
	const person = value as { id?: unknown; name?: unknown } | null;
	return typeof person?.id === "string"
		? {
				id: person.id,
				name: typeof person.name === "string" ? person.name : "",
			}
		: null;
}

/** The cap in a stored document. A missing or broken one is the default. */
export function fleetCapOf(
	stored: StoredFleetCap | null | undefined
): FleetCapSetting {
	const set = stored != null && fleetCapProblem(stored.maxActive) === null;
	const history = Array.isArray(stored?.history)
		? stored.history.filter(isChange)
		: [];
	return {
		history: history.reverse(),
		maxActive: set ? (stored?.maxActive as number) : FLEET_CAP_DEFAULT,
		set,
		updatedAt:
			stored?.updatedAt instanceof Date ? stored.updatedAt.toISOString() : null,
		updatedBy: personOf(stored?.updatedBy),
	};
}
