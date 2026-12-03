// TF2's Strange ranks (item_levels/KillEaterRank): a counter at or above
// `from` wears that rank's English name.

import { child, text } from "../tf-schema/keyvalues";
import type { TfSchema } from "../tf-schema/schema";

export function readStrangeRanks(
	schema: TfSchema
): { from: number; name: string }[] {
	const levels = child(child(schema.game, "item_levels"), "killeaterrank");
	const ranks: { from: number; name: string }[] = [];
	let from = 0;
	for (const [index, level] of Object.entries(levels ?? {})) {
		const name = schema.localize(`killeaterrank${index}`);
		if (typeof level !== "object" || !name) {
			continue;
		}
		ranks.push({ from, name });
		from = Number(text(level, "score") ?? "");
	}
	return ranks;
}
