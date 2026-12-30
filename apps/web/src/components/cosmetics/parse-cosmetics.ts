// Every cosmetics answer from the API is read by the parse-*.ts files of this
// folder, and only there. The reading is loose on purpose: Engineering's final
// shape may name fields differently (`type` for `kind`, `price` for `source`,
// a list of slots for the loadout), and each reader accepts the likely
// spellings, drops what it cannot read and never throws. This file reads the
// answers; parse-loose.ts, parse-effect-ids.ts and parse-source.ts read their
// parts.
//
// Endpoints read here (see use-cosmetics.ts):
//   GET  /api/renown/cosmetics                  parseCatalog
//   GET  /api/renown/cosmetics/me               parseMe
//   POST /api/renown/cosmetics/buy              parseMeUpdate
//   PUT  /api/renown/cosmetics/equip            parseMeUpdate
//   PUT  /api/renown/cosmetics/title-text       parseMeUpdate
//   GET  /api/renown/cosmetics/player/:steamId  parseLoadoutAnswer
//   GET  /api/renown/cosmetics/players?ids=     parseLooks (proposal)

import { effectOf, parseKind, parseSlot } from "./parse-effect-ids";
import {
	count,
	entryIdOf,
	itemIdOf,
	kindField,
	record,
	text,
	unwrap,
} from "./parse-loose";
import { parseQuality, parseSource } from "./parse-source";
import type {
	CosmeticItem,
	CosmeticLoadout,
	CosmeticSource,
	CosmeticsMe,
} from "./types";

// Items ---------------------------------------------------------------------

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** One catalog item, or null when it has no id, kind or name. */
export function parseItem(value: unknown): CosmeticItem | null {
	const raw = record(value);
	if (!raw) {
		return null;
	}
	const kind = parseKind(kindField(raw));
	const name = text(raw.name, raw.label, raw.title);
	const id = entryIdOf(raw);
	if (!(kind && name && id)) {
		return null;
	}
	const item: CosmeticItem = {
		blurb: text(raw.blurb, raw.description, raw.desc, raw.summary) ?? "",
		id,
		kind,
		name,
		quality: parseQuality(raw.quality),
		source: parseSource(raw),
	};
	const image = text(raw.image, raw.icon, raw.imageUrl, raw.art, raw.picture);
	if (image) {
		item.image = image;
	}
	const color = text(raw.color, raw.colour, raw.hex);
	if (color) {
		item.color =
			color.toLowerCase() === "team" || color.toLowerCase() === "team-spirit"
				? "team"
				: /^[0-9a-f]{6}$/i.test(color)
					? `#${color}`
					: color;
	}
	const color2 = text(raw.color2);
	if (color && color2 && HEX_COLOR.test(color2)) {
		item.color2 = color2;
	}
	if (raw.shine === true || raw.australium === true) {
		item.shine = true;
	}
	const sheen = typeof raw.sheen === "number" ? raw.sheen : undefined;
	if (
		sheen !== undefined &&
		Number.isInteger(sheen) &&
		sheen >= 1 &&
		sheen <= 7
	) {
		item.sheen = sheen;
	}
	const weapon = text(raw.weapon);
	if (weapon) {
		item.weapon = weapon;
	}
	const limit = text(raw.limit);
	if (limit) {
		item.limit = limit;
	}
	const alsoEarned = text(record(raw.alsoEarned)?.how);
	if (alsoEarned) {
		item.alsoEarned = { how: alsoEarned };
	}
	const effect = effectOf(
		kind,
		raw.effect ?? raw.effectId ?? raw.look ?? raw.particle ?? raw.style ?? id
	);
	if (effect) {
		item.effect = effect;
	}
	if (Array.isArray(raw.classes)) {
		item.classes = raw.classes.filter(
			(entry): entry is string => typeof entry === "string"
		);
	}
	const sound = text(raw.sound, raw.soundId);
	if (sound) {
		item.sound = sound;
	}
	const season = text(raw.season, raw.seasonId);
	if (season) {
		item.season = season;
	}
	return item;
}

