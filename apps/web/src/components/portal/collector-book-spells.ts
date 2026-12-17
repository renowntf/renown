// The Spells chapter: the spells bought with Australium bars in game, and the
// weapon imprints bought with Australium bars.

import type { PortalSnapshot } from "@renown/game-data";
import { COLLECTOR_POINTS, formatBars } from "@renown/game-data";

import { playerFacing } from "../playlist-data";
import type { BookChapter, BookItem } from "./collector-book-types";
import { spellArt } from "./shared";

export function spellsChapter(snapshot: PortalSnapshot): BookChapter {
	let number = 0;
	const found = new Set<string>(snapshot.profile.spellTokens);
	const bought = new Set(snapshot.profile.ownedSpellItems);
	const tokens: BookItem[] = snapshot.spells.map((spell) => {
		number += 1;
		return {
			detail: `${spell.effect}.`,
			how: "Buy it with Australium bars in !spells in game.",
			id: `spell-${spell.id}`,
			image: spellArt(spell.id),
			kind: "Spell token",
			label: spell.label,
			number,
			owned: found.has(spell.id),
			points: COLLECTOR_POINTS.spell,
			sound: "item-bottle",
			tone: "var(--q-unusual)",
		};
	});
	const imprints: BookItem[] = snapshot.spellShop.map((item) => {
		number += 1;
		const spell = snapshot.spells.find((entry) => entry.id === item.spellId);
		return {
			detail: spell
				? `Puts ${spell.label} on one of your weapons.`
				: playerFacing(item.description),
			how: `${formatBars(item.costBars)} in !armory in game.`,
			id: `imprint-${item.id}`,
			image: spellArt(item.spellId),
			kind: "Weapon imprint",
			label: item.label,
			number,
			owned: bought.has(item.id),
			points: COLLECTOR_POINTS.imprint,
			sound: "item-weapon",
			tone: "var(--q-strange)",
		};
	});
	return {
		blurb:
			"Eight spells, each bought once with Australium bars in !spells in game. Equip one and cast it with TF2's spell key.",
		id: "spells",
		label: "Spells",
		sets: [
			{ id: "spell-tokens", items: tokens, title: "Spell tokens" },
			{ id: "spell-imprints", items: imprints, title: "Weapon imprints" },
		],
	};
}
