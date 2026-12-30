import type { Db } from "mongodb";

// The public Steam name and picture of the mercs on the public boards, so a
// restart does not make each board wait for Steam (steam-friends.ts).
//
// - `renown_steam_names` keeps one document per merc, keyed by Steam id: the
//   name, the picture address and when Steam said so. All three are public on
//   every board. No status, no friend and nothing else of the profile.
// - A document goes by itself after STEAM_NAME_KEEP_MS (read-indexes.ts), the
//   time after which no board shows the name anyway.

export const STEAM_NAMES = "renown_steam_names";
/** A name this old is not shown any more, and not kept. */
export const STEAM_NAME_KEEP_MS = 21_600_000;
/** A name that did not change is written again after this long. */
const WRITE_AGAIN_MS = 3_600_000;
/** Above this many remembered writes the memory starts again. */
const MEMORY = 5000;

export interface StoredSteamName {
	/** The Steam id. */
	_id: string;
	/** When Steam gave this name. */
	at: Date;
	image: string | null;
	name: string;
}

export interface SteamNameStore {
	/** The kept names of these mercs that Steam gave after `since`. */
	read(steamIds: readonly string[], since: Date): Promise<StoredSteamName[]>;
	save(names: readonly StoredSteamName[]): Promise<void>;
}

export function steamNameStore(db: Pick<Db, "collection">): SteamNameStore {
	const collection = () => db.collection<StoredSteamName>(STEAM_NAMES);
	const written = new Map<string, StoredSteamName>();
	const isNews = (name: StoredSteamName) => {
		const last = written.get(name._id);
		if (last?.name !== name.name || last.image !== name.image) {
			return true;
		}
		const age = name.at.getTime() - last.at.getTime();
		return age < 0 || age >= WRITE_AGAIN_MS;
	};
	return {
		read: async (steamIds, since) =>
			await collection()
				.find({ _id: { $in: [...steamIds] }, at: { $gt: since } })
				.limit(steamIds.length)
				.toArray(),
		save: async (names) => {
			const news = names.filter(isNews);
			if (news.length === 0) {
				return;
			}
			await collection().bulkWrite(
				news.map(({ _id, at, image, name }) => ({
					updateOne: {
						filter: { _id },
						update: { $set: { at, image, name } },
						upsert: true,
					},
				})),
				{ ordered: false }
			);
			if (written.size > MEMORY) {
				written.clear();
			}
			for (const name of news) {
				written.set(name._id, name);
			}
		},
	};
}

/** Where the boards keep the names; nowhere until the server starts. */
let store: SteamNameStore | null = null;

export function setSteamNameStore(next: SteamNameStore | null): void {
	store = next;
}

/** Keeps the names Steam just gave. Nobody waits for it, and it never fails. */
export function keepSteamNames(names: readonly StoredSteamName[]): void {
	if (store && names.length > 0) {
		void store.save(names).catch(() => undefined);
	}
}

/** The kept names still young enough to show. A failed database has none. */
export async function readKeptSteamNames(
	steamIds: readonly string[],
	now: number
): Promise<StoredSteamName[]> {
	try {
		const since = new Date(now - STEAM_NAME_KEEP_MS);
		const names = (await store?.read(steamIds, since)) ?? [];
		return names.filter((name) => name.at.getTime() <= now);
	} catch {
		return [];
	}
}
