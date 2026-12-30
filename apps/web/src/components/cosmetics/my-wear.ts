// What the signed-in merc puts on: a slot, an Australium weapon, a sheen on
// one weapon and the words of a custom title. The wallet itself is
// my-cosmetics.ts. A pick shows at once. Several picks for one thing may be on
// their way together: the screen ends with what the API keeps, in whatever
// order it answers.

import { CUSTOM_TITLE_ID, unsoldBackground } from "@renown/game-data";

import { catalogItem } from "./catalog-store";
import type { Answer } from "./cosmetics-answer";
import { askCosmetics } from "./cosmetics-request";
import { parseMeUpdate } from "./parse-cosmetics";
import { record, text } from "./parse-loose";
import type { CosmeticSlot, CosmeticsMe } from "./types";

/** The wallet these picks are made in. */
export interface Wallet {
	/** Takes over an answer of the API, or asks again when it says nothing. */
	adopt: (answer: unknown) => void;
	me: () => Answer<CosmeticsMe>;
	patch: (change: (me: CosmeticsMe) => CosmeticsMe) => void;
	/** Another number once the merc has signed out. */
	session: () => number;
	/** No pick is on its way any more. `unsure` when the screen may differ from
	 * what the API keeps. */
	settled: (unsure: boolean) => void;
}

/** The picks for one thing that are on their way to the API. */
interface Writes<T> {
	/** What the API keeps there, as far as it has answered. */
	kept: T;
	keptBy: number;
	/** The newest pick. */
	last: number;
	pending: number;
	/** The newest pick was refused, so the screen shows what is kept. */
	refused: boolean;
}

interface Choice<T> {
	before: T;
	body: Record<string, unknown>;
	/** What the answer says of this one thing. It may be older than a pick for
	 * another one, so nothing else in it counts. */
	keptIn: (update: Partial<CosmeticsMe>) => T;
	path: string;
	show: (value: T) => void;
	to: T;
	/** Names the thing: "slot hat". */
	what: string;
}

const onTheirWay = new Map<string, Writes<unknown>>();
/** An answer got lost, or picks for one thing overlapped: the API may have
 * taken them in another order than they were made. */
let unsure = false;

export const picksOnTheirWay = (): boolean => onTheirWay.size > 0;

/** The merc signed out: a late answer changes nothing for the next one. */
export function forgetPicks(): void {
	onTheirWay.clear();
	unsure = false;
}

async function send<T>(wallet: Wallet, choice: Choice<T>): Promise<boolean> {
	const { before, body, keptIn, path, show, to, what } = choice;
	const asked = wallet.session();
	const writes = (onTheirWay.get(what) as Writes<T> | undefined) ?? {
		kept: before,
		keptBy: 0,
		last: 0,
		pending: 0,
		refused: false,
	};
	onTheirWay.set(what, writes);
	writes.last += 1;
	writes.pending += 1;
	writes.refused = false;
	const mine = writes.last;
	show(to);
	const reply = await askCosmetics(path, { body, method: "PUT" });
	const ok = reply?.ok === true;
	if (asked !== wallet.session()) {
		return ok;
	}
	writes.pending -= 1;
	if (writes.pending === 0) {
		onTheirWay.delete(what);
	}
	unsure ||= !reply || reply.status >= 500 || writes.last > 1;
	const latest = mine === writes.last;
	if (!ok) {
		writes.refused ||= latest;
	} else if (mine > writes.keptBy) {
		const update = parseMeUpdate(reply?.answer);
		writes.kept = update ? keptIn(update) : to;
		writes.keptBy = mine;
	}
	if (latest || writes.refused) {
		show(writes.kept);
	}
	if (!picksOnTheirWay()) {
		const ask = unsure;
		unsure = false;
		wallet.settled(ask);
	}
	return ok;
}

