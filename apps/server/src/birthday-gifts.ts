import {
	BIRTHDAY_BARS,
	BIRTHDAY_BOOST_HOURS,
	type BirthdayGift,
	birthdayGifts,
	birthdayWeek,
	CAKE_GIVER_XP,
	CAKE_GIVES_PER_DAY,
	CAKE_SLICE_XP,
	CAKE_SLICES,
	CAKE_WHOLE_NAMEPLATE,
	CAKE_WHOLE_XP,
	type CakeWrap,
	DEFAULT_CAKE_WRAP,
	formatBars,
	giftState,
	isBirthdayWeek,
} from "@renown/game-data";
import type { Db } from "mongodb";
import {
	BIRTHDAY_CAKE,
	type BirthdayRefusal,
	BIRTHDAYS,
	iso,
	readStored,
	REWARD_GRANTS,
	type StoredBirthday,
	type StoredRewardGrant,
	type StoredSlice,
	type StoredXpGrant,
	utcDayStart,
	XP_GRANT_NEWS_MAX,
	XP_GRANTS,
	type XpGrantNews,
} from "./birthday-records";
import { insertOnce } from "./lib/mongo-once";

/** Owns an item once, from the first gift that gives it. True when new. */
async function grantItem(
	db: Db,
	steamId: string,
	gift: Pick<BirthdayGift, "id" | "kind" | "label">,
	source: string,
	now: Date
): Promise<boolean> {
	const result = await insertOnce(
		db.collection<StoredRewardGrant>(REWARD_GRANTS),
		`${steamId}:${gift.id}`,
		{
			at: now,
			bars: 0,
			itemId: gift.id,
			kind: gift.kind,
			label: gift.label,
			source,
			steamId,
		}
	);
	return result;
}

/** Australium bars in each of Team Fortress's party gifts. */
const TF_PARTY_BARS = 9;

/** Adds Australium bars once per key. True when new. */
async function grantBars(
	db: Db,
	steamId: string,
	key: string,
	bars: number,
	source: string,
	now: Date
): Promise<boolean> {
	const result = await insertOnce(
		db.collection<StoredRewardGrant>(REWARD_GRANTS),
		`${steamId}:${key}`,
		{
			at: now,
			bars,
			itemId: "australium-bars",
			kind: "bars",
			label: formatBars(bars),
			source,
			steamId,
		}
	);
	return result;
}

/** Grants a merc XP once per id. It counts in their level at once (site-xp.ts). */
async function grantXp(
	db: Db,
	grant: Pick<StoredXpGrant, "_id" | "label" | "source" | "steamId" | "xp">,
	now: Date
): Promise<boolean> {
	const result = await insertOnce(
		db.collection<StoredXpGrant>(XP_GRANTS),
		grant._id,
		{
			createdAt: now,
			label: grant.label,
			paidAt: null,
			paidBy: null,
			source: grant.source,
			steamId: grant.steamId,
			xp: grant.xp,
		}
	);
	return result;
}

/** Gives what is in one birthday's crate, but for the boost. Each gift has its
 *  own key, so a repeat adds only what is missing. */
async function giveCrateGifts(
	db: Db,
	steamId: string,
	gifts: readonly BirthdayGift[],
	year: number,
	now: Date
): Promise<void> {
	for (const gift of gifts) {
		if (gift.kind === "bars") {
			// The key keeps its name from before bars, so a crate opened then
			// is not paid twice.
			await grantBars(
				db,
				steamId,
				`birthday-metal:${year}`,
				BIRTHDAY_BARS,
				"birthday",
				now
			);
		} else if (gift.kind !== "boost") {
			await grantItem(db, steamId, gift, "birthday", now);
		}
	}
}

/**
 * Gives the gifts a merc's last opened crate still owes. A crate was once
 * marked open before its gifts were written (#658), so a press that broke off
 * lost them. The birthday keeps the year and the number of that crate, which
 * make the keys of its gifts, and a grant is never taken away: a key that is
 * not there was never paid. The boost is kept with the opening itself.
 */
export async function repairBirthdayCrate(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	const stored = await readStored(db, steamId);
	if (!stored?.openedAt || stored.openedYear === null) {
		return;
	}
	await giveCrateGifts(
		db,
		steamId,
		birthdayGifts(stored.celebrated),
		stored.openedYear,
		now
	);
}

