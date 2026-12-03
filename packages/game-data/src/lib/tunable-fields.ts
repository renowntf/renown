// Field builders for the admin tunable sections, so each declaration fits
// on a line or two. Internal to the tunables-sections-*.ts files.

import { BOT_MULTIPLIER_LEVELS } from "../bot-multiplier";
import type {
	TunableBoolField,
	TunableListField,
	TunableMapField,
	TunableNumberField,
	TunableTextField,
} from "../tunables-fields";

export const XP_MAX = 100_000;

/** The optional help line, only when there is one. */
function helpOf(help: string | undefined): { help?: string } {
	return help ? { help } : {};
}

export function int(
	key: string,
	label: string,
	value: number,
	min: number,
	max: number,
	extra: Partial<TunableNumberField> = {}
): TunableNumberField {
	return { default: value, key, kind: "int", label, max, min, ...extra };
}

export function xp(
	key: string,
	label: string,
	value: number,
	help?: string
): TunableNumberField {
	return int(key, label, value, 0, XP_MAX, { unit: "xp", ...helpOf(help) });
}

/** Any number from min to max, not only a whole one. */
export function decimal(
	key: string,
	label: string,
	value: number,
	min: number,
	max: number,
	help?: string
): TunableNumberField {
	return int(key, label, value, min, max, { kind: "number", ...helpOf(help) });
}

export function bool(
	key: string,
	label: string,
	value: boolean,
	help?: string
): TunableBoolField {
	return { default: value, key, kind: "bool", label, ...helpOf(help) };
}

/** A YYYY-MM-DD day. */
export function dateText(
	key: string,
	label: string,
	value: string
): TunableTextField {
	return {
		default: value,
		format: "date",
		key,
		kind: "text",
		label,
		maxLength: 10,
	};
}

/** A list of numbers with one entry per thing (five ranks: five numbers). */
function fixedList(
	item: "int" | "number",
	key: string,
	label: string,
	value: readonly number[],
	min: number,
	max: number,
	extra: Partial<TunableListField>
): TunableListField {
	return {
		default: value,
		item,
		key,
		kind: "list",
		label,
		max,
		maxItems: value.length,
		min,
		minItems: value.length,
		...extra,
	};
}

export function ints(
	key: string,
	label: string,
	value: readonly number[],
	min: number,
	max: number,
	extra: Partial<TunableListField> = {}
): TunableListField {
	return fixedList("int", key, label, value, min, max, extra);
}

export function numbers(
	key: string,
	label: string,
	value: readonly number[],
	min: number,
	max: number,
	help?: string
): TunableListField {
	return fixedList("number", key, label, value, min, max, helpOf(help));
}

/** A list of Bot Multiplier levels, 2 to 10, none to all nine. */
export function botLevels(
	key: string,
	label: string,
	value: readonly number[],
	help?: string
): TunableListField {
	return ints(
		key,
		label,
		value,
		BOT_MULTIPLIER_LEVELS[0] ?? 2,
		BOT_MULTIPLIER_LEVELS.at(-1) ?? 10,
		{
			maxItems: BOT_MULTIPLIER_LEVELS.length,
			minItems: 0,
			...helpOf(help),
		}
	);
}

export function texts(
	key: string,
	label: string,
	value: readonly string[],
	maxLength: number,
	minItems: number,
	maxItems: number,
	help?: string
): TunableListField {
	return {
		default: value,
		item: "text",
		key,
		kind: "list",
		label,
		maxItems,
		maxLength,
		minItems,
		...helpOf(help),
	};
}

/** A list of options, each from `options`. */
export function enumList(spec: {
	default: readonly string[];
	help: string;
	key: string;
	label: string;
	maxItems: number;
	minItems: number;
	options: readonly string[];
}): TunableListField {
	return {
		default: spec.default,
		help: spec.help,
		item: "enum",
		key: spec.key,
		kind: "list",
		label: spec.label,
		maxItems: spec.maxItems,
		minItems: spec.minItems,
		options: spec.options,
	};
}

/**
 * Overrides by id, one entry per id at most: a number (`int`) or a list of
 * `listLength` numbers (`intList`). Empty by default: every id keeps its
 * built-in value.
 */
export function idMap(spec: {
	default?: TunableMapField["default"];
	help: string;
	item: TunableMapField["item"];
	key: string;
	keys: readonly string[];
	label: string;
	listLength?: number;
	max: number;
	min: number;
	unit?: string;
}): TunableMapField {
	return {
		default: spec.default ?? {},
		help: spec.help,
		item: spec.item,
		key: spec.key,
		keys: spec.keys,
		kind: "map",
		label: spec.label,
		...(spec.listLength === undefined ? {} : { listLength: spec.listLength }),
		max: spec.max,
		maxEntries: spec.keys.length,
		min: spec.min,
		...(spec.unit === undefined ? {} : { unit: spec.unit }),
	};
}
