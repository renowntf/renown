import {
	BIRTHDAY_CHANGE_DAYS,
	type Birthday,
	type BirthdayConfig,
	type BirthdayFriend,
	type BirthdayStatus,
	birthdayWeek,
	CAKE_SLICES,
	type CakeSlice,
	cleanCakeWrap,
	daysToBirthday,
	tfBirthdayParty,
} from "@renown/game-data";
import type { Db } from "mongodb";

export const BIRTHDAYS = "renown_birthdays";
export const BIRTHDAY_CAKE = "renown_birthday_cake";
export const XP_GRANTS = "renown_xp_grants";
export const REWARD_GRANTS = "renown_reward_grants";

export const DAY = 86_400_000;
/** Most XP grants one sync answer carries; the rest wait for the next sync. */
export const XP_GRANT_NEWS_MAX = 8;
/** Friends with a birthday on file shown at most. */
const FRIENDS_MAX = 100;
/** Steam ids asked about in one database query. */
const FRIEND_QUERY_MAX = 1000;

export interface StoredBirthday {
	_id: string;
	accountId: string | null;
	birthday: Birthday;
	boostUntil: Date | null;
	celebrated: number;
	name: string;
	openedAt: Date | null;
	/** The birthday year of the last crate opened: one crate per year. */
	openedYear: number | null;
	setAt: Date;
	show: boolean;
}

export interface StoredSlice {
	_id: string;
	at: Date;
	fromName: string;
	fromSteamId: string;
	toSteamId: string;
	/** When the birthday merc unwrapped it. Missing on a closed parcel, and
	 *  on a slice from before gift wrap. */
	unwrappedAt?: Date | null;
	/** The gift wrap the sender picked. Missing on a slice from before gift
	 *  wrap, which is already on the cake. */
	wrap?: string;
	year: number;
}

export interface StoredXpGrant {
	_id: string;
	createdAt: Date;
	/** The delivery it is out with, until the plugin says that it paid it
	 *  (xp-grant-delivery.ts); null or missing otherwise. */
	deliveryId?: string | null;
	label: string;
	paidAt: Date | null;
	paidBy: string | null;
	source: string;
	steamId: string;
	xp: number;
}

export interface StoredRewardGrant {
	_id: string;
	at: Date;
	/** Australium bars this grant adds to the balance, 0 for an item. */
	bars: number;
	itemId: string;
	kind: string;
	label: string;
	source: string;
	steamId: string;
}

/** An XP grant as a sync answer hands it to a game server. */
export interface XpGrantNews {
	label: string;
	xp: number;
}

/** What a sync answer tells the game server about a merc's birthday. */
export interface BirthdaySyncNews {
	/** When the double XP ends, in Unix seconds, or 0. */
	boostUntil: number;
	/** XP the game server pays now, each once. */
	grants: XpGrantNews[];
	/** The id of these grants, for a plugin that answers for it. */
	grantsId?: string;
	/** Gifts from Team Fortress's birthday party, named for chat. */
	partyGifts: string[];
	/** True on the merc's birthday week when they show their birthday, so the
	 *  server can say so to everybody. */
	week: boolean;
}

/** Admin settings for birthdays (config `birthdays`). */
export type BirthdaySettings = BirthdayConfig;

/** Names and pictures of Steam accounts, from Steam; missing ones fall back
 *  to the name the merc last used on Renown. */
export type FriendNamer = (
	steamIds: readonly string[]
) => Promise<ReadonlyMap<string, { image: string | null; name: string }>>;

export type BirthdayRefusal = { error: string; status: 400 | 404 | 409 };

export function validDate(value: unknown): Date | null {
	return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null;
}

export function iso(value: unknown): string | null {
	return validDate(value)?.toISOString() ?? null;
}

/** The start of the UTC day of `now`. */
export function utcDayStart(now: Date): Date {
	return new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
	);
}

/** Whether Team Fortress's party is on, by the admin setting and the date. */
export function tfPartyOn(settings: BirthdaySettings, now: Date): boolean {
	if (!settings.enabled || settings.tfParty === "off") {
		return false;
	}
	return settings.tfParty === "on" || tfBirthdayParty(now).active;
}

