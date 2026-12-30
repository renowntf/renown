// What a merc typed but has not sent yet. The tab keeps it, so Back and a
// refresh do not lose it, and it is gone once the tab closes. Without a key
// nothing is kept.

export function readDraft(key: string | undefined): string {
	try {
		return key ? (window.sessionStorage.getItem(key) ?? "") : "";
	} catch {
		return "";
	}
}

/** Keeps `text` under `key`; no text takes the draft away. */
export function saveDraft(key: string | undefined, text: string) {
	if (!key) {
		return;
	}
	try {
		if (text) {
			window.sessionStorage.setItem(key, text);
		} else {
			window.sessionStorage.removeItem(key);
		}
	} catch {
		// Storage refused: the draft lives only on the page.
	}
}

const accountDraftKey = (name: string, userId: string | null) =>
	`${name}:${userId ?? "guest"}`;

/** What this account typed in the form `name`; a guest (null) has a draft of
 * their own. Words kept before drafts had an owner go unread. */
export function readAccountDraft(name: string, userId: string | null): string {
	saveDraft(name, "");
	return readDraft(accountDraftKey(name, userId));
}

/** Keeps the draft of the form `name` for this account only. */
export function saveAccountDraft(
	name: string,
	userId: string | null,
	text: string
) {
	saveDraft(accountDraftKey(name, userId), text);
}

/** The forms this account has a draft of whose name starts with `start`. */
export function accountDraftNames(start: string, userId: string): string[] {
	const end = accountDraftKey("", userId);
	try {
		const { sessionStorage } = window;
		return Array.from(
			{ length: sessionStorage.length },
			(_, at) => sessionStorage.key(at) ?? ""
		)
			.filter((key) => key.startsWith(start) && key.endsWith(end))
			.map((key) => key.slice(0, -end.length));
	} catch {
		return [];
	}
}

/** A staff answer's key in the control room: each ticket and each staff
 * member has its own, so an answer never turns up in another ticket. */
export function staffDraftKey(
	staffId: string | undefined,
	ticket: number
): string | undefined {
	return staffId ? `rn-staff-ticket-draft:${staffId}:${ticket}` : undefined;
}

/** The chat draft's key: each account and each room has its own, so words for
 * the party never turn up in the global chat. */
export function chatDraftKey(
	steamId: string | null | undefined,
	partyId: string | null
): string | undefined {
	return steamId
		? `rn-chat-draft:${steamId}:${partyId ?? "global"}`
		: undefined;
}
