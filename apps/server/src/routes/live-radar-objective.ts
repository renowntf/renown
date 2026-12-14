import type {
	LiveRadarGoal,
	LiveRadarPoint,
	RadarObjectiveFields,
	RadarSpot,
} from "@renown/game-data";

import type { LiveRadarReport } from "../schemas";

// The objective's part of a radar report (game-data live-radar-objective.ts).
// The cart and the goals come with every report the game server sends. The
// track and the points come once per map, and again when a new stage starts
// or a point changes hands, so they are kept here per server and map and go
// out on every frame, as the hatch does (live-radar.ts).

interface KeptObjective {
	mapId: string;
	points?: LiveRadarPoint[];
	track?: RadarSpot[];
}

const kept = new Map<string, KeptObjective>();

/** Drops what is kept of a server's objective. */
export function forgetRadarObjective(serverId: string): void {
	kept.delete(serverId);
}

/** Drops every kept objective (tests). */
export function clearRadarObjectives(): void {
	kept.clear();
}

function goalOf(goal: NonNullable<LiveRadarReport["goals"]>[number]) {
	const out: LiveRadarGoal = { kind: goal.kind, x: goal.x, y: goal.y };
	if (goal.down) {
		out.down = true;
	}
	if (goal.health !== undefined && goal.maxHealth !== undefined) {
		out.health = goal.health;
		out.maxHealth = goal.maxHealth;
	}
	if (goal.label) {
		out.label = goal.label;
	}
	if (goal.progress !== undefined) {
		out.progress = goal.progress / 1000;
	}
	return out;
}

/** The objective a report stands for, with the kept track and points. */
export function radarObjectiveFields(
	report: LiveRadarReport
): RadarObjectiveFields {
	const last = kept.get(report.serverId);
	const held: KeptObjective =
		last && last.mapId === report.map ? last : { mapId: report.map };
	if (report.track) {
		held.track = report.track.map((spot) => ({ x: spot.x, y: spot.y }));
	}
	if (report.points) {
		held.points = report.points.map((point) => ({
			index: point.index,
			owner: point.owner === "none" ? null : point.owner,
			x: point.x,
			y: point.y,
		}));
	}
	kept.set(report.serverId, held);
	const { cart, goals, objective } = report;
	return {
		...(cart === undefined
			? {}
			: {
					cart: cart
						? {
								progress: cart.progress / 1000,
								...(cart.pushers === undefined
									? {}
									: { pushers: cart.pushers }),
								x: cart.x,
								y: cart.y,
							}
						: null,
				}),
		...(goals ? { goals: goals.map(goalOf) } : {}),
		...(objective ? { objective } : {}),
		...(held.points ? { points: held.points } : {}),
		...(held.track ? { track: held.track } : {}),
	};
}