/**
 * Opens this year's gift crate: the keepsake of this birthday with Renown,
 * the Australium bars and the 24 hour boost. Once per birthday, only on the
 * birthday week. The gifts are granted before the crate is marked open, so a
 * press that breaks off leaves a crate to open again.
 */
export async function openBirthdayCrate(
	db: Db,
	steamId: string,
	now: Date
): Promise<BirthdayRefusal | { gifts: readonly BirthdayGift[] }> {
	const stored = await readStored(db, steamId);
	if (!stored) {
		return { error: "No birthday on file", status: 409 };
	}
	const week = birthdayWeek(stored.birthday, now);
	const openedAt = stored.openedYear === week.year ? stored.openedAt : null;
	if (
		giftState({ birthday: stored.birthday, openedAt: iso(openedAt) }, now) !==
		"ready"
	) {
		return { error: "No crate to open", status: 409 };
	}
	const gifts = birthdayGifts(stored.celebrated + 1);
	await giveCrateGifts(db, steamId, gifts, week.year, now);
	const opened = await db
		.collection<StoredBirthday>(BIRTHDAYS)
		.findOneAndUpdate(
			{ _id: steamId, openedYear: { $ne: week.year } },
			{
				$inc: { celebrated: 1 },
				$set: {
					boostUntil: new Date(
						now.getTime() + BIRTHDAY_BOOST_HOURS * 3_600_000
					),
					openedAt: now,
					openedYear: week.year,
				},
			},
			{ returnDocument: "after" }
		);
	if (!opened) {
		return { error: "No crate to open", status: 409 };
	}
	return { gifts };
}

/** Pays for one slice, each part once: the XP of both mercs, and the whole
 *  cake's gifts when all its slices are there. True when any part was new. */
async function payCakeSlice(
	db: Db,
	from: { name: string; steamId: string },
	friend: { name: string; steamId: string },
	cake: { slices: number; year: number },
	now: Date
): Promise<boolean> {
	const id = `${friend.steamId}:${cake.year}:${from.steamId}`;
	const paid = [
		await grantXp(
			db,
			{
				_id: `cake:${id}`,
				label: `Cake from ${from.name}`,
				source: "birthday-cake",
				steamId: friend.steamId,
				xp: CAKE_SLICE_XP,
			},
			now
		),
		await grantXp(
			db,
			{
				_id: `cake-giver:${id}`,
				label: `Cake for ${friend.name}`,
				source: "birthday-cake-giver",
				steamId: from.steamId,
				xp: CAKE_GIVER_XP,
			},
			now
		),
	];
	if (cake.slices >= CAKE_SLICES) {
		paid.push(
			await grantXp(
				db,
				{
					_id: `cake-whole:${friend.steamId}:${cake.year}`,
					label: "A whole birthday cake",
					source: "birthday-cake-whole",
					steamId: friend.steamId,
					xp: CAKE_WHOLE_XP,
				},
				now
			),
			await grantItem(
				db,
				friend.steamId,
				CAKE_WHOLE_NAMEPLATE,
				"birthday-cake",
				now
			)
		);
	}
	return paid.includes(true);
}

/**
 * Sends a friend a slice of their birthday cake. The caller checks that
 * they are Steam friends. A slice that is there but was not paid in full,
 * because its request broke off, is paid when its sender presses again.
 */
export async function sendCakeSlice(
	db: Db,
	from: { name: string; steamId: string },
	toSteamId: string,
	now: Date,
	wrap: CakeWrap = DEFAULT_CAKE_WRAP
): Promise<BirthdayRefusal | null> {
	if (from.steamId === toSteamId) {
		return { error: "A merc cannot send cake to themselves", status: 409 };
	}
	const friend = await readStored(db, toSteamId);
	if (!(friend && isBirthdayWeek(friend.birthday, now))) {
		return { error: "It is not their birthday week", status: 409 };
	}
	const cake = db.collection<StoredSlice>(BIRTHDAY_CAKE);
	const year = birthdayWeek(friend.birthday, now).year;
	const id = `${toSteamId}:${year}:${from.steamId}`;
	let sent = false;
	if (!(await cake.findOne({ _id: id }))) {
		const sentToday = await cake.countDocuments({
			at: { $gte: utcDayStart(now) },
			fromSteamId: from.steamId,
		});
		if (sentToday >= CAKE_GIVES_PER_DAY) {
			return { error: "That is all the cake for today", status: 409 };
		}
		if ((await cake.countDocuments({ toSteamId, year })) >= CAKE_SLICES) {
			return { error: "Their cake is already whole", status: 409 };
		}
		sent = await insertOnce(cake, id, {
			at: now,
			fromName: from.name,
			fromSteamId: from.steamId,
			toSteamId,
			unwrappedAt: null,
			wrap,
			year,
		});
	}
	// Two friends sending the last slice at once: the later one is taken back.
	const slices = await cake
		.find({ toSteamId, year })
		.sort({ at: 1 })
		.limit(CAKE_SLICES + 4)
		.toArray();
	const place = slices.findIndex((slice) => slice._id === id);
	if (place >= CAKE_SLICES) {
		await cake.deleteOne({ _id: id });
		return { error: "Their cake is already whole", status: 409 };
	}
	const paid = await payCakeSlice(
		db,
		from,
		{ name: friend.name, steamId: toSteamId },
		{ slices: slices.length, year },
		now
	);
	return sent || paid
		? null
		: { error: "You already sent them a slice", status: 409 };
}