export async function readStored(
	db: Db,
	steamId: string
): Promise<StoredBirthday | null> {
	return (
		(await db
			.collection<StoredBirthday>(BIRTHDAYS)
			.findOne({ _id: steamId })) ?? null
	);
}

/** This birthday's slices for a merc, oldest first, eight at most. */
async function readCake(
	db: Db,
	steamId: string,
	year: number
): Promise<CakeSlice[]> {
	const slices = await db
		.collection<StoredSlice>(BIRTHDAY_CAKE)
		.find({ toSteamId: steamId, year })
		.sort({ at: 1 })
		.limit(CAKE_SLICES)
		.toArray();
	return slices.map((slice) => ({
		at: iso(slice.at) ?? new Date(0).toISOString(),
		fromName: slice.fromName,
		fromSteamId: slice.fromSteamId,
		unwrappedAt: iso(slice.unwrappedAt ?? null),
		wrap: cleanCakeWrap(slice.wrap),
	}));
}

/** Friends of the merc who are mercs with a birthday on file. */
async function readFriends(
	db: Db,
	steamId: string,
	friendIds: readonly string[],
	nameFriends: FriendNamer,
	now: Date
): Promise<BirthdayFriend[]> {
	if (friendIds.length === 0) {
		return [];
	}
	const stored = await db
		.collection<StoredBirthday>(BIRTHDAYS)
		.find({ _id: { $in: friendIds.slice(0, FRIEND_QUERY_MAX) } })
		.limit(FRIEND_QUERY_MAX)
		.toArray();
	const friends = stored
		.map((friend) => ({ friend, days: daysToBirthday(friend.birthday, now) }))
		.sort((left, right) => left.days - right.days)
		.slice(0, FRIENDS_MAX);
	const sentIds = friends.map(
		({ friend }) =>
			`${friend._id}:${birthdayWeek(friend.birthday, now).year}:${steamId}`
	);
	const [names, slices] = await Promise.all([
		nameFriends(friends.map(({ friend }) => friend._id)),
		db
			.collection<StoredSlice>(BIRTHDAY_CAKE)
			.find({ _id: { $in: sentIds } })
			.limit(sentIds.length)
			.toArray(),
	]);
	const sent = new Set(slices.map((slice) => slice._id));
	return friends.map(({ friend }, index) => {
		const summary = names.get(friend._id);
		return {
			avatar: summary?.image ?? null,
			birthday: friend.birthday,
			name: summary?.name ?? friend.name,
			sliceSent: sent.has(sentIds[index] ?? ""),
			steamId: friend._id,
		};
	});
}

/** `GET /api/renown/birthday` for the signed-in merc. */
export async function readBirthdayStatus(
	db: Db,
	steamId: string,
	friends: { ids: readonly string[]; name: FriendNamer },
	now: Date
): Promise<BirthdayStatus> {
	const [stored, friendList] = await Promise.all([
		readStored(db, steamId),
		readFriends(db, steamId, friends.ids, friends.name, now),
	]);
	if (!stored) {
		return {
			birthday: null,
			boostUntil: null,
			cake: [],
			celebrated: 0,
			changeableAt: null,
			friends: friendList,
			openedAt: null,
			show: false,
		};
	}
	const week = birthdayWeek(stored.birthday, now);
	const changeable = stored.setAt.getTime() + BIRTHDAY_CHANGE_DAYS * DAY;
	const boostUntil = validDate(stored.boostUntil);
	return {
		birthday: stored.birthday,
		boostUntil:
			boostUntil && boostUntil.getTime() > now.getTime()
				? boostUntil.toISOString()
				: null,
		cake: await readCake(db, steamId, week.year),
		celebrated: stored.celebrated,
		changeableAt:
			changeable > now.getTime() ? new Date(changeable).toISOString() : null,
		friends: friendList,
		// Only this birthday's opening counts; last year's crate is history.
		openedAt: stored.openedYear === week.year ? iso(stored.openedAt) : null,
		show: stored.show,
	};
}
