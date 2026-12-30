// "Talk to a person", pressed before the first message of a chat. The API
// hears of it with that message, so until then the tab keeps it beside the
// draft: a refresh does not hand the question back to the guide. No markup.

import { readDraft, saveDraft } from "@/lib/tab-draft";

const keyOf = (userId: string) => `rn-support-person:${userId}`;

export const wantsPersonIn = (userId: string): boolean =>
	readDraft(keyOf(userId)) !== "";

export function keepWantsPerson(userId: string, wantsPerson: boolean): void {
	saveDraft(keyOf(userId), wantsPerson ? "yes" : "");
}
