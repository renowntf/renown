// A weapon's attribute lines, as TF2's item tooltip shows them: the
// schema's attribute values put into their English description strings.

import { child, text } from "../tf-schema/keyvalues";
import type { TfSchema } from "../tf-schema/schema";
import { type Raw, shown } from "./items";

export interface Line {
	text: string;
	tone: "negative" | "neutral" | "positive";
}

interface AttributeDef {
	description: string;
	effect: string;
	format: string;
	hidden: boolean;
}

// Values that are ids or dates, not something a tooltip line shows.
const SKIP_FORMATS = new Set([
	"value_is_account_id",
	"value_is_date",
	"value_is_item_def",
	"value_is_killstreak_idleeffect_index",
	"value_is_killstreakeffect_index",
	"value_is_particle_index",
]);

function trimNumber(value: number): string {
	return String(Math.round(value * 100) / 100);
}

/** TF2's visible text, without the em dashes Renown keeps out of its copy. */
export function clean(line: string): string {
	return line
		.replace(/\s*\u2014\s*/g, ": ")
		.replace(/\s+/g, " ")
		.trim();
}

function shownValue(def: AttributeDef, raw: string): string {
	const value = Number(raw);
	if (!Number.isFinite(value)) {
		return raw;
	}
	switch (def.format) {
		case "value_is_percentage":
			return String(Math.round((value - 1) * 100));
		case "value_is_inverted_percentage":
			return String(Math.round((1 - value) * 100));
		case "value_is_additive_percentage":
			return String(Math.round(value * 100));
		default:
			return trimNumber(value);
	}
}

/** Builds the tooltip writer for one schema: attribute definitions by
 * lower-case name, read once. */
export function attributeLineWriter(schema: TfSchema): (raw: Raw) => Line[] {
	const definitions = new Map<string, AttributeDef>();
	for (const def of Object.values(child(schema.game, "attributes") ?? {})) {
		if (typeof def !== "object") {
			continue;
		}
		definitions.set((text(def, "name") ?? "").toLowerCase(), {
			description: text(def, "description_string") ?? "",
			effect: text(def, "effect_type") ?? "",
			format: text(def, "description_format") ?? "",
			hidden: text(def, "hidden") === "1",
		});
	}
	const activeHeader = clean(shown(schema, "#Attrib_ProvideOnActive"));

	return (raw) => {
		const lines: Line[] = [];
		for (const attr of raw.attributes) {
			const def = definitions.get(attr.name.toLowerCase());
			if (
				!def ||
				def.hidden ||
				!def.description ||
				SKIP_FORMATS.has(def.format)
			) {
				continue;
			}
			const template = shown(schema, def.description);
			if (!template) {
				continue;
			}
			const tone =
				def.effect === "positive" || def.effect === "negative"
					? def.effect
					: "neutral";
			const value = shownValue(def, attr.value);
			for (const part of template.replaceAll("%s1", value).split("\n")) {
				const line = clean(part.replace(/%s\d/g, ""));
				if (line) {
					lines.push({ text: line, tone });
				}
			}
		}
		// "When weapon is active:" heads the lines it qualifies, as in game.
		const active = lines.findIndex((line) => line.text === activeHeader);
		if (active > 0) {
			lines.unshift(...lines.splice(active, 1));
		}
		return lines;
	};
}