/** The catalog: a list, or `{ items | catalog | cosmetics }`. */
export function parseCatalog(answer: unknown): CosmeticItem[] | null {
	const list = unwrap(answer, "items", "catalog", "cosmetics");
	if (!Array.isArray(list)) {
		return null;
	}
	const seen = new Set<string>();
	const items: CosmeticItem[] = [];
	for (const entry of list) {
		const item = parseItem(entry);
		if (item && !seen.has(item.id)) {
			seen.add(item.id);
			items.push(item);
		}
	}
	return items;
}

/**
 * How the Catalog says each entry is had, by item id, for the entries `keep`
 * takes (by id and lower case kind). Taunts have no equip slot and are no
 * CosmeticItem, so they are read here.
 */
export function parseSourcesWhere(
	answer: unknown,
	keep: (id: string, kind: string | undefined) => boolean
): Map<string, CosmeticSource> {
	const sources = new Map<string, CosmeticSource>();
	const list = unwrap(answer, "items", "catalog", "cosmetics");
	if (!Array.isArray(list)) {
		return sources;
	}
	for (const entry of list) {
		const raw = record(entry);
		const kind = text(kindField(raw))?.toLowerCase();
		const id = entryIdOf(raw);
		if (raw && id && keep(id, kind)) {
			sources.set(id, parseSource(raw));
		}
	}
	return sources;
}

/**
 * The Catalog's taunts: how each is had, by item id. The lobby's taunt list
 * (components/lobby/taunts.ts) knows the rest about them.
 */
export function parseTauntSources(
	answer: unknown
): Map<string, CosmeticSource> {
	return parseSourcesWhere(answer, (_id, kind) => kind === "taunt");
}

/** Every Catalog entry's source, by item id (the lobby's backgrounds read
 * theirs by key here). */
export function parseCatalogSources(
	answer: unknown
): Map<string, CosmeticSource> {
	return parseSourcesWhere(answer, () => true);
}

// Loadouts -----------------------------------------------------------------

/**
 * An equipped loadout. Reads `{ hat: "id", paint: "id" }` (ids or item
 * objects as values) or a list of `{ kind, itemId }`.
 */
export function parseLoadout(value: unknown): CosmeticLoadout | null {
	if (Array.isArray(value)) {
		const loadout: CosmeticLoadout = {};
		for (const entry of value) {
			const box = record(entry);
			const kind = parseSlot(box?.kind ?? box?.slot ?? box?.type);
			const itemId = itemIdOf(box?.itemId ?? box?.item ?? box?.id);
			if (kind && itemId) {
				loadout[kind] = itemId;
			}
		}
		return loadout;
	}
	const box = record(value);
	if (!box) {
		return null;
	}
	const loadout: CosmeticLoadout = {};
	for (const [key, entry] of Object.entries(box)) {
		const kind = parseSlot(key);
		const itemId = entry === null ? undefined : itemIdOf(entry);
		if (kind && itemId) {
			loadout[kind] = itemId;
		}
	}
	const words = text(box.titleText);
	if (words) {
		loadout.titleText = words;
	}
	return loadout;
}

/** A player answer: `{ equipped }`, `{ loadout }`, or the loadout itself. */
export function parseLoadoutAnswer(answer: unknown): CosmeticLoadout | null {
	const inner = unwrap(answer, "player");
	const box = record(inner);
	if (box) {
		const slots = box.equipped ?? box.loadout ?? box.slots ?? box.look;
		if (slots !== undefined) {
			return slots === null ? {} : parseLoadout(slots);
		}
	}
	return parseLoadout(inner);
}

/**
 * Many players (proposal: GET /cosmetics/players?ids=a,b,c). Reads
 * `{ players: { [steamId]: loadout } }`, `{ players: [{ steamId, equipped }] }`
 * or a bare map or list.
 */
