// The draft of the report form (report-form.tsx). The tab keeps it with an id
// of its own, made once for each draft: a report sent again after a lost
// answer or a refresh is the same report, and the API opens one ticket for
// it. No markup.

import { sessionStore } from "@/lib/trace/trace-trail";

const CATEGORIES = ["account", "bug", "match", "other", "reward"] as const;
export type ReportCategory = (typeof CATEGORIES)[number];

export interface ReportDraft {
	category: ReportCategory;
	id: string;
	text: string;
}

const DRAFT_KEY = "rn-report-draft";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The draft of this tab. One without an id gets it here, and keeps it. */
export function readReportDraft(): ReportDraft | null {
	try {
		const kept = JSON.parse(sessionStore()?.getItem(DRAFT_KEY) ?? "null");
		const category = CATEGORIES.find((known) => known === kept?.category);
		if (!category || typeof kept.text !== "string") {
			return null;
		}
		if (UUID.test(kept.id)) {
			return { category, id: kept.id, text: kept.text };
		}
		const draft = { category, id: crypto.randomUUID(), text: kept.text };
		saveReportDraft(draft);
		return draft;
	} catch {
		return null;
	}
}

export function saveReportDraft(draft: ReportDraft | null): void {
	try {
		if (draft) {
			window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
		} else {
			window.sessionStorage.removeItem(DRAFT_KEY);
		}
	} catch {
		// Storage refused: the draft lives only on the page.
	}
}
