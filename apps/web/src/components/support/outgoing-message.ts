// The id of a support message (message-composer.tsx). It is kept in the tab
// beside the draft from the first try until the message is sent, so the same
// words sent again after a lost answer and a refresh are the same message,
// and the API stores it once.

import { readDraft, saveDraft } from "../../lib/tab-draft";
import type { OutgoingMessage } from "./support-api";

const triedKey = (draftKey: string | undefined) =>
	draftKey ? `${draftKey}:tried` : undefined;

function readTried(draftKey: string | undefined): OutgoingMessage | null {
	try {
		const kept = JSON.parse(readDraft(triedKey(draftKey)) || "null");
		return typeof kept?.id === "string" && typeof kept.text === "string"
			? { id: kept.id, text: kept.text }
			: null;
	} catch {
		return null;
	}
}

/** The message to send for `text`: the one tried before when the words are
 * the same, else a new one. `last` is the page's own last try. */
export function outgoingMessage(
	draftKey: string | undefined,
	last: OutgoingMessage | null,
	text: string
): OutgoingMessage {
	const tried = last ?? readTried(draftKey);
	if (tried?.text === text) {
		return tried;
	}
	const message = { id: crypto.randomUUID(), text };
	saveDraft(triedKey(draftKey), JSON.stringify(message));
	return message;
}

/** The message was sent: the same words again are a new one. */
export function forgetOutgoing(draftKey: string | undefined): void {
	saveDraft(triedKey(draftKey), "");
}
