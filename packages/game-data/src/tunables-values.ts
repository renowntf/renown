// The admin tunables in force: an admin's overrides laid over the defaults,
// their checks, what changed between two sets and what the site may read.

import { isRecord } from "./lib/numbers";
import { tunableFieldProblem } from "./tunables-field-check";
import type {
	TunableOverrides,
	TunableSectionId,
	TunableValues,
} from "./tunables-fields";
import { sectionProblem } from "./tunables-section-rules";
import {
	DEFAULT_TUNABLES,
	OFFERED_TUNABLE_SECTIONS,
	TUNABLE_SECTIONS,
	tunableSection,
} from "./tunables-sections";

/**
 * Tunables an older build had and this one dropped, by section. A config
 * saved before still carries them.
 * - seasons.passLevels: the pass is as long as the season config's
 *   passLevels (`passLevelsOf`), set on the Season card.
 * - party.expeditionsThreatBase, party.expeditionsThreatPerMerc: Expeditions
 *   have no threat any more (#118, #147).
 * - party.expeditionsRobotBase, party.expeditionsRobotCap,
 *   party.expeditionsRobotsPerMerc: TF2 says how many robots fight at once
 *   (#147).
 * - levels.classMilestoneShards, levels.prestigeShards, levels.starShards:
 *   Renown has one currency, Australium bars (#178).
 * - botMultiplier.cashSlope, botMultiplier.robotCap, botMultiplier.tankHealth:
 *   a wave with more robots pays the same cash and has no more of them on the
 *   field at once, and its Tanks stay as they are (#197).
 */
const RETIRED_TUNABLES: Readonly<Record<string, readonly string[]>> = {
	botMultiplier: ["cashSlope", "robotCap", "tankHealth"],
	party: [
		"expeditionsRobotBase",
		"expeditionsRobotCap",
		"expeditionsRobotsPerMerc",
		"expeditionsThreatBase",
		"expeditionsThreatPerMerc",
	],
	levels: ["classMilestoneShards", "prestigeShards", "starShards"],
	seasons: ["passLevels"],
};

/**
 * Overrides without the retired keys: a stored config is read and saved
 * again without them, so an old key neither counts nor refuses Admin's next
 * save. Anything else is left as it is, for the checks to judge.
 */
export function withoutRetiredTunables<T>(input: T): T {
	if (!isRecord(input)) {
		return input;
	}
	let out: Record<string, unknown> = input;
	for (const [sectionId, keys] of Object.entries(RETIRED_TUNABLES)) {
		const section = out[sectionId];
		if (isRecord(section) && keys.some((key) => key in section)) {
			out = {
				...out,
				[sectionId]: Object.fromEntries(
					Object.entries(section).filter(([key]) => !keys.includes(key))
				),
			};
		}
	}
	return out as T;
}

/**
 * The first problem with an admin's overrides, in plain words, or undefined
 * when they are fine. Retired keys are left out; other unknown sections and
 * keys are refused; every value is checked against its field; then the rules
 * across fields.
 */
export function tunablesProblem(input: unknown): string | undefined {
	if (input === undefined) {
		return;
	}
	if (!isRecord(input)) {
		return "Tunables must be an object of sections";
	}
	const current = withoutRetiredTunables(input);
	for (const [sectionId, values] of Object.entries(current)) {
		const section = tunableSection(sectionId);
		if (!section) {
			return `Unknown tunable section ${sectionId}`;
		}
		if (!isRecord(values)) {
			return `Tunable section ${sectionId} must be an object`;
		}
		for (const [key, value] of Object.entries(values)) {
			const field = section.fields.find((entry) => entry.key === key);
			if (!field) {
				return `Unknown tunable ${sectionId}.${key}`;
			}
			const problem = tunableFieldProblem(field, value, `${sectionId}.${key}`);
			if (problem) {
				return problem;
			}
		}
	}
	const values = mergeTunables(current as TunableOverrides);
	for (const sectionId of Object.keys(current)) {
		const problem = sectionProblem(sectionId as TunableSectionId, values);
		if (problem) {
			return problem;
		}
	}
}

function mergeTunables(overrides: TunableOverrides): TunableValues {
	const out: Record<string, Record<string, unknown>> = {};
	for (const section of TUNABLE_SECTIONS) {
		const set = (overrides as Record<string, unknown>)[section.id];
		const merged: Record<string, unknown> = { ...DEFAULT_TUNABLES[section.id] };
		if (isRecord(set)) {
			for (const field of section.fields) {
				const value = set[field.key];
				if (
					value !== undefined &&
					tunableFieldProblem(field, value, `${section.id}.${field.key}`) ===
						undefined
				) {
					merged[field.key] = value;
				}
			}
		}
		out[section.id] = merged;
	}
	return out as unknown as TunableValues;
}

/**
 * The values in force: what an admin set, over the defaults. A value that
 * does not pass its field's check (a stored config from an older build) is
 * left at its default, so a bad value can never break a payout.
 */
export function effectiveTunables(
	config: { tunables?: TunableOverrides | null } | null | undefined
): TunableValues {
	const overrides = config?.tunables;
	if (
		!(overrides && isRecord(overrides)) ||
		Object.keys(overrides).length === 0
	) {
		return DEFAULT_TUNABLES;
	}
	const values = mergeTunables(overrides);
	// A section whose values break a rule across its fields keeps its defaults.
	for (const sectionId of Object.keys(overrides)) {
		if (
			tunableSection(sectionId) &&
			sectionProblem(sectionId as TunableSectionId, values)
		) {
			(values as unknown as Record<string, unknown>)[sectionId] =
				DEFAULT_TUNABLES[sectionId as TunableSectionId];
		}
	}
	return values;
}

/** Keys an admin set, as "section.key", in declaration order. */
export function tunableKeysSet(
	overrides: TunableOverrides | null | undefined
): string[] {
	const keys: string[] = [];
	for (const section of TUNABLE_SECTIONS) {
		const set = (overrides as Record<string, unknown> | undefined)?.[
			section.id
		];
		if (!isRecord(set)) {
			continue;
		}
		for (const field of section.fields) {
			if (set[field.key] !== undefined) {
				keys.push(`${section.id}.${field.key}`);
			}
		}
	}
	return keys;
}

/** One change to a tunable, for the admin history. */
export interface TunableChange {
	key: string;
	new: unknown;
	old: unknown;
}

function sameValue(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** What changed between two sets of overrides, by effective value. */
export function tunableChanges(
	before: TunableOverrides | null | undefined,
	after: TunableOverrides | null | undefined
): TunableChange[] {
	const old = effectiveTunables({
		tunables: before ?? {},
	}) as unknown as Record<string, Record<string, unknown>>;
	const next = effectiveTunables({
		tunables: after ?? {},
	}) as unknown as Record<string, Record<string, unknown>>;
	const changes: TunableChange[] = [];
	for (const section of TUNABLE_SECTIONS) {
		for (const field of section.fields) {
			const a = old[section.id]?.[field.key];
			const b = next[section.id]?.[field.key];
			if (!sameValue(a, b)) {
				changes.push({ key: `${section.id}.${field.key}`, new: b, old: a });
			}
		}
	}
	return changes;
}

/** The sections the site shows numbers from, for GET /api/renown/tunables. */
export function publicTunables(values: TunableValues): Partial<TunableValues> {
	const out: Record<string, unknown> = {};
	for (const section of OFFERED_TUNABLE_SECTIONS) {
		if (section.public) {
			out[section.id] = values[section.id];
		}
	}
	return out as Partial<TunableValues>;
}
