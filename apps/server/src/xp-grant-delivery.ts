import { randomBytes } from "node:crypto";
import type { Db } from "mongodb";

import { claimXpGrants } from "./birthday-gifts";
import {
	type StoredXpGrant,
	XP_GRANT_NEWS_MAX,
	XP_GRANTS,
	type XpGrantNews,
} from "./birthday-records";
import { paidIds, XP_DELIVERIES } from "./payout-delivery-model";
import { idsOfServer } from "./renamed-servers";

// XP owed from the site (`birthday.grants` of a sync answer) arrives exactly
// once, also when the answer is lost (#784). It works as payout-delivery.ts
// does, with ids of its own.
//
// `renown_xp_deliveries` holds one document per answer that paid such XP, by
// the `grantsId` in that answer. The plugin keeps the ids it paid next to the
// merc's XP and sends them with every sync (`X-Renown-Xp-Grants`). Until an id
// comes back, the same game server gets the same grants again under the same
// id, which the plugin pays once, and nothing new is handed out to it. After
// the plugin's last sync of a merc (they leave, the map ends) the merc's next
// sync gets them, from any game server.
//
// The document is written before any grant is marked, with the grants it is
// for: a sync that is cut short is finished by the next one. A marked grant
// has `paidAt` as it always had, so an API from before the ids, which can run
// next to this one during a release, never hands it out as well.
//
// A plugin that does not send the header can not know a delivery again: it
// gets its XP once, as before.

interface DeliveredGrant extends XpGrantNews {
	id: string;
}

interface StoredXpDelivery {
	/** The grants id. */
	_id: string;
	/** Taken back: it is sent to nobody and its grants are put back. */
	cut?: boolean;
	/** The grants it was made for. */
	grantIds: string[];
	/** What the answer holds, or null until every grant is marked. It never
	 *  changes after that: the plugin knows only the id again. */
	grants: DeliveredGrant[] | null;
	/** The game server that pays it, or null for the merc's next one. */
	serverId: string | null;
	startedAt: Date;
	steamId: string;
}

/** What a plugin says about owed XP with a sync. */
export interface XpGrantReport {
	/** It pays nothing for this merc from later answers. */
	hold: boolean;
	/** The grants ids it has paid. */
	paid: string[];
}

interface Merc {
	serverId: string;
	steamId: string;
}

/** The plugin's headers, or null for a plugin that does not know the ids. */
export function xpGrantReport(
	paid: string | undefined,
	hold: string | undefined
): XpGrantReport | null {
	return paid === undefined
		? null
		: { hold: hold === "1", paid: paidIds(paid) };
}

/** Owes the grants of a delivery again. Safe to run again. */
async function putBack(
	db: Db,
	steamId: string,
	deliveryId: string
): Promise<void> {
	const rows = db.collection<StoredXpGrant>(XP_GRANTS);
	const marked = await rows.find({ deliveryId, steamId }).toArray();
	for (const { _id } of marked) {
		await rows.updateOne(
			{ _id, deliveryId },
			{ $set: { deliveryId: null, paidAt: null, paidBy: null } }
		);
	}
}

/**
 * Settles the deliveries the plugin says it paid. The report that says so
 * holds their XP, so they count as taken right before it (site-xp.ts). It
 * throws when it cannot: that report may not be kept then. Safe to run again.
 */
export async function settleXpGrants(
	db: Db,
	{ serverId, steamId }: Merc,
	report: XpGrantReport | null,
	now: Date
): Promise<void> {
	if (!report || report.paid.length === 0) {
		return;
	}
	const rows = db.collection<StoredXpGrant>(XP_GRANTS);
	const deliveries = db.collection<StoredXpDelivery>(XP_DELIVERIES);
	const paid = await deliveries
		.find({ _id: { $in: report.paid }, steamId })
		.toArray();
	const paidAt = new Date(now.getTime() - 1);
	for (const { _id, grants } of paid) {
		if (!grants) {
			// It was in no answer yet.
			continue;
		}
		for (const { id } of grants) {
			await rows.updateOne(
				{ _id: id, deliveryId: _id },
				{ $set: { deliveryId: null, paidAt, paidBy: serverId } }
			);
		}
		// Marked by another sync after the answer was written.
		await putBack(db, steamId, _id);
		await deliveries.deleteOne({ _id });
	}
}

/**
 * The grants a delivery is sent with: marks them and writes them down, or
 * reads them when that is done. Two syncs at once come to the same ones.
 */
async function completeDelivery(
	db: Db,
	delivery: StoredXpDelivery,
	serverId: string,
	now: Date
): Promise<DeliveredGrant[]> {
	if (delivery.grants) {
		return delivery.grants;
	}
	const { _id, grantIds, steamId } = delivery;
	const rows = db.collection<StoredXpGrant>(XP_GRANTS);
	const deliveries = db.collection<StoredXpDelivery>(XP_DELIVERIES);
	for (const id of grantIds) {
		await rows.updateOne(
			{ _id: id, paidAt: null },
			{ $set: { deliveryId: _id, paidAt: now, paidBy: serverId } }
		);
	}
	const marked = await rows
		.find({ deliveryId: _id, steamId })
		.sort({ createdAt: 1 })
		.toArray();
	if (marked.length === 0) {
		// Other deliveries got them all.
		await deliveries.deleteOne({ _id, grants: null });
		return [];
	}
	const grants = marked.map(({ _id: id, label, xp }) => ({ id, label, xp }));
	const kept = await deliveries.updateOne(
		{ _id, cut: { $ne: true }, grants: null },
		{ $set: { grants } }
	);
	if (kept.matchedCount === 1) {
		return grants;
	}
	const stored = await deliveries.findOne({ _id });
	return stored && !stored.cut ? (stored.grants ?? []) : [];
}

