import {
	sortByPosition,
	TF_COSMETIC_POSITIONS,
	type TfClassId,
	type TfLoadout,
	type TfPosition,
	type TfWornItem,
	WEAPONS,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { withSteamPaint } from "./tf-loadout-paint";
import type { TfLoadoutReport } from "./tf-loadout-schema";

// A merc's real TF2 loadout, for the site's Loadout screen (the TfLoadout of
// game-data tf-loadout.ts). Two sources, both kept in Mongo:
// - Steam: the last good read of the backpack (steam-backpack.ts), with when
//   it was read. When Steam is asked is steam-loadout-cache.ts's business.
// - The game: what a game server saw the merc wear at spawn, per class, sent
//   with the sync as `tfLoadout`.
// Per class, the newer of the two is shown. When Steam says the backpack is
// private, the game's loadout is shown to the merc themselves, never to
// others. Next to it, `lastRun`: the MvM upgrades a merc bought in their last
// run per class, sent with the sync as `upgrades` at mission end.

export const TF_LOADOUTS = "renown_tf_loadouts";

// What a game server reports (tf-loadout-schema.ts). An item's slot is TF2's
// weapon slot 0 to 4, or -1 for a wearable (a cosmetic, or a worn weapon such
// as the Gunboats). A newer plugin adds the item's loadout position.

type ReportItem = TfLoadoutReport["items"][number];

/** TF2's weapon slots as loadout positions. The Spy's revolver sits in weapon
 * slot 0 but is his secondary; his sapper is the building slot. */
const WEAPON_POSITIONS: Readonly<
	Record<"engineer" | "other" | "spy", readonly TfPosition[]>
> = {
	engineer: ["primary", "secondary", "melee", "pda", "pda2"],
	other: ["primary", "secondary", "melee"],
	spy: ["secondary", "building", "melee", "pda", "pda2"],
};

/** Weapons TF2 equips as wearables, so they have no weapon slot: per
 * definition index (variants too, as the Festive Targe), the position each
 * class wears it in. From TF2's item schema (tf2-weapons.generated.ts): every
 * weapon whose item class is a wearable (tf_wearable, _demoshield,
 * _razorback), so a new one needs no list kept here. */
export const WORN_WEAPONS: ReadonlyMap<
	number,
	Readonly<Partial<Record<TfClassId, TfPosition>>>
> = new Map(
	WEAPONS.filter((weapon) =>
		weapon.itemClass.startsWith("tf_wearable")
	).flatMap((weapon) =>
		[weapon.defindex, ...weapon.variants].map(
			(defindex) => [defindex, weapon.classSlots] as const
		)
	)
);

/** The item as worn at a position, with every detail the report carries. */
function wornItem(
	{ position: _reported, slot: _slot, ...details }: ReportItem,
	position: TfPosition
): TfWornItem {
	return { ...details, position };
}

/**
 * A game server's report as the loadout of that class, one item per
 * position. A reported position is used as given; TF2 lets a cosmetic sit in
 * any of the three cosmetic positions, so one whose position is taken moves
 * to a free one. An item without a position is placed by its slot.
 */
export function gameClassLoadout(report: TfLoadoutReport): TfWornItem[] {
	const positions =
		WEAPON_POSITIONS[
			report.classId === "engineer" || report.classId === "spy"
				? report.classId
				: "other"
		];
	const list: TfWornItem[] = [];
	const isFree = (position: TfPosition) =>
		!list.some((worn) => worn.position === position);
	const freeCosmetic = () => TF_COSMETIC_POSITIONS.find(isFree);
	const moved: ReportItem[] = [];
	for (const item of report.items) {
		const position =
			item.position ??
			(item.slot >= 0
				? positions[item.slot]
				: (WORN_WEAPONS.get(item.defindex)?.[report.classId] ??
					freeCosmetic()));
		if (position && isFree(position)) {
			list.push(wornItem(item, position));
		} else if (position && TF_COSMETIC_POSITIONS.includes(position)) {
			moved.push(item);
		}
	}
	for (const item of moved) {
		const position = freeCosmetic();
		if (position) {
			list.push(wornItem(item, position));
		}
	}
	return sortByPosition(list);
}

// The last run's upgrades, in the shape the site reads (`lastRun`).

export const UPGRADE_SLOTS = [
	"primary",
	"secondary",
	"melee",
	"pda",
	"pda2",
	"building",
] as const;

export interface UpgradeBuy {
	id: string;
	level: number;
}

export interface ClassLastRun {
	at: string;
	player: UpgradeBuy[];
	weapons: Partial<Record<(typeof UPGRADE_SLOTS)[number], UpgradeBuy[]>>;
}

export type LastRun = Partial<Record<TfClassId, ClassLastRun>>;

export interface UpgradesReport {
	classId: TfClassId;
	player: readonly UpgradeBuy[];
	weapons: Partial<
		Record<(typeof UPGRADE_SLOTS)[number], readonly UpgradeBuy[]>
	>;
}

interface StoredClassLoadout {
	at: Date;
	items: TfWornItem[];
}

interface StoredClassRun {
	at: Date;
	player: UpgradeBuy[];
	weapons: ClassLastRun["weapons"];
}

/** The last good Steam read: what each class wears, or a private backpack. */
export interface StoredSteamCopy {
	classes: TfLoadout["classes"];
	private: boolean;
	readAt: Date;
	/** Catalog items of the taunts in the backpack (taunt-store.ts). A copy
	 * from before they were kept has none until the next read. */
	taunts?: string[];
}

/** When Steam was asked for this merc, for the rules of steam-loadout-cache.ts. */
export interface SteamReads {
	/** The last call, whatever its answer: the Refresh cooldown. */
	askedAt?: Date;
	/** The last call made because the merc joined a game server. */
	joinAt?: Date;
	/** Refresh calls on `refreshDay` (UTC, YYYY-MM-DD). */
	refreshCount?: number;
	refreshDay?: string;
	/** The sign-in session that last had its call. */
	signIn?: string;
}

export interface StoredTfLoadout {
	_id: string;
	game?: Partial<Record<TfClassId, StoredClassLoadout>>;
	lastRun?: Partial<Record<TfClassId, StoredClassRun>>;
	steam?: StoredSteamCopy;
	steamReads?: SteamReads;
}

/**
 * Keeps what a game server saw the merc wear on one class. An older report
 * than the one kept changes nothing.
 */
export async function recordGameLoadout(
	db: Db,
	steamId: string,
	report: TfLoadoutReport,
	at: Date
): Promise<void> {
	const loadouts = db.collection<StoredTfLoadout>(TF_LOADOUTS);
	const known = await loadouts.findOne({ _id: steamId });
	const before = known?.game?.[report.classId]?.at;
	if (before instanceof Date && before.getTime() >= at.getTime()) {
		return;
	}
	const items = gameClassLoadout(report);
	await loadouts.updateOne(
		{ _id: steamId },
		{ $set: { [`game.${report.classId}`]: { at, items } } },
		{ upsert: true }
	);
}

/** Keeps the upgrades a merc ended a run with, on that class. */
export async function recordLastRun(
	db: Db,
	steamId: string,
	report: UpgradesReport,
	at: Date
): Promise<void> {
	const weapons: ClassLastRun["weapons"] = {};
	for (const slot of UPGRADE_SLOTS) {
		const buys = report.weapons[slot];
		if (buys && buys.length > 0) {
			weapons[slot] = buys.map(({ id, level }) => ({ id, level }));
		}
	}
	const player = report.player.map(({ id, level }) => ({ id, level }));
	await db
		.collection<StoredTfLoadout>(TF_LOADOUTS)
		.updateOne(
			{ _id: steamId },
			{ $set: { [`lastRun.${report.classId}`]: { at, player, weapons } } },
			{ upsert: true }
		);
}

/** Everything kept about a merc's loadout. */
export interface LoadoutRecord {
	/** What the game servers saw, per class. */
	game: Partial<Record<TfClassId, StoredClassLoadout>>;
	lastRun: LastRun;
	reads: SteamReads;
	steam: StoredSteamCopy | null;
}

function steamCopy(value: unknown): StoredSteamCopy | null {
	const copy = value as Partial<StoredSteamCopy> | undefined;
	if (
		!(
			copy &&
			copy.readAt instanceof Date &&
			copy.classes &&
			typeof copy.classes === "object"
		)
	) {
		return null;
	}
	return {
		classes: copy.classes,
		private: copy.private === true,
		readAt: copy.readAt,
		...(Array.isArray(copy.taunts) ? { taunts: copy.taunts } : {}),
	};
}

/** Reads what Renown keeps of a merc's loadout. */
export async function readLoadoutRecord(
	db: Db,
	steamId: string
): Promise<LoadoutRecord> {
	const stored = await db
		.collection<StoredTfLoadout>(TF_LOADOUTS)
		.findOne({ _id: steamId });
	const lastRun: LastRun = {};
	for (const [classId, run] of Object.entries(stored?.lastRun ?? {})) {
		if (run && run.at instanceof Date) {
			lastRun[classId as TfClassId] = {
				at: run.at.toISOString(),
				player: run.player ?? [],
				weapons: run.weapons ?? {},
			};
		}
	}
	const game: LoadoutRecord["game"] = {};
	for (const [classId, worn] of Object.entries(stored?.game ?? {})) {
		if (worn && worn.at instanceof Date && Array.isArray(worn.items)) {
			game[classId as TfClassId] = worn;
		}
	}
	return {
		game,
		lastRun,
		reads: stored?.steamReads ?? {},
		steam: steamCopy(stored?.steam),
	};
}

/** The loadout answer: a TfLoadout with where it came from and how old it
 * is (`asOf`, the newest of the reads it shows). */
export type LoadoutAnswer = TfLoadout & {
	asOf: string;
	lastRun: LastRun;
	/** With a public backpack: the classes shown as a game server saw them
	 * after the last Steam read, and when. Left out when there are none. */
	seenInGame?: Partial<Record<TfClassId, string>>;
	source: "game" | "steam";
};

/** No loadout to show: the merc wears stock. */
function stock(at: number, lastRun: LastRun): LoadoutAnswer {
	const time = new Date(at).toISOString();
	return {
		asOf: time,
		classes: {},
		fetchedAt: time,
		lastRun,
		private: true,
		source: "steam",
	};
}

/**
 * What a viewer is shown. A public backpack is shown to anyone, each class
 * replaced by a newer game report. A private one (or none, on an API with no
 * Steam key) shows the merc their game reports and others stock. Null when
 * there is nothing to show: no Steam copy and Steam did not answer.
 */
export function loadoutAnswer(
	record: LoadoutRecord,
	viewer: { now: number; own: boolean; steamOff: boolean }
): LoadoutAnswer | null {
	const { game, steam } = record;
	const lastRun = viewer.own || steam?.private === false ? record.lastRun : {};
	if (steam && !steam.private) {
		const read = steam.readAt.getTime();
		const classes: TfLoadout["classes"] = { ...steam.classes };
		const seenInGame: NonNullable<LoadoutAnswer["seenInGame"]> = {};
		let newest = read;
		for (const [classId, worn] of Object.entries(game)) {
			if (worn && worn.at.getTime() > read) {
				classes[classId as TfClassId] = withSteamPaint(
					worn.items,
					classId as TfClassId,
					steam.classes
				);
				seenInGame[classId as TfClassId] = worn.at.toISOString();
				newest = Math.max(newest, worn.at.getTime());
			}
		}
		return {
			asOf: new Date(newest).toISOString(),
			classes,
			fetchedAt: steam.readAt.toISOString(),
			lastRun,
			private: false,
			...(newest > read ? { seenInGame } : {}),
			source: "steam",
		};
	}
	const reported = Object.entries(game);
	if (viewer.own && reported.length > 0) {
		const classes: TfLoadout["classes"] = {};
		let newest = 0;
		for (const [classId, worn] of reported) {
			if (worn) {
				classes[classId as TfClassId] = worn.items;
				newest = Math.max(newest, worn.at.getTime());
			}
		}
		const time = new Date(newest).toISOString();
		return {
			asOf: time,
			classes,
			fetchedAt: time,
			lastRun,
			private: false,
			source: "game",
		};
	}
	if (steam) {
		return stock(steam.readAt.getTime(), lastRun);
	}
	return viewer.steamOff ? stock(viewer.now, lastRun) : null;
}

/** Whether Renown knows this Steam ID: a linked account or a game server
 * report. Steam is asked for no one else. */
export async function isKnownMerc(db: Db, steamId: string): Promise<boolean> {
	const [account, progress] = await Promise.all([
		db
			.collection("account")
			.findOne({ accountId: steamId, providerId: "steam" }),
		db
			.collection("renown_server_progress")
			.findOne({ steamId }, { projection: { _id: 1 } }),
	]);
	return Boolean(account || progress);
}
