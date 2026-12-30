import { randomBytes } from "node:crypto";
import type {
	AchievementStrike,
	CollectorStrike,
	MasteryStrike,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { ACHIEVEMENT_COINS } from "./achievement-store";
import { CLASS_CLEARS } from "./class-clear-store";
import { COLLECTOR_MILESTONES_COLLECTION } from "./collector-store";
import { CONTRACT_PAYOUTS, type ContractPayout } from "./contract-payout-store";
import type { LevelNews } from "./levels-store";
import type { RewardTaker } from "./lib/mongo-once";
import { CLASS_MASTERY_RANKS } from "./mastery-store";
import { PAYOUT_DELIVERIES } from "./payout-delivery-model";
import type { RecruitPayout } from "./recruit-drive";
import { RECRUIT_PAYOUTS } from "./recruit-drive-model";
import { idsOfServer } from "./renamed-servers";
import { ROTATION_CLEARS } from "./rotation-clear-store";
import { SERVICE_BADGES, type ServiceBadgeNews } from "./service-store";
import { TOKEN_GRANTS, type TokenGrantNews } from "./token-grants-model";

// A sync answer's payouts arrive exactly once, also when the answer is lost.
//
// `renown_payout_deliveries` holds one document per answer that paid
// something, by the `payoutId` in that answer. The plugin keeps the ids it
// paid next to the merc's XP and sends them with every sync. Until an id
// comes back, the same game server gets the same payouts again under the same
// id, which the plugin pays once, and nothing new is handed out to it.
//
// The plugin's last sync of a merc (they leave, the map ends) says that it
// pays no later answer. What it has not paid by then is anybody's: the merc's
// next sync, from any game server, gets it.
//
// Every payout row says which delivery and step it went with. The rows of a
// delivery that was cut short, or of a step that failed after it marked some,
// are put back, so a later delivery has them.
//
// An older plugin sends no ids: its payouts are handed out once, as before.
//
// Tokens go only to a plugin that says it can pay them. An answer with one in
// it waits for such a plugin: any other would skip the token and still answer
// for the payout.

/** Where each step of a sync that hands out payouts keeps its rows. */
const PAYOUT_ROWS = {
	achievements: ACHIEVEMENT_COINS,
	classClears: CLASS_CLEARS,
	collector: COLLECTOR_MILESTONES_COLLECTION,
	contracts: CONTRACT_PAYOUTS,
	mastery: CLASS_MASTERY_RANKS,
	recruitDrive: RECRUIT_PAYOUTS,
	rotation: CONTRACT_PAYOUTS,
	rotationClears: ROTATION_CLEARS,
	serviceBadges: SERVICE_BADGES,
	tokenGrants: TOKEN_GRANTS,
} as const;

export type PayoutStep = keyof typeof PAYOUT_ROWS;

const PAYOUT_STEPS = Object.keys(PAYOUT_ROWS) as PayoutStep[];

/** A delivery with no payouts yet after this long was cut short. */
const CUT_SHORT_MS = 120_000;

const PAYOUT_ID = /^[0-9a-f]{12}$/;

/** The part of a sync answer that a game server pays or says once. */
export interface SyncPayouts {
	achievements: AchievementStrike[];
	collector: CollectorStrike[];
	contractXp: ContractPayout[];
	levels: LevelNews[];
	mastery: MasteryStrike[];
	recruitDrive: RecruitPayout | null;
	serviceBadges: ServiceBadgeNews[];
	tokenGrants: TokenGrantNews[];
}

interface StoredPayoutDelivery {
	/** The payout id. */
	_id: string;
	/** Null until every step has run. */
	answer: SyncPayouts | null;
	/** Cut short: it gets no answer any more and its rows are put back. */
	cut?: boolean;
	/** The steps that failed: their rows are not in the answer. */
	failed: PayoutStep[];
	/** The game server that pays it, or null for the merc's next one. */
	serverId: string | null;
	startedAt: Date;
	steamId: string;
}

/** What a plugin says about its payouts with a sync. */
export interface PayoutReport {
	/** It pays nothing for this merc from later answers. */
	hold: boolean;
	/** The payout ids it has paid. */
	paid: string[];
	/** It can pay tokens (`tokenGrants`). */
	tokens: boolean;
}

/** What a sync may hand out. */
export interface PayoutHand {
	/** The delivery its payouts go with, or null. */
	deliveryId: string | null;
	/** Nothing new is handed out by this sync. */
	hold: boolean;
	/** Payouts of an earlier answer, sent again. */
	resend: SentPayouts | null;
	/** The plugin can pay tokens. */
	tokens: boolean;
}

export interface SentPayouts {
	payoutId: string | null;
	payouts: SyncPayouts;
}

/** The hand of a sync whose deliveries could not be read. */
export const EMPTY_HAND: PayoutHand = {
	deliveryId: null,
	hold: true,
	resend: null,
	tokens: false,
};

export function noPayouts(): SyncPayouts {
	return {
		achievements: [],
		collector: [],
		contractXp: [],
		levels: [],
		mastery: [],
		recruitDrive: null,
		serviceBadges: [],
		tokenGrants: [],
	};
}

/**
 * The plugin's payout headers. They are headers because an API from before
 * them refuses a sync with a field it does not know. Null for a plugin that
 * sends none.
 */
export function payoutReport(
	paid: string | undefined,
	hold: string | undefined,
	tokens: string | undefined
): PayoutReport | null {
	if (paid === undefined) {
		return null;
	}
	return {
		hold: hold === "1",
		paid: paid
			.split(",")
			.map((id) => id.trim())
			.filter((id) => PAYOUT_ID.test(id))
			.slice(0, 16),
		tokens: tokens === "1",
	};
}

/** The merc as one step hands its payouts out. */
export function payoutTaker(
	merc: { serverId: string; steamId: string },
	hand: PayoutHand,
	step: PayoutStep
): RewardTaker {
	return {
		...(hand.deliveryId ? { deliveryId: `${hand.deliveryId}:${step}` } : {}),
		hold: hand.hold,
		serverId: merc.serverId,
		steamId: merc.steamId,
	};
}

/** Puts the rows of these steps of a delivery back. Safe to run again. */
async function putBack(
	db: Db,
	delivery: StoredPayoutDelivery,
	steps: readonly PayoutStep[]
): Promise<void> {
	for (const step of steps) {
		const rows = db.collection<{ _id: string; deliveryId?: string | null }>(
			PAYOUT_ROWS[step]
		);
		const deliveryId = `${delivery._id}:${step}`;
		const taken = await rows
			.find({ deliveryId, steamId: delivery.steamId })
			.toArray();
		for (const row of taken) {
			await rows.updateOne(
				{ _id: row._id, deliveryId },
				{ $set: { announcedAt: null, announcedBy: null, deliveryId: null } }
			);
		}
	}
}

/** An answer to send again, when it is for this game server: it was before, or
 *  it is anybody's. Null when it stays where it is. */
async function sendAgain(
	db: Db,
	delivery: StoredPayoutDelivery,
	kept: SyncPayouts,
	serverId: string,
	report: PayoutReport | null
): Promise<SentPayouts | null> {
	const { _id } = delivery;
	// An answer kept by an older API has no list of tokens.
	const answer: SyncPayouts = { ...noPayouts(), ...kept };
	if (answer.tokenGrants.length > 0 && !report?.tokens) {
		return null;
	}
	const deliveries = db.collection<StoredPayoutDelivery>(PAYOUT_DELIVERIES);
	if (report && idsOfServer(serverId).includes(delivery.serverId ?? "")) {
		return { payoutId: _id, payouts: answer };
	}
	const claimed = await deliveries.updateOne(
		{ _id, serverId: null },
		{ $set: { serverId } }
	);
	if (claimed.modifiedCount !== 1) {
		return null;
	}
	if (report) {
		return { payoutId: _id, payouts: answer };
	}
	// An older plugin pays it now and never answers for it.
	await finish(db, delivery);
	return { payoutId: null, payouts: answer };
}

/** Ends a paid delivery. The rows of its failed steps were in no answer. */
async function finish(db: Db, delivery: StoredPayoutDelivery): Promise<void> {
	await putBack(db, delivery, delivery.failed);
	await db
		.collection<StoredPayoutDelivery>(PAYOUT_DELIVERIES)
		.deleteOne({ _id: delivery._id });
}

/**
 * Settles what the merc's earlier deliveries came to, and says what this sync
 * may hand out: an earlier answer again, a new delivery, or nothing.
 */
export async function openPayouts(
	db: Db,
	merc: { serverId: string; steamId: string },
	report: PayoutReport | null,
	now: Date
): Promise<PayoutHand> {
	const { serverId, steamId } = merc;
	const tokens = report?.tokens === true;
	const deliveries = db.collection<StoredPayoutDelivery>(PAYOUT_DELIVERIES);
	const open = await deliveries
		.find({ steamId })
		.sort({ startedAt: 1 })
		.toArray();
	const cutShort = now.getTime() - CUT_SHORT_MS;
	let resend: SentPayouts | null = null;
	for (const delivery of open) {
		const { _id, answer, startedAt } = delivery;
		if (answer && report?.paid.includes(_id)) {
			await finish(db, delivery);
		} else if (!answer && startedAt.getTime() < cutShort) {
			await dropCutShort(db, delivery);
		} else if (report?.hold) {
			await deliveries.updateOne(
				{ _id, serverId: { $in: idsOfServer(serverId) } },
				{ $set: { serverId: null } }
			);
		} else if (answer && !resend) {
			resend = await sendAgain(db, delivery, answer, serverId, report);
		}
	}
	if (resend) {
		return { deliveryId: null, hold: true, resend, tokens };
	}
	if (!report || report.hold) {
		return { deliveryId: null, hold: report?.hold === true, resend, tokens };
	}
	const _id = randomBytes(6).toString("hex");
	await deliveries.insertOne({
		_id,
		answer: null,
		failed: [],
		serverId,
		startedAt: now,
		steamId,
	});
	return { deliveryId: _id, hold: false, resend, tokens };
}

/** Puts back what a sync that never answered had handed out. The mark comes
 *  first, so a very slow sync cannot save an answer any more. */
async function dropCutShort(
	db: Db,
	delivery: StoredPayoutDelivery
): Promise<void> {
	const deliveries = db.collection<StoredPayoutDelivery>(PAYOUT_DELIVERIES);
	const cut = await deliveries.updateOne(
		{ _id: delivery._id, answer: null },
		{ $set: { cut: true } }
	);
	if (cut.matchedCount === 1) {
		await putBack(db, delivery, PAYOUT_STEPS);
		await deliveries.deleteOne({ _id: delivery._id });
	}
}

/**
 * Keeps what this sync hands out until the plugin says it is paid, then
 * answers it. It throws when it cannot be kept: nothing may be paid then, and
 * a later sync puts the rows back.
 */
export async function sendPayouts(
	db: Db,
	hand: PayoutHand,
	payouts: SyncPayouts,
	missed: readonly string[]
): Promise<SentPayouts> {
	if (hand.resend) {
		return hand.resend;
	}
	if (!hand.deliveryId) {
		return { payoutId: null, payouts };
	}
	const deliveries = db.collection<StoredPayoutDelivery>(PAYOUT_DELIVERIES);
	const failed = PAYOUT_STEPS.filter((step) => missed.includes(step));
	const { recruitDrive, ...lists } = payouts;
	const empty =
		!recruitDrive && Object.values(lists).every((list) => list.length === 0);
	if (empty && failed.length === 0) {
		await deliveries.deleteOne({ _id: hand.deliveryId });
		return { payoutId: null, payouts };
	}
	const kept = await deliveries.updateOne(
		{ _id: hand.deliveryId, answer: null, cut: { $ne: true } },
		{ $set: { answer: payouts, failed } }
	);
	if (kept.modifiedCount !== 1) {
		throw new Error("The delivery was cut short");
	}
	return { payoutId: hand.deliveryId, payouts };
}
