// The season pass in the catalog. Every item of a pass's free column that has
// a Locker slot is a catalog item, made from the pass itself
// (season-pass-build.ts), so a claimed reward can never be missing from the
// Locker:
//
// - Most are the pass's own items, `pass-<theme>-<key>`: its titles, and what
//   was drawn for it.
// - The rest are items the catalog has already (a Noise Maker on the shelf,
//   Smissmas Snow). Those are paid by the pass too.
//
// Both are given by a grant, which every claim writes, and which the API reads
// again each time a merc opens the Locker: an item claimed before it had a
// catalog item shows up on its own. A shared item also reads the pass's own
// id, because claims paid that one before the two were joined.
//
// The premium column is not here: FREE_PASS_ITEMS leaves it out.

import { FREE_PASS_ITEMS, type FreePassItem } from "../season-pass-build";
import { earned, grant } from "./builders";
import {
	type CosmeticEarnRule,
	type CosmeticItem,
	type CosmeticSlot,
	isCosmeticSlot,
} from "./types";

const LEADING_THE = /^The /;

/** "The Smissmas pass", "The Foundry pass". */
function passName({ themeName }: FreePassItem): string {
	return `The ${themeName.replace(LEADING_THE, "")} pass`;
}

/** Whether a rule already gives an item for its own grant. */
function readsGrantOf(rule: CosmeticEarnRule | undefined, id: string): boolean {
	if (rule?.type === "anyOf") {
		return rule.rules.some((entry) => readsGrantOf(entry, id));
	}
	return rule?.type === "rewardGrant" && rule.itemId === id;
}

/** A catalog item the pass pays too. */
function paidByPass(item: CosmeticItem, pass: FreePassItem): CosmeticItem {
	const { alsoEarned, source } = item;
	const own = source.kind === "earned" ? source.rule : alsoEarned?.rule;
	if (readsGrantOf(own, item.id)) {
		return item;
	}
	const rule: CosmeticEarnRule = {
		rules: [...(own ? [own] : []), grant(item.id), grant(pass.passId)],
		type: "anyOf",
	};
	return source.kind === "earned"
		? { ...item, source: { ...source, rule } }
		: { ...item, alsoEarned: { how: alsoEarned?.how ?? passName(pass), rule } };
}

/** The pass's own item. */
function passItem(pass: FreePassItem, kind: CosmeticSlot): CosmeticItem {
	const { reward } = pass;
	// The first colour only: a reward's second one can be the shade of its
	// picture (Ectoplasm). A two-colour name paint is listed with `color2`.
	const color = kind === "paint" ? reward.colors?.[0] : undefined;
	return {
		blurb: reward.detail,
		id: reward.cosmeticId,
		kind,
		name: reward.label,
		quality: reward.quality,
		source: earned(passName(pass), grant(reward.cosmeticId)),
		...(color ? { color } : {}),
		...(reward.classes ? { classes: reward.classes } : {}),
		...(reward.image ? { image: reward.image } : {}),
		...(reward.look ? { effect: reward.look } : {}),
	};
}

/** The catalog with the free items of every season pass in it. */
export function withPassItems(items: readonly CosmeticItem[]): CosmeticItem[] {
	const passes = new Map(
		FREE_PASS_ITEMS.map((pass) => [pass.reward.cosmeticId, pass])
	);
	const listed = items.map((item) => {
		const pass = passes.get(item.id);
		passes.delete(item.id);
		return pass ? paidByPass(item, pass) : item;
	});
	const own = [...passes.values()].flatMap((pass) => {
		const { kind } = pass.reward;
		return isCosmeticSlot(kind) ? [passItem(pass, kind)] : [];
	});
	return [...listed, ...own];
}