/** The birthday merc unwraps the slice one friend sent this birthday. The
 *  slice's XP counted when it was sent: unwrapping pays nothing more. */
export async function unwrapCakeSlice(
	db: Db,
	steamId: string,
	fromSteamId: string,
	now: Date
): Promise<BirthdayRefusal | null> {
	const stored = await readStored(db, steamId);
	if (!stored) {
		return { error: "There is no birthday on file", status: 409 };
	}
	const year = birthdayWeek(stored.birthday, now).year;
	const cake = db.collection<StoredSlice>(BIRTHDAY_CAKE);
	const id = `${steamId}:${year}:${fromSteamId}`;
	const slice = await cake.findOne({ _id: id });
	if (!slice) {
		return { error: "They have not sent you a slice", status: 404 };
	}
	// Unwrapping twice is fine: the first time stands.
	if (slice.wrap && !slice.unwrappedAt) {
		await cake.updateOne({ _id: id }, { $set: { unwrappedAt: now } });
	}
	return null;
}

/** Hands an older plugin this merc's XP from the site to add to its own count,
 *  each grant once (site-xp.ts keeps the level right meanwhile). Another gets
 *  it with an id to answer for (xp-grant-delivery.ts). */
export async function claimXpGrants(
	db: Db,
	merc: { serverId: string; steamId: string },
	now: Date
): Promise<XpGrantNews[]> {
	const collection = db.collection<StoredXpGrant>(XP_GRANTS);
	const owed = await collection
		.find({ paidAt: null, steamId: merc.steamId })
		.sort({ createdAt: 1 })
		.limit(XP_GRANT_NEWS_MAX)
		.toArray();
	const news: XpGrantNews[] = [];
	for (const grant of owed) {
		const claimed = await collection.updateOne(
			{ _id: grant._id, paidAt: null },
			{ $set: { paidAt: now, paidBy: merc.serverId } }
		);
		if (claimed.modifiedCount === 1) {
			news.push({ label: grant.label, xp: grant.xp });
		}
	}
	return news;
}

/**
 * Team Fortress's party gifts, once a year for a merc who played a mission
 * during it: 9 Australium bars, and a Party Hat or 9 more bars if they
 * own one. Every part is tried each time, so a sync that broke off halfway is
 * completed by the next one. The grant keys keep their names from before
 * bars, so a year already paid is not paid twice.
 */
export async function strikePartyGifts(
	db: Db,
	steamId: string,
	now: Date
): Promise<string[]> {
	const year = now.getUTCFullYear();
	const partyBars = (key: string) =>
		grantBars(db, steamId, key, TF_PARTY_BARS, "tf-birthday", now);
	const bars = await partyBars(`tf-birthday-metal:${year}`);
	const hat = await grantItem(
		db,
		steamId,
		{ id: "hat-party-hat", kind: "avatar_hat", label: "Party Hat" },
		"tf-birthday",
		now
	);
	if (hat) {
		return ["Party Hat", formatBars(TF_PARTY_BARS)];
	}
	const owned = await db
		.collection<StoredRewardGrant>(REWARD_GRANTS)
		.findOne({ _id: `${steamId}:hat-party-hat` });
	// The hat this party gave is not one they owned before it.
	if (owned?.source === "tf-birthday" && owned.at.getUTCFullYear() === year) {
		return bars ? [formatBars(TF_PARTY_BARS)] : [];
	}
	const more = await partyBars(`tf-birthday-hat-metal:${year}`);
	return bars || more ? [formatBars(2 * TF_PARTY_BARS)] : [];
}
