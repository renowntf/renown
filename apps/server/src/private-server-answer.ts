import type {
	PrivateServerAnswer,
	PrivateServerInvite,
	PrivateServerPerson,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";
import { passUntil } from "./pass-store";
import {
	claimsLetting,
	hostClaim,
	isReporting,
	lastRow,
	type PrivateServerClaim,
	reportingRow,
} from "./private-server-store";
import { accountPeople } from "./steam-account";
import { steamAvatar } from "./steam-friends";

/** The most private servers of others one answer lists. */
const INVITES_MAX = 10;

/**
 * What /private shows a merc: their Pass, their own server and the servers
 * other hosts let them on. An address is only given once the game server
 * turns everyone else away, and only to a merc who may play (`mayPlay`).
 */
export async function privateServerAnswer(
	db: Db,
	steamId: string,
	mayPlay: boolean,
	now: Date
): Promise<PrivateServerAnswer> {
	const [until, claim, letting] = await Promise.all([
		passUntil(db, steamId, now),
		hostClaim(db, steamId, now),
		claimsLetting(db, steamId, INVITES_MAX),
	]);
	const people = await accountPeople(db, [
		...new Set([
			...(claim?.allow ?? []),
			...letting.map((invite) => invite._id),
		]),
	]);
	const personOf = (id: string): PrivateServerPerson => {
		const known = people.get(id);
		return {
			image: steamAvatar(known?.image),
			name: known?.name ?? null,
			steamId: id,
		};
	};
	const addressOf = (
		{ toldAt }: PrivateServerClaim,
		row: StoredServerHeartbeat | undefined
	): string | null =>
		mayPlay && toldAt ? (row?.connectAddress ?? null) : null;

	const invited = await Promise.all(
		letting.map(async (invite): Promise<PrivateServerInvite[]> => {
			const row = await reportingRow(db, invite.serverId, now);
			return row
				? [
						{
							connectAddress: addressOf(invite, row),
							host: personOf(invite._id),
							label: row.label,
							ready: invite.toldAt !== null,
						},
					]
				: [];
		})
	);
	// A server that is silent for a while keeps its last count (hostClaim), but
	// has no address until it reports again.
	const row = claim ? await lastRow(db, claim.serverId) : null;
	return {
		invited: invited.flat(),
		pass: until ? { until: until.toISOString() } : null,
		server: claim
			? {
					allow: claim.allow.map(personOf),
					closing: claim.closedAt !== null,
					connectAddress:
						row && isReporting(row, now) ? addressOf(claim, row) : null,
					label: row?.label ?? claim.label,
					maxPlayers: row?.maxPlayers ?? 0,
					players: Math.max(0, Math.trunc(row?.players ?? 0)),
					ready: claim.toldAt !== null,
				}
			: null,
	};
}
