// The internal topics behind `support:me` (game-data events.ts). A ticket
// belongs to a Steam id, to a site account, or to both (tickets/ticket-store.ts
// ownsTicket), so a player follows both of theirs and a ticket is published on
// both of its owner's. An account made with email has only the second.

export interface SupportOwner {
	steamId?: string | null;
	userId?: string | null;
}

export function supportTopicsOf(owner: SupportOwner): string[] {
	return [
		...(owner.steamId ? [`support:${owner.steamId}`] : []),
		...(owner.userId ? [`support:account-${owner.userId}`] : []),
	];
}
