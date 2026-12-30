// What the announcements page holds for one member of staff: the new
// announcement, and the change of a posted one while Edit is open. They are
// two forms, so Edit never takes the place of a new one that is not posted.
// The tab keeps both for this account (lib/tab-draft.ts), each with its key:
// posted again after a refresh, it is still the same announcement. No markup.

import {
	ANNOUNCEMENT_AUDIENCES,
	ANNOUNCEMENT_SEVERITIES,
	type AnnouncementDraft,
} from "@renown/game-data";

import { readAccountDraft, saveAccountDraft } from "../../lib/tab-draft";
import {
	type AdminAnnouncement,
	type AnnouncementForm,
	blankForm,
	editForm,
	isStarted,
	parseList,
} from "./announcement-form";

export interface AnnouncementForms {
	/** The change of a posted one; null while none is edited. */
	change: AnnouncementForm | null;
	fresh: AnnouncementForm;
}

const DRAFT_NAME = "rn-announcement-draft";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The form on the page: the change when there is one, else the new one. */
export function openForm({ change, fresh }: AnnouncementForms) {
	return change ?? fresh;
}

/** Edit was pressed: the new announcement waits behind the change. */
export function withEdit(
	forms: AnnouncementForms,
	announcement: AdminAnnouncement
): AnnouncementForms {
	return { ...forms, change: editForm(announcement) };
}

/** The forms once the open one became `next`. A new one that turns out to be
 * posted becomes a change, and a change that is over makes room. */
export function withOpenForm(
	forms: AnnouncementForms,
	next: AnnouncementForm
): AnnouncementForms {
	if (next.editing) {
		return { change: next, fresh: forms.change ? forms.fresh : blankForm() };
	}
	return forms.change
		? { ...forms, change: null }
		: { change: null, fresh: next };
}

/** The forms once `form` was saved, posted or given up. */
export function withoutForm(
	forms: AnnouncementForms,
	{ key }: AnnouncementForm
): AnnouncementForms {
	return {
		change: forms.change?.key === key ? null : forms.change,
		fresh: forms.fresh.key === key ? blankForm() : forms.fresh,
	};
}

const textOrNull = (value: unknown) =>
	typeof value === "string" ? value : null;

function keptDraft(value: unknown): AnnouncementDraft | null {
	const kept = value as Record<keyof AnnouncementDraft, unknown> | null;
	const audience = ANNOUNCEMENT_AUDIENCES.find((id) => id === kept?.audience);
	const severity = ANNOUNCEMENT_SEVERITIES.find((id) => id === kept?.severity);
	return kept && audience && severity
		? {
				audience,
				body: textOrNull(kept.body) ?? "",
				endsAt: textOrNull(kept.endsAt),
				link: textOrNull(kept.link),
				severity,
				startsAt: textOrNull(kept.startsAt),
				title: textOrNull(kept.title) ?? "",
			}
		: null;
}

function keptForm(value: unknown): AnnouncementForm | null {
	const kept = value as Record<keyof AnnouncementForm, unknown> | null;
	const draft = keptDraft(kept?.draft ?? null);
	const key = textOrNull(kept?.key);
	return draft && key && UUID.test(key)
		? { draft, editing: parseList([kept?.editing])?.[0] ?? null, key }
		: null;
}

/** What this account left on the page in this tab. */
export function readForms(staffId: string | null): AnnouncementForms {
	try {
		const kept = JSON.parse(readAccountDraft(DRAFT_NAME, staffId) || "null");
		const change = keptForm(kept?.change ?? null);
		return {
			change: change?.editing ? change : null,
			fresh: keptForm(kept?.fresh ?? null) ?? blankForm(),
		};
	} catch {
		return { change: null, fresh: blankForm() };
	}
}

/** Keeps the forms for this account; with nothing typed, nothing is kept. */
export function saveForms(staffId: string | null, forms: AnnouncementForms) {
	const isKept = forms.change !== null || isStarted(forms.fresh);
	saveAccountDraft(DRAFT_NAME, staffId, isKept ? JSON.stringify(forms) : "");
}
