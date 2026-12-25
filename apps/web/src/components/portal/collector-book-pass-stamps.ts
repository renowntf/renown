// The Pass stamps chapter of the Collector's Book: the five stamps each
// season pass theme pays on its free column, read from the pass itself, so a
// new theme's stamps join on their own. A merc's stamps are the pass items
// they claimed, in any season.

import { type BattlePassThemeId, FREE_PASS_ITEMS } from "@renown/game-data";

import { QUALITY_COLORS } from "../cosmetics/types";
import type { BookChapter, BookItem } from "./collector-book-types";

const POINTS_NOTE = "Pass stamps add no Collector points.";
const LEADING_THE = /^The /;

interface StampSet {
	id: string;
	items: BookItem[];
	title: string;
}

/** The chapter, with the running pass's theme first. */
export function passStampsChapter(
	claimed: ReadonlySet<string>,
	theme: BattlePassThemeId | null = null,
	ownedNote: string | null = null
): BookChapter {
	const sets = new Map<BattlePassThemeId, StampSet>();
	let number = 0;
	for (const { passId, reward, theme: id, themeName } of FREE_PASS_ITEMS) {
		if (reward.kind !== "stamp") {
			continue;
		}
		const themeWords = themeName.replace(LEADING_THE, "");
		number += 1;
		const set: StampSet = sets.get(id) ?? {
			id: `pass-stamps-${id}`,
			items: [],
			title: themeName,
		};
		sets.set(id, set);
		set.items.push({
			detail: reward.detail,
			how: `Claim level ${reward.level} of a season pass with the ${themeWords} theme.`,
			id: passId,
			image: reward.image,
			kind: "Pass stamp",
			label: reward.label,
			number,
			owned: claimed.has(reward.cosmeticId) || claimed.has(passId),
			points: 0,
			sound: "item-paper",
			tone: QUALITY_COLORS[reward.quality],
		});
	}
	const running = theme ? sets.get(theme) : undefined;
	return {
		blurb:
			"Every season pass has five stamps of its theme on the free track. Claim one on the pass and it goes in here for good, also after the season is over.",
		cosmetic: true,
		id: "pass-stamps",
		label: "Pass stamps",
		notes: ownedNote ? [ownedNote, POINTS_NOTE] : [POINTS_NOTE],
		sets: [
			...(running ? [running] : []),
			...[...sets.values()].filter((set) => set !== running),
		],
	};
}
