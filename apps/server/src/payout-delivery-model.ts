/** The payouts a game server has not answered for yet (payout-delivery.ts):
 *  one document per sync answer, by its payout id. */
export const PAYOUT_DELIVERIES = "renown_payout_deliveries";

/** The same for owed XP (xp-grant-delivery.ts), by its grants id. */
export const XP_DELIVERIES = "renown_xp_deliveries";

const PAYOUT_ID = /^[0-9a-f]{12}$/;

/** The ids in a plugin's header of what it paid. */
export function paidIds(header: string): string[] {
	return header
		.split(",")
		.map((id) => id.trim())
		.filter((id) => PAYOUT_ID.test(id))
		.slice(0, 16);
}
