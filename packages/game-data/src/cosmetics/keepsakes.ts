// The birthday keepsakes as catalog items: what the gift crate, Team
// Fortress's party and a whole cake give (birthdays.ts). The API stores each
// gift as a reward grant by its id, so the item's id is the gift's id. Earned,
// never sold.

import {
	BIRTHDAY_FIFTH_TITLE,
	BIRTHDAY_KEEPSAKES,
	type BirthdayGift,
	CAKE_WHOLE_NAMEPLATE,
} from "../birthdays";
import { earned, grant } from "./builders";
import type { CosmeticItem } from "./types";

interface Look
	extends Pick<CosmeticItem, "color" | "effect" | "image" | "kind" | "name"> {
	/** How it is earned. */
	how: string;
}

/** What each gift is in the catalog, by the gift's id. */
const LOOKS: Readonly<Record<string, Look>> = {
	"effect-birthday-balloons": {
		effect: "birthday-balloons",
		how: "Your third birthday with Renown",
		kind: "profileEffect",
		name: "Birthday Balloons",
	},
	"hat-party-hat": {
		how: "Your first birthday with Renown, or a mission at Team Fortress's birthday party",
		image:
			"/assets/renown/tf/icons/backpack/player/items/all_class/bdayhat_heavy.webp",
		kind: "hat",
		name: "Party Hat",
	},
	"nameplate-cake-day": {
		effect: "cake-day",
		how: "A whole birthday cake, one slice from each of eight friends",
		kind: "nameplate",
		name: "Cake Day",
	},
	"paint-frosting": {
		color: "#f29bb8",
		how: "Your fourth birthday with Renown",
		kind: "paint",
		name: "Frosting",
	},
	"sound-birthday-horn": {
		how: "Your second birthday with Renown",
		kind: "noisemaker",
		name: "Noise Maker: Birthday",
	},
	"title-party-animal": {
		how: "Your fifth birthday with Renown",
		kind: "title",
		name: "Party Animal",
	},
	"unusual-confetti": {
		effect: "confetti",
		how: "Your fifth birthday with Renown",
		kind: "unusual",
		name: "Party Confetti",
	},
};

const GIFTS: readonly BirthdayGift[] = [
	...BIRTHDAY_KEEPSAKES,
	BIRTHDAY_FIFTH_TITLE,
	CAKE_WHOLE_NAMEPLATE,
];

export const keepsakes: CosmeticItem[] = GIFTS.flatMap((gift) => {
	const look = LOOKS[gift.id];
	if (!look) {
		return [];
	}
	const { how, ...item } = look;
	return [
		{
			...item,
			blurb: gift.what,
			id: gift.id,
			quality: gift.quality,
			source: earned(how, grant(gift.id)),
		},
	];
});
