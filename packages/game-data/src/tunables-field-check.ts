// The check of one admin tunable value against its field: kind, range,
// length, options and ids. The answer reads as the 400 the API sends.

import { isNumberIn, isRecord, isWholeIn } from "./lib/numbers";
import type {
	TunableField,
	TunableListField,
	TunableMapField,
} from "./tunables-fields";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isDate(value: string): boolean {
	return (
		DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
	);
}

/** Plain words for a field's range, as the 400 answer reads. */
function rangeWords(min: number, max: number, whole: boolean): string {
	return `${whole ? "a whole number" : "a number"} from ${min} to ${max}`;
}

/** A number out of its range, named `at`, or undefined when it is in. */
function numberProblem(
	value: unknown,
	at: string,
	min: number,
	max: number,
	whole: boolean
): string | undefined {
	const ok = whole ? isWholeIn(value, min, max) : isNumberIn(value, min, max);
	return ok
		? undefined
		: `Tunable ${at} must be ${rangeWords(min, max, whole)}`;
}

function listItemProblem(
	field: TunableListField,
	item: unknown,
	at: string
): string | undefined {
	if (field.item === "int" || field.item === "number") {
		return numberProblem(
			item,
			at,
			field.min ?? 0,
			field.max ?? Number.MAX_SAFE_INTEGER,
			field.item === "int"
		);
	}
	if (field.item === "enum") {
		return typeof item === "string" && (field.options ?? []).includes(item)
			? undefined
			: `Tunable ${at} must be one of ${(field.options ?? []).join(", ")}`;
	}
	const maxLength = field.maxLength ?? 255;
	return typeof item !== "string" ||
		item.trim().length === 0 ||
		item.length > maxLength
		? `Tunable ${at} must be text of 1 to ${maxLength} characters`
		: undefined;
}

function listProblem(
	field: TunableListField,
	value: unknown,
	name: string
): string | undefined {
	if (!Array.isArray(value)) {
		return `Tunable ${name} must be a list`;
	}
	if (value.length < field.minItems || value.length > field.maxItems) {
		return field.minItems === field.maxItems
			? `Tunable ${name} must have ${field.minItems} entries`
			: `Tunable ${name} must have ${field.minItems} to ${field.maxItems} entries`;
	}
	for (const [index, item] of value.entries()) {
		const problem = listItemProblem(field, item, `${name}[${index}]`);
		if (problem) {
			return problem;
		}
	}
	return undefined;
}

function mapProblem(
	field: TunableMapField,
	value: unknown,
	name: string
): string | undefined {
	if (!isRecord(value)) {
		return `Tunable ${name} must be a map of id to value`;
	}
	const entries = Object.entries(value);
	if (entries.length > field.maxEntries) {
		return `Tunable ${name} has more than ${field.maxEntries} entries`;
	}
	for (const [id, item] of entries) {
		if (!field.keys.includes(id)) {
			return `Tunable ${name} has an unknown id ${id}`;
		}
		const at = `${name}.${id}`;
		if (field.item === "int") {
			const problem = numberProblem(item, at, field.min, field.max, true);
			if (problem) {
				return problem;
			}
			continue;
		}
		const length = field.listLength ?? 1;
		if (
			!(Array.isArray(item) && item.length === length) ||
			!item.every((entry: unknown) => isWholeIn(entry, field.min, field.max))
		) {
			return `Tunable ${at} must be ${length} whole numbers from ${field.min} to ${field.max}`;
		}
	}
	return undefined;
}

/**
 * What is wrong with one value for one field, or undefined when it is fine.
 * `name` is how the answer names it: "dailyDuty.punchXp".
 */
export function tunableFieldProblem(
	field: TunableField,
	value: unknown,
	name: string
): string | undefined {
	switch (field.kind) {
		case "int":
		case "number":
			return numberProblem(
				value,
				name,
				field.min,
				field.max,
				field.kind === "int"
			);
		case "bool":
			return typeof value === "boolean"
				? undefined
				: `Tunable ${name} must be true or false`;
		case "text": {
			if (typeof value !== "string" || value.length > field.maxLength) {
				return `Tunable ${name} must be text of at most ${field.maxLength} characters`;
			}
			if (field.format === "date" && !isDate(value)) {
				return `Tunable ${name} must be a date (YYYY-MM-DD)`;
			}
			return undefined;
		}
		case "enum":
			return typeof value === "string" && field.options.includes(value)
				? undefined
				: `Tunable ${name} must be one of ${field.options.join(", ")}`;
		case "list":
			return listProblem(field, value, name);
		case "map":
			return mapProblem(field, value, name);
		default:
			return undefined;
	}
}
