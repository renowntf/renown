// The Tokens chapter: every class and weapon token in its four tiers, laid
// out as one column per class or weapon slot.

import type { PortalSnapshot } from "@renown/game-data";
import { COLLECTOR_POINTS } from "@renown/game-data";

import { CLASS_ORDER } from "./collector-book-helpers";
import type {
	BookChapter,
	BookItem,
	TokenColumn,
	TokenInventory,
} from "./collector-book-types";
import { sentenceCase } from "@/lib/sentence-case";
import { CLASS_ICON_URLS, SLOT_ICON_URLS, tokenArt } from "./shared";

const SLOT_ORDER = ["primary", "secondary", "melee"] as const;

export function tokensChapter(
	snapshot: PortalSnapshot,
	inventory: TokenInventory
): BookChapter {
	let number = 0;
	function token(
		kind: "class" | "weapon",
		identity: string,
		name: string,
		effect: (tier: string) => string
	): BookItem[] {
		return snapshot.tokenTiers.map((tier, tierIndex) => {
			number += 1;
			const key = `${kind}:${tier.id}:${identity}`;
			const count = inventory[key] ?? 0;
			const source = snapshot.tokenTiers.find(
				(entry) => entry.id === tier.inputTier
			);
			return {
				count,
				detail: `${effect(tier.label)}.`,
				how: source
					? `Dropped by tougher robots, or made from ${tier.inputCount} ${source.label} tokens.`
					: "Dropped by robots in any run.",
				id: `token-${key}`,
				image: tokenArt(key),
				kind: `${sentenceCase(kind)} token`,
				label: `${name} ${tier.label} token`,
				number,
				owned: count > 0,
				points: COLLECTOR_POINTS.token[tierIndex] ?? 2,
				sound: "item-token",
				tier: tier.id,
				tone: tier.color,
			};
		});
	}
	const classes: TokenColumn[] = CLASS_ORDER.map((className) => ({
		icon: CLASS_ICON_URLS[className.toLowerCase()] ?? "",
		items: token(
			"class",
			className.toLowerCase(),
			className,
			(tier) => `${tier} class upgrade tier for ${className}`
		),
		label: className,
	}));
	const weapons: TokenColumn[] = SLOT_ORDER.map((slot) => ({
		icon: SLOT_ICON_URLS[slot],
		items: token(
			"weapon",
			slot,
			sentenceCase(slot),
			(tier) => `${tier} upgrade tier for ${slot} weapons`
		),
		label: sentenceCase(slot),
	}));
	const [, second, third, fourth] = snapshot.tokenTiers;
	return {
		blurb: `Robots drop tokens, and tokens stretch your upgrades at the Upgrade Station. ${second?.inputCount ?? 20} ${snapshot.tokenTiers[0]?.label ?? "Freelance"} make a ${second?.label ?? "Mercenary"}, ${third?.inputCount ?? 10} ${second?.label ?? "Mercenary"} make a ${third?.label ?? "Commando"}, ${fourth?.inputCount ?? 5} ${third?.label ?? "Commando"} make an ${fourth?.label ?? "Elite"}.`,
		id: "tokens",
		key: snapshot.tokenTiers.map((tier) => {
			const source = snapshot.tokenTiers.find(
				(entry) => entry.id === tier.inputTier
			);
			return {
				color: tier.color,
				from: source
					? `Tougher robots, or ${tier.inputCount} ${source.label} tokens`
					: "Dropped by robots in any run",
				label: tier.label,
			};
		}),
		label: "Tokens",
		note: "This page shows the tokens you hold right now. A token you spend leaves its mount.",
		sets: [
			{
				columns: classes,
				id: "class-tokens",
				items: classes.flatMap((column) => column.items),
				title: "Class tokens",
			},
			{
				columns: weapons,
				id: "weapon-tokens",
				items: weapons.flatMap((column) => column.items),
				title: "Weapon tokens",
			},
		],
	};
}