/** Takes a delivery back that is nobody's, for a plugin that cannot answer
 *  for it. The mark comes first, so no sync can send it any more. */
async function takeBack(db: Db, delivery: StoredXpDelivery): Promise<void> {
	const { _id, steamId } = delivery;
	const deliveries = db.collection<StoredXpDelivery>(XP_DELIVERIES);
	if (!delivery.cut) {
		const cut = await deliveries.updateOne(
			{ _id, cut: { $ne: true }, serverId: null },
			{ $set: { cut: true } }
		);
		if (cut.matchedCount !== 1) {
			return;
		}
	}
	await putBack(db, steamId, _id);
	await deliveries.deleteOne({ _id });
}

/** The merc's open deliveries, the oldest first. Grants that were marked for
 *  one that is gone by then are owed again. */
async function openDeliveries(
	db: Db,
	steamId: string
): Promise<StoredXpDelivery[]> {
	// The grants first: a delivery is there before its grants are marked.
	const marked = await db
		.collection<StoredXpGrant>(XP_GRANTS)
		.find({ deliveryId: { $ne: null }, steamId })
		.toArray();
	const open = await db
		.collection<StoredXpDelivery>(XP_DELIVERIES)
		.find({ steamId })
		.sort({ startedAt: 1 })
		.toArray();
	const known = new Set(open.map(({ _id }) => _id));
	for (const deliveryId of new Set(marked.map((row) => row.deliveryId))) {
		if (deliveryId && !known.has(deliveryId)) {
			await putBack(db, steamId, deliveryId);
		}
	}
	return open;
}

/** Whether this game server may pay the delivery: it is its own, or it was
 *  nobody's until now. */
async function mayPay(
	db: Db,
	delivery: StoredXpDelivery,
	serverId: string
): Promise<boolean> {
	if (delivery.serverId !== null) {
		return idsOfServer(serverId).includes(delivery.serverId);
	}
	const claimed = await db
		.collection<StoredXpDelivery>(XP_DELIVERIES)
		.updateOne(
			{ _id: delivery._id, cut: { $ne: true }, serverId: null },
			{ $set: { serverId } }
		);
	return claimed.matchedCount === 1;
}

/**
 * The owed XP a sync hands out: an unanswered delivery again, or up to eight
 * new grants under a new id. Nothing with a hold. `hold` is for a plugin
 * without a report; one with a report says it there.
 */
export async function handOutXpGrants(
	db: Db,
	merc: Merc & { grantReport?: XpGrantReport | null; hold: boolean },
	now: Date
): Promise<{ grants: XpGrantNews[]; grantsId?: string }> {
	const { grantReport, serverId, steamId } = merc;
	const deliveries = db.collection<StoredXpDelivery>(XP_DELIVERIES);
	const send = async (delivery: StoredXpDelivery) => {
		const grants = await completeDelivery(db, delivery, serverId, now);
		return grants.length === 0
			? null
			: {
					grants: grants.map(({ label, xp }) => ({ label, xp })),
					grantsId: delivery._id,
				};
	};
	for (const delivery of await openDeliveries(db, steamId)) {
		if (delivery.cut) {
			await takeBack(db, delivery);
		} else if (grantReport?.hold) {
			await deliveries.updateOne(
				{ _id: delivery._id, serverId: { $in: idsOfServer(serverId) } },
				{ $set: { serverId: null } }
			);
		} else if (grantReport) {
			const again = (await mayPay(db, delivery, serverId))
				? await send(delivery)
				: null;
			if (again) {
				return again;
			}
		} else if (!merc.hold && delivery.serverId === null) {
			await takeBack(db, delivery);
		}
	}
	if (grantReport ? grantReport.hold : merc.hold) {
		return { grants: [] };
	}
	if (!grantReport) {
		return { grants: await claimXpGrants(db, merc, now) };
	}
	const owed = await db
		.collection<StoredXpGrant>(XP_GRANTS)
		.find({ paidAt: null, steamId })
		.sort({ createdAt: 1 })
		.limit(XP_GRANT_NEWS_MAX)
		.toArray();
	if (owed.length === 0) {
		return { grants: [] };
	}
	const delivery: StoredXpDelivery = {
		_id: randomBytes(6).toString("hex"),
		grantIds: owed.map(({ _id }) => _id),
		grants: null,
		serverId,
		startedAt: now,
		steamId,
	};
	await deliveries.insertOne(delivery);
	return (await send(delivery)) ?? { grants: [] };
}
