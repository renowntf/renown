// The draft of the report form (report-form.tsx). The tab keeps one for each
// account (null: the guest, lib/tab-draft.ts), with an id of its own, made
// once for each draft: a report sent again after a lost answer or a refresh
// is the same report, and the API opens one ticket for it. No markup.

import { readAccountDraft, saveAccountDraft } from "../../lib/tab-draft";

const CATEGORIES = ["account", "bug", "match", "other", "reward"] as const;
export type ReportCategory = (typeof CATEGORIES)[number];

export interface ReportDraft {
	category: ReportCategory;
	id: string;
	text: string;
}

const DRAFT_NAME = "rn-report-draft";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** This account's draft. One without an id gets it here, and keeps it. */
export function readReportDraft(userId: string | null): ReportDraft | null {
	try {
		const kept = JSON.parse(readAccountDraft(DRAFT_NAME, userId) || "null");
		const category = CATEGORIES.find((known) => known === kept?.category);
		if (!category || typeof kept.text !== "string") {
			return null;
		}
		if (UUID.test(kept.id)) {
			return { category, id: kept.id, text: kept.text };
		}
		const draft = { category, id: crypto.randomUUID(), text: kept.text };
		saveReportDraft(userId, draft);
		return draft;
	} catch {
		return null;
	}
}

export function saveReportDraft(
	userId: string | null,
	draft: ReportDraft | null
): void {
	saveAccountDraft(DRAFT_NAME, userId, draft ? JSON.stringify(draft) : "");
}
