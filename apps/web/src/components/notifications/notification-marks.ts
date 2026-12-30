// What this browser remembers of one merc's notices: which were read or put
// away, and which already popped a card. Two mercs may share a browser, so
// the marks name their owner and nobody gets another merc's.

import {
	EMPTY_LEDGER,
	type NotificationLedger,
	remember,
} from "./notification-view";

export interface NotificationMarks {
	ledger: NotificationLedger;
	popped: readonly string[];
}

export const NO_MARKS: NotificationMarks = {
	ledger: EMPTY_LEDGER,
	popped: [],
};

function ids(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((id): id is string => typeof id === "string")
		: [];
}

/** The marks kept for `owner`; none when they are another merc's. Marks from
 * before they named an owner are taken as theirs. */
export function readMarks(
	text: string | null,
	owner: string
): NotificationMarks {
	let saved: Record<string, unknown> | null = null;
	try {
		saved = JSON.parse(text ?? "null") as Record<string, unknown> | null;
	} catch {
		// A value this code did not write: start fresh.
	}
	if (
		!saved ||
		typeof saved !== "object" ||
		(saved.owner !== undefined && saved.owner !== owner)
	) {
		return NO_MARKS;
	}
	return {
		ledger: {
			allReadAt: typeof saved.allReadAt === "number" ? saved.allReadAt : null,
			dismissed: new Set(ids(saved.dismissed)),
			read: new Set(ids(saved.read)),
		},
		popped: ids(saved.popped),
	};
}

export function writeMarks(
	{ ledger, popped }: NotificationMarks,
	owner: string
): string {
	return JSON.stringify({
		allReadAt: ledger.allReadAt,
		dismissed: remember([], [...ledger.dismissed]),
		owner,
		popped,
		read: remember([], [...ledger.read]),
	});
}
