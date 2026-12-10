import {
	COSMETIC_SLOTS,
	type CosmeticItem,
	type CosmeticKind,
	type CosmeticSlot,
	cosmeticItem,
	formatBars,
} from "@renown/game-data";

import { SLOT_LABELS } from "./commands";
import type { LockerView } from "./data";
import { EMBED_LIMITS, type Embed, type EmbedField } from "./discord-api";
import {
	COLORS,
	clip,
	clipField,
	loadoutLink,
	plain,
	qualityColor,
	siteLink,
} from "./style";

// The Locker in Discord: what a merc wears and the items they earned, with
// the item art the site shows (public/assets/renown). Bought items and bar
// balances stay off it, as on the site's public answers.

/** The groups the earned list shows, in order; the rest go under "Other". */
const GROUPS: readonly { kinds: readonly CosmeticKind[]; label: string }[] = [
	{ kinds: ["hat", "unusual"], label: "Hats" },
	{ kinds: ["title"], label: "Titles" },
	{
		kinds: ["frame", "nameplate", "banner", "backdrop", "profileEffect"],
		label: "Badges and frames",
	},
	{ kinds: ["paint", "noisemaker", "pose"], label: "Paints, sounds and poses" },
];

const QUALITY_PREFIX: Readonly<Record<string, string>> = {
	collectors: "Collector's ",
	genuine: "Genuine ",
	haunted: "Haunted ",
	strange: "Strange ",
	unique: "",
	unusual: "Unusual ",
	vintage: "Vintage ",
};

/** An item's name as TF2 shows it: a hat's quality first, unless Unique. */
export function itemName(item: CosmeticItem): string {
	const prefix =
		item.kind === "hat" ? (QUALITY_PREFIX[item.quality] ?? "") : "";
	return item.name.startsWith(prefix.trim())
		? item.name
		: `${prefix}${item.name}`;
}

function itemsOf(ids: readonly string[]): CosmeticItem[] {
	return ids.flatMap((id) => {
		const item = cosmeticItem(id);
		return item ? [item] : [];
	});
}

/** The picture to show: the hat worn, else any worn or earned item art. */
function artOf(
	view: LockerView,
	earned: readonly CosmeticItem[]
): string | undefined {
	const worn = itemsOf(
		Object.values(view.equipped).filter((id): id is string => Boolean(id))
	);
	const hat = worn.find((item) => item.kind === "hat" && item.image);
	return (
		hat ??
		worn.find((item) => item.image) ??
		earned.find((item) => item.image)
	)?.image;
}

export function lockerEmbed(view: LockerView, siteUrl: string): Embed {
	const earned = itemsOf(view.earned);
	const wornLines = COSMETIC_SLOTS.flatMap((slot) => {
		const item = cosmeticItem(view.equipped[slot]);
		return item ? [`${SLOT_LABELS[slot]}: **${plain(itemName(item))}**`] : [];
	});
	const fields: EmbedField[] = [
		{
			inline: false,
			name: "Wearing",
			value: clipField(
				wornLines.length > 0 ? wornLines.join("\n") : "Stock: nothing equipped"
			),
		},
	];
	const shown = new Set<string>();
	for (const group of GROUPS) {
		const items = earned.filter((item) => group.kinds.includes(item.kind));
		for (const item of items) {
			shown.add(item.id);
		}
		if (items.length > 0) {
			fields.push(groupField(group.label, items));
		}
	}
	const other = earned.filter((item) => !shown.has(item.id));
	if (other.length > 0) {
		fields.push(groupField("Other", other));
	}
	if (earned.length === 0) {
		fields.push({
			inline: false,
			name: "Earned",
			value: "Nothing earned yet. Play a mission!",
		});
	}
	const art = artOf(view, earned);
	const hat = cosmeticItem(view.equipped.hat);
	return {
		color: hat ? qualityColor(hat.quality) : COLORS.gold,
		fields: fields.slice(0, EMBED_LIMITS.fields),
		footer: { text: `${earned.length} earned | Renown Locker` },
		...(art ? { thumbnail: { url: siteLink(siteUrl, art) } } : {}),
		title: clip(`${plain(view.displayName)}: Locker`, EMBED_LIMITS.title),
		url: loadoutLink(siteUrl),
	};
}

function groupField(label: string, items: readonly CosmeticItem[]): EmbedField {
	const names = items.slice(0, 15).map((item) => plain(itemName(item)));
	const more = items.length - names.length;
	return {
		inline: false,
		name: `${label} (${items.length})`,
		value: clipField(
			`${names.join(", ")}${more > 0 ? `, and ${more} more` : ""}`
		),
	};
}

/** The answer after /equip. */
export function equippedEmbed(item: CosmeticItem, siteUrl: string): Embed {
	return {
		color: qualityColor(item.quality),
		description: `Now wearing **${plain(itemName(item))}** (${SLOT_LABELS[item.kind as keyof typeof SLOT_LABELS] ?? item.kind}).`,
		...(item.image
			? { thumbnail: { url: siteLink(siteUrl, item.image) } }
			: {}),
		title: "Locker updated",
		url: loadoutLink(siteUrl, item.kind, item.id),
	};
}

/** The answer to /bars: the caller's own balance, linked to the store. */
export function barsEmbed(bars: number, siteUrl: string): Embed {
	return {
		color: COLORS.gold,
		description:
			bars > 0
				? `**${formatBars(bars)}** to spend in the Mann Co. Store.`
				: `**${formatBars(0)}** yet. Waves, missions and contracts earn them.`,
		title: "Your Australium bars",
		url: siteLink(siteUrl, "/mann-co"),
	};
}

/** The answer after /unequip: the emptied slot's Loadout shelf. */
export function unequippedEmbed(slot: CosmeticSlot, siteUrl: string): Embed {
	return {
		color: COLORS.tan,
		description: `${SLOT_LABELS[slot]} is empty now.`,
		title: "Locker updated",
		url: loadoutLink(siteUrl, slot),
	};
}