export function parseLooks(answer: unknown): Map<string, CosmeticLoadout> {
	const looks = new Map<string, CosmeticLoadout>();
	const inner = unwrap(answer, "players", "looks", "loadouts");
	if (Array.isArray(inner)) {
		for (const entry of inner) {
			const box = record(entry);
			const steamId = text(box?.steamId, box?.steamid, box?.id, box?.userId);
			const loadout = box ? parseLoadoutAnswer(box) : null;
			if (steamId && loadout) {
				looks.set(steamId, loadout);
			}
		}
		return looks;
	}
	const box = record(inner);
	if (box) {
		for (const [steamId, entry] of Object.entries(box)) {
			const loadout = parseLoadoutAnswer(entry);
			if (loadout) {
				looks.set(steamId, loadout);
			}
		}
	}
	return looks;
}

// Me ------------------------------------------------------------------------

function ownedOf(value: unknown): string[] | null {
	if (!Array.isArray(value)) {
		return null;
	}
	const ids = new Set<string>();
	for (const entry of value) {
		const id = itemIdOf(entry);
		if (id) {
			ids.add(id);
		}
	}
	return [...ids];
}

/** The sheens picked per weapon: `{ [weaponId]: sheenItemId }`. */
function weaponSheensOf(value: unknown): Record<string, string> | null {
	const box = Array.isArray(value) ? undefined : record(value);
	if (!box) {
		return null;
	}
	return Object.fromEntries(
		Object.entries(box).filter(
			(entry): entry is [string, string] =>
				typeof entry[1] === "string" && entry[1] !== ""
		)
	);
}

/** The parts of the signed-in merc's cosmetics an answer carries. */
export function parseMeUpdate(answer: unknown): Partial<CosmeticsMe> | null {
	const box = record(unwrap(answer, "me", "cosmetics"));
	if (!box) {
		return null;
	}
	const update: Partial<CosmeticsMe> = {};
	const bars = count(box.bars ?? box.balance ?? box.wallet);
	if (bars !== undefined) {
		update.bars = bars;
	}
	const owned = ownedOf(box.owned ?? box.inventory ?? box.items);
	if (owned) {
		update.owned = owned;
	}
	const slots = box.equipped ?? box.loadout ?? box.slots;
	if (slots !== undefined) {
		const equipped = slots === null ? {} : parseLoadout(slots);
		if (equipped) {
			update.equipped = equipped;
		}
	}
	const weaponsOff = ownedOf(box.weaponsOff);
	if (weaponsOff) {
		update.weaponsOff = weaponsOff;
	}
	const steamTaunts = ownedOf(box.steamTaunts);
	if (steamTaunts) {
		update.steamTaunts = steamTaunts;
	}
	if (record(box.tauntBar)) {
		update.tauntBar = box.tauntBar;
	}
	if (typeof box.titleText === "string" || box.titleText === null) {
		update.titleText = box.titleText;
	}
	const weaponSheens = weaponSheensOf(box.weaponSheens);
	if (weaponSheens) {
		update.weaponSheens = weaponSheens;
	}
	return Object.keys(update).length > 0 ? update : null;
}

/** The signed-in merc's cosmetics; null when the answer is not one. */
export function parseMe(answer: unknown): CosmeticsMe | null {
	const update = parseMeUpdate(answer);
	if (!update || (update.bars === undefined && !update.owned)) {
		return null;
	}
	return {
		...update,
		bars: update.bars ?? 0,
		equipped: update.equipped ?? {},
		owned: update.owned ?? [],
		weaponSheens: update.weaponSheens ?? {},
		weaponsOff: update.weaponsOff ?? [],
	};
}

/** The merc a "me" answer is about, when the answer says so. */
export function parseMeSteamId(answer: unknown): string | undefined {
	const box = record(unwrap(answer, "me", "cosmetics"));
	const id = text(box?.steamId, box?.steamid, box?.steamID);
	return id && /^\d{17}$/.test(id) ? id : undefined;
}
