import {
	BIRTHDAY_CHANGE_DAYS,
	type Birthday,
	isBirthdayWeek,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";
import {
	BIRTHDAY_CAKE,
	type BirthdayRefusal,
	BIRTHDAYS,
	type BirthdaySettings,
	type BirthdaySyncNews,
	DAY,
	readStored,
	REWARD_GRANTS,
	type StoredBirthday,
	tfPartyOn,
	validDate,
	XP_GRANTS,
} from "./birthday-records";
import { strikePartyGifts } from "./birthday-gifts";
import { handOutXpGrants, type XpGrantReport } from "./xp-grant-delivery";
export {
	BIRTHDAY_CAKE,
	BIRTHDAYS,
	readBirthdayStatus,
	REWARD_GRANTS,
	tfPartyOn,
	XP_GRANT_NEWS_MAX,
	XP_GRANTS,
} from "./birthday-records";
export type {
	BirthdayRefusal,
	BirthdaySettings,
	BirthdaySyncNews,
	FriendNamer,
	StoredBirthday,
	StoredRewardGrant,
	StoredXpGrant,
	XpGrantNews,
} from "./birthday-records";
export {
	openBirthdayCrate,
	repairBirthdayCrate,
	sendCakeSlice,
	unwrapCakeSlice,
} from "./birthday-gifts";

// Birthdays: the merc's own day and Team Fortress's. The rules are in
// `@renown/game-data` (birthdays.ts), shared with the site.
//
// - `renown_birthdays` keeps one document per merc (keyed by Steam id): the
//   month and day (never the year), whether it is public, when it was set,
//   how many crates were opened and this year's boost.
// - `renown_birthday_cake` keeps one slice per friend and birthday, keyed
//   to:year:from, so a friend can send one slice a birthday.
// - `renown_xp_grants` is XP a merc earned on the site: cake slices, the
//   giver's thanks, a whole cake. It counts in their level at once
//   (site-xp.ts); the first game server that syncs the merc takes each grant
//   once into its own count (xp-grant-delivery.ts).
// - `renown_reward_grants` is what the merc now owns from a gift: a keepsake
//   (once, keyed steamId:itemId) or Australium bars (keyed by its source and
//   year). The cosmetics locker and the bar balance read it.
//
// Every gift is earned, never sold, and none touches combat.

/**
 * Sets the merc's birthday. The date can change once a year; showing or
 * hiding it can change any time.
 */
export async function saveBirthday(
	db: Db,
	merc: { accountId: string; name: string; steamId: string },
	input: { birthday: Birthday; show: boolean },
	now: Date
): Promise<BirthdayRefusal | null> {
	const collection = db.collection<StoredBirthday>(BIRTHDAYS);
	const stored = await readStored(db, merc.steamId);
	if (stored) {
		const same =
			stored.birthday.month === input.birthday.month &&
			stored.birthday.day === input.birthday.day;
		if (same) {
			await collection.updateOne(
				{ _id: merc.steamId },
				{ $set: { name: merc.name, show: input.show } }
			);
			return null;
		}
		if (stored.setAt.getTime() + BIRTHDAY_CHANGE_DAYS * DAY > now.getTime()) {
			return {
				error: "A birthday can be changed once a year",
				status: 409,
			};
		}
		// Only if nobody changed it in the meantime.
		const changed = await collection.updateOne(
			{ _id: merc.steamId, setAt: stored.setAt },
			{
				$set: {
					accountId: merc.accountId,
					birthday: input.birthday,
					name: merc.name,
					setAt: now,
					show: input.show,
				},
			}
		);
		return changed.matchedCount === 1
			? null
			: { error: "A birthday can be changed once a year", status: 409 };
	}
	const created = await insertOnce(collection, merc.steamId, {
		accountId: merc.accountId,
		birthday: input.birthday,
		boostUntil: null,
		celebrated: 0,
		name: merc.name,
		openedAt: null,
		openedYear: null,
		setAt: now,
		show: input.show,
	});
	return created
		? null
		: { error: "A birthday can be changed once a year", status: 409 };
}

/**
 * The birthday part of a sync answer. With `hold` nobody pays from it (a
 * merc's last sync on a server): the XP stays owed for their next sync. A
 * plugin with a `grantReport` says itself whether it holds.
 */
export async function birthdaySyncNews(
	db: Db,
	merc: {
		grantReport?: XpGrantReport | null;
		hold: boolean;
		playedMission: boolean;
		serverId: string;
		steamId: string;
	},
	settings: BirthdaySettings,
	now: Date
): Promise<BirthdaySyncNews> {
	const news: BirthdaySyncNews = {
		boostUntil: 0,
		grants: [],
		partyGifts: [],
		week: false,
	};
	if (settings.enabled) {
		const stored = await readStored(db, merc.steamId);
		const boost = validDate(stored?.boostUntil);
		if (boost && boost.getTime() > now.getTime()) {
			news.boostUntil = Math.floor(boost.getTime() / 1000);
		}
		if (merc.playedMission && tfPartyOn(settings, now)) {
			news.partyGifts = await strikePartyGifts(db, merc.steamId, now);
		}
		// The game server tells everybody, so only a shown birthday counts.
		news.week = stored?.show === true && isBirthdayWeek(stored.birthday, now);
	}
	// Grants already given go out even with birthdays switched off: the merc
	// earned them. They come last: a step that fails after them would take
	// them out of the answer.
	return { ...news, ...(await handOutXpGrants(db, merc, now)) };
}

/**
 * What the public player answer says about a birthday: the date and the
 * week, only when the merc chose to show it. Otherwise nothing, not even
 * the week, which would give the date away.
 */
export async function readPublicBirthday(
	db: Db,
	steamId: string,
	now: Date
): Promise<{ birthday: Birthday | null; birthdayToday: boolean }> {
	const stored = await readStored(db, steamId);
	if (!stored?.show) {
		return { birthday: null, birthdayToday: false };
	}
	return {
		birthday: stored.birthday,
		birthdayToday: isBirthdayWeek(stored.birthday, now),
	};
}

/** Indexes for the birthday reads, created in the background at start. */
export const ensureBirthdayIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await db
				.collection(BIRTHDAY_CAKE)
				.createIndex({ toSteamId: 1, year: 1, at: 1 });
			await db.collection(BIRTHDAY_CAKE).createIndex({ fromSteamId: 1, at: 1 });
			await db
				.collection(XP_GRANTS)
				.createIndex({ steamId: 1, paidAt: 1, createdAt: 1 });
			await db.collection(XP_GRANTS).createIndex({ steamId: 1, deliveryId: 1 });
			await db.collection(REWARD_GRANTS).createIndex({ steamId: 1 });
			return "";
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the birthday indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
