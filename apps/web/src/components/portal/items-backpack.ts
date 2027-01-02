// The backpack's items (items-view.tsx): what a cell holds, and the robot
// heads as backpack items like any other, one cell a kind with how many are
// in the stack. Heads have no screen of their own; which robots there are to
// hunt is the Collector's Book's job. Rules: game-data robot-heads.ts.

import type { HeadBackpack, HeadSize } from "@renown/game-data";
import {
	HEAD_SIZE_RULES,
	robotHeadArt,
	robotHeadKind,
} from "@renown/game-data";

import type { SoundId } from "../sound";
import { tokenArt } from "./shared";

export type ItemFilter = "all" | "badges" | "spells" | "tokens" | "heads";

/** The chips over the backpack. */
export const FILTERS: readonly {
	id: ItemFilter;
	label: string;
	short?: string;
}[] = [
	{ id: "all", label: "All items", short: "All" },
	{ id: "badges", label: "Badges" },
	{ id: "spells", label: "Spells" },
	{ id: "tokens", label: "Tokens" },
	{ id: "heads", label: "Heads" },
];

export interface BackpackItem {
	/** How many are in the stack. The cell shows it from two up. */
	count?: number;
	detail: string;
	/** A stack at its cap: no more of it fits. */
	full?: boolean;
	id: string;
	image: string;
	kind: Exclude<ItemFilter, "all">;
	label: string;
	quality: string;
	/** A head's size, which colours it the way a quality colours an item. */
	size?: HeadSize;
}

/** A token's name from its inventory key: class:commando:heavy is the Heavy
 * Token, weapon:elite:melee the Melee Token. */
export function tokenName(key: string): string {
	const identity = key.split(":").at(-1) || "class";
	const words = `${identity.replaceAll("-", " ")} token`.split(" ");
	return words
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

/** The class and weapon tokens as backpack items: one stack a token. */
export function tokenItems(
	inventory: Readonly<Record<string, number>>,
	tiers: readonly { id: string; label: string }[]
): BackpackItem[] {
	return Object.entries(inventory).flatMap(([key, count]) => {
		if (count <= 0) {
			return [];
		}
		const tier = tiers.find((entry) => entry.id === key.split(":")[1]);
		return [
			{
				count,
				detail: `${tier ? `${tier.label} tier. ` : ""}You have ${count}.`,
				id: `token-${key}`,
				image: tokenArt(key),
				kind: "tokens" as const,
				label: tokenName(key),
				quality: "Contract token",
			},
		];
	});
}

/** The pickup sound of an item, as TF2's backpack plays it: a weapon spell
 * clinks like a bottle, a weapon token like a weapon. Others follow the
 * shared rules for their kind. */
export function pickSound(id: string): SoundId | undefined {
	if (id.startsWith("weapon-spell-")) {
		return "item-bottle";
	}
	return id.startsWith("token-weapon:") ? "item-weapon" : undefined;
}

/** The best heads lead, as the debrief's Head count does. */
const HEAD_ORDER: readonly HeadSize[] = ["boss", "giant", "buster", "robot"];

/** The robot heads as backpack items: one stack a kind, bosses first. */
export function headItems(backpack: HeadBackpack | null): BackpackItem[] {
	return (backpack?.stacks ?? [])
		.flatMap((stack) => {
			const kind = robotHeadKind(stack.headId);
			return kind ? [{ kind, stack }] : [];
		})
		.toSorted(
			(a, b) =>
				HEAD_ORDER.indexOf(a.kind.size) - HEAD_ORDER.indexOf(b.kind.size) ||
				a.kind.label.localeCompare(b.kind.label)
		)
		.map(({ kind, stack }) => {
			const rule = HEAD_SIZE_RULES[kind.size];
			// Two stacks that became one can hold more than the cap.
			const full = stack.count >= rule.cap;
			return {
				count: stack.count,
				detail: full
					? `A full stack of ${stack.count}. Any more you pick up melt down for bars.`
					: `${stack.count} of ${rule.cap} in the stack. Any more than ${rule.cap} melt down for bars.`,
				full,
				id: `head-${stack.headId}`,
				image: robotHeadArt(kind),
				kind: "heads" as const,
				label: `${kind.label} head`,
				quality: `${rule.label} head`,
				size: kind.size,
			};
		});
}

/** Where the robot heads of the backpack stand. */
export type HeadsRead = "down" | "loading" | "ready";

/** What the card says when the backpack shows nothing. */
export function emptyWords(
	filter: ItemFilter,
	searching: boolean,
	owned: number,
	heads: HeadsRead,
	signedIn = true
): { hint?: string; how?: boolean; title: string } {
	if (!signedIn) {
		// Signed out, the backpack is not empty: it is not open yet.
		return {
			hint: "Contracts pay in badges, spells and tokens, and robots drop their heads. Sign in with Steam and they land here.",
			title: "Your backpack",
		};
	}
	if (filter === "heads" && heads === "down") {
		// The note over the grid says why.
		return { title: "No heads to show" };
	}
	if (heads === "loading" && (filter === "heads" || filter === "all")) {
		return { title: "Counting your robot heads" };
	}
	if (filter === "heads" && !searching) {
		return {
			hint: "Robots drop their heads now and then. Grab one before it fades. It comes home when the run ends, or when you leave it.",
			title: "No heads yet",
		};
	}
	if (owned > 0) {
		return { title: "No item matches" };
	}
	// Nothing at all yet: the card shows what fills it (items-backpack-sheet).
	return { how: true, title: "Backpack is empty" };
}
