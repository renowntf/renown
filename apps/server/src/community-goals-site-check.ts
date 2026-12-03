import { isRecord } from "./lib/stored-values";

// The site's reader (apps/web/src/components/community/use-community-goals.ts),
// kept to the checks it makes, so the community goals answer is held to the
// same rules in the route tests.

function finite(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

export function siteAccepts(entry: unknown): boolean {
	if (!isRecord(entry)) {
		return false;
	}
	const definition = entry.definition;
	const state = entry.state;
	if (!(isRecord(definition) && isRecord(state))) {
		return false;
	}
	const boss = definition.boss;
	const definitionOk =
		typeof definition.id === "string" &&
		typeof definition.name === "string" &&
		(definition.cadence === "season" || definition.cadence === "weekly") &&
		finite(definition.maxHp) &&
		definition.maxHp > 0 &&
		typeof definition.startsAt === "string" &&
		typeof definition.endsAt === "string" &&
		Array.isArray(definition.phases) &&
		definition.phases.length > 0 &&
		Array.isArray(definition.sources) &&
		Array.isArray(definition.rewards) &&
		isRecord(definition.objectives) &&
		isRecord(boss) &&
		typeof boss.name === "string" &&
		typeof boss.robotId === "string";
	const stateOk =
		finite(state.hp) &&
		finite(state.maxHp) &&
		state.maxHp > 0 &&
		typeof state.status === "string" &&
		typeof state.asOf === "string" &&
		finite(state.phase) &&
		Array.isArray(state.events) &&
		Array.isArray(state.objectives) &&
		isRecord(state.bySource);
	const topOk =
		Array.isArray(entry.top) &&
		entry.top.every(
			(row) =>
				isRecord(row) &&
				typeof row.displayName === "string" &&
				finite(row.damage) &&
				finite(row.rank)
		);
	const meOk =
		entry.me === null ||
		(isRecord(entry.me) &&
			finite(entry.me.damage) &&
			isRecord(entry.me.bySource) &&
			(entry.me.rank === null || finite(entry.me.rank)) &&
			(entry.me.vote === null || typeof entry.me.vote === "string"));
	return (
		definitionOk &&
		stateOk &&
		topOk &&
		meOk &&
		finite(entry.contributors) &&
		state.goalId === definition.id &&
		definition.enabled !== false
	);
}
