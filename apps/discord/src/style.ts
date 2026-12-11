import {
	COSMETIC_QUALITY_COLORS,
	type CosmeticQuality,
} from "@renown/game-data";

import { EMBED_LIMITS } from "./discord-api";

// The bot's TF2 look: team colours, the site's art, and number formats.

/** TF2's colours, as embed colour numbers. */
export const COLORS = {
	/** RED team. */
	red: 0xb8383b,
	/** BLU team. */
	blue: 0x5885a2,
	/** The HUD's gold, Renown's own. */
	gold: 0xe7b53b,
	/** Mann Co. tan, for notices. */
	tan: 0xcfb58b,
	/** Elite Ops green. */
	green: 0x729e42,
	/** A refusal or an error. */
	dark: 0x3e3631,
} as const;

/** A TF2 item quality's colour. */
export function qualityColor(quality: CosmeticQuality): number {
	return Number.parseInt(COSMETIC_QUALITY_COLORS[quality].slice(1), 16);
}

/** The site's address without a trailing slash. */
export function siteBase(siteUrl: string): string {
	return siteUrl.replace(/\/+$/, "");
}

/** An address on the site, or a picture in its public folder. */
export function siteLink(siteUrl: string, path: string): string {
	return `${siteBase(siteUrl)}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * The site's Loadout, where a merc's cosmetics are worn (it was the Locker,
 * /locker): the class page, or one kind's shelf (/loadout#hat) with an item
 * picked (/loadout?item=<id>#hat), as the site's own links are.
 */
export function loadoutLink(
	siteUrl: string,
	shelf?: string,
	itemId?: string
): string {
	const item = itemId ? `?item=${encodeURIComponent(itemId)}` : "";
	return siteLink(siteUrl, `/loadout${item}${shelf ? `#${shelf}` : ""}`);
}

export function playerPage(siteUrl: string, steamId: string): string {
	return siteLink(siteUrl, `/records/player/${encodeURIComponent(steamId)}`);
}

/** TF2's class icons, as the site shows them. */
export function classIcon(siteUrl: string, classId: string): string {
	return siteLink(siteUrl, `/assets/tf2/class-${classId}.png`);
}

/** The Casual tier badge, 2 to 8. Tier 1 has no art on the site: null. */
export function tierBadge(siteUrl: string, tier: number): string | null {
	const known = Math.min(8, Math.floor(tier));
	return known >= 2
		? siteLink(siteUrl, `/assets/tf2/casual-tier${known}.png`)
		: null;
}

const CLASS_LABELS: Readonly<Record<string, string>> = {
	demoman: "Demoman",
	engineer: "Engineer",
	heavy: "Heavy",
	medic: "Medic",
	pyro: "Pyro",
	scout: "Scout",
	sniper: "Sniper",
	soldier: "Soldier",
	spy: "Spy",
};

export function classLabel(classId: string): string {
	return CLASS_LABELS[classId] ?? classId;
}

/** A country's flag as Discord draws it, or "". */
export function flag(country: string | null | undefined): string {
	if (!(country && /^[A-Za-z]{2}$/.test(country))) {
		return "";
	}
	return [...country.toUpperCase()]
		.map((letter) => String.fromCodePoint(0x1f1e6 + letter.charCodeAt(0) - 65))
		.join("");
}

export function formatNumber(value: number): string {
	return Math.round(value).toLocaleString("en-US");
}

/** "1:02:03" or "4:05". */
export function formatClock(totalSeconds: number): string {
	const whole = Math.max(0, Math.round(totalSeconds));
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor((whole % 3600) / 60);
	const seconds = String(whole % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
		: `${minutes}:${seconds}`;
}

/** "12h 5m", "3m", for play time. */
export function formatHours(totalSeconds: number): string {
	const minutes = Math.max(0, Math.floor(totalSeconds / 60));
	const hours = Math.floor(minutes / 60);
	return hours > 0 ? `${formatNumber(hours)}h ${minutes % 60}m` : `${minutes}m`;
}

/** A board value with its unit, as people read it. */
export function formatValue(value: number, unit: string): string {
	if (unit === "seconds") {
		return formatClock(value);
	}
	if (unit === "ms") {
		const seconds = value / 1000;
		return `${formatClock(Math.floor(seconds))}.${String(Math.floor(value % 1000)).padStart(3, "0")}`;
	}
	if (unit === "level") {
		return `Lv ${formatNumber(value)}`;
	}
	return `${formatNumber(value)} ${unit}`;
}

/** Discord's own countdown: it counts down live in every client. */
export function countdown(iso: string): string {
	const at = Date.parse(iso);
	return Number.isFinite(at)
		? `<t:${Math.floor(at / 1000)}:R>`
		: "Not scheduled";
}

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(place: number): string {
	const tens = place % 100;
	if (tens >= 11 && tens <= 13) {
		return `${place}th`;
	}
	const last = place % 10;
	const suffix =
		last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th";
	return `${place}${suffix}`;
}

/** Medals for the podium, a place number below it. */
export function placeMark(place: number): string {
	return place === 1
		? "🥇"
		: place === 2
			? "🥈"
			: place === 3
				? "🥉"
				: `\`#${place}\``;
}

/** Chat color codes some servers let players put in their names, such as
 *  "<#ef8141>" or "{#ef8141}". The game paints them; Discord and the cards
 *  would show them as text. */
const COLOR_TAG = /<\/?#[0-9a-f]{6}(?:[0-9a-f]{2})?>|\{#[0-9a-f]{6}(?:[0-9a-f]{2})?\}/gi;

/** A name without the game's chat color codes. */
export function withoutColorTags(text: string): string {
	return text.replace(COLOR_TAG, "");
}

/** Text Discord would read as formatting or a mention, made plain. */
export function plain(text: string): string {
	return withoutColorTags(text)
		.replace(/[\\*_~`|>[\]()<@#:]/g, (char) => `\\${char}`)
		.trim();
}

/** Cuts text to a Discord limit, with an ellipsis. */
export function clip(text: string, max: number): string {
	return text.length <= max
		? text
		: `${text.slice(0, Math.max(0, max - 3))}...`;
}

export function clipField(value: string): string {
	return clip(value || "-", EMBED_LIMITS.fieldValue);
}

/** A slug such as "mvm_decoy_advanced" or "rocket-launcher" as words. */
export function prettyId(id: string): string {
	return id
		.replace(/^mvm_/, "")
		.split(/[_-]+/)
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}