/** Puts an item in a slot, or with null empties it. */
export async function putInSlot(
	wallet: Wallet,
	kind: CosmeticSlot,
	itemId: string | null
): Promise<boolean> {
	const current = wallet.me();
	if (current.status !== "ready") {
		return false;
	}
	const to = itemId ?? undefined;
	const before = current.data.equipped[kind];
	if (to === before) {
		return true;
	}
	// A background that is never sold is no Catalog item: the API knows
	// whether this merc's cleared missions unlocked it.
	if (
		itemId !== null &&
		!current.data.owned.includes(itemId) &&
		!unsoldBackground(kind, itemId)
	) {
		const item = catalogItem(itemId);
		if (!item || item.source.kind !== "free") {
			return false;
		}
	}
	return await send<string | undefined>(wallet, {
		before,
		body: { itemId, kind },
		keptIn: ({ equipped }) => (equipped ? equipped[kind] : to),
		path: "/equip",
		show: (value) =>
			wallet.patch((me) => {
				const equipped = { ...me.equipped };
				if (value === undefined) {
					delete equipped[kind];
				} else {
					equipped[kind] = value;
				}
				if (kind === "title") {
					delete equipped.titleText;
					if (value === CUSTOM_TITLE_ID && me.titleText) {
						equipped.titleText = me.titleText;
					}
				}
				return { ...me, equipped };
			}),
		to,
		what: `slot ${kind}`,
	});
}

/** Puts an owned Australium weapon on, or takes it off. Each weapon is its
 * own switch: the others stay as they are. */
export async function switchWeapon(
	wallet: Wallet,
	itemId: string,
	worn: boolean
): Promise<boolean> {
	const current = wallet.me();
	if (current.status !== "ready" || !current.data.owned.includes(itemId)) {
		return false;
	}
	const before = !current.data.weaponsOff.includes(itemId);
	if (before === worn) {
		return true;
	}
	return await send<boolean>(wallet, {
		before,
		body: { itemId, worn },
		keptIn: ({ weaponsOff }) =>
			weaponsOff ? !weaponsOff.includes(itemId) : worn,
		path: "/weapon",
		show: (on) =>
			wallet.patch((me) => {
				const others = me.weaponsOff.filter((id) => id !== itemId);
				return { ...me, weaponsOff: on ? others : [...others, itemId] };
			}),
		to: worn,
		what: `weapon ${itemId}`,
	});
}

/** Puts an owned sheen on one weapon, or with null lets the weapon follow
 * the sheen slot again. Each weapon has its own pick. */
export async function putSheenOn(
	wallet: Wallet,
	weapon: string,
	itemId: string | null
): Promise<boolean> {
	const current = wallet.me();
	if (
		current.status !== "ready" ||
		(itemId !== null && !current.data.owned.includes(itemId))
	) {
		return false;
	}
	const before = current.data.weaponSheens[weapon] ?? null;
	if (before === itemId) {
		return true;
	}
	return await send<string | null>(wallet, {
		before,
		body: { itemId, weapon },
		keptIn: ({ weaponSheens }) =>
			weaponSheens ? (weaponSheens[weapon] ?? null) : itemId,
		path: "/weapon-sheen",
		show: (sheen) =>
			wallet.patch((me) => {
				const { [weapon]: _old, ...others } = me.weaponSheens;
				return {
					...me,
					weaponSheens:
						sheen === null ? others : { ...others, [weapon]: sheen },
				};
			}),
		to: itemId,
		what: `sheen ${weapon}`,
	});
}

/**
 * Saves the merc's own words for their custom title and puts it on. Null once
 * saved, else why not: only the API knows which words it prints, so this one
 * waits for the answer.
 */
export async function putTitleText(
	wallet: Wallet,
	words: string
): Promise<string | null> {
	const asked = wallet.session();
	const reply = await askCosmetics("/title-text", {
		body: { text: words },
		method: "PUT",
	});
	if (reply?.ok) {
		if (asked === wallet.session()) {
			// A title picked meanwhile may have come before these words, or after.
			unsure ||= onTheirWay.has("slot title");
			wallet.adopt(reply.answer);
		}
		return null;
	}
	return (
		text(record(reply?.answer)?.error) ??
		"That did not save. Try again in a moment."
	);
}
