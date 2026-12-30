// What the admin's announcement form holds and sends. A post carries the key
// of its draft, so pressing Post again after a lost answer is not a second
// announcement. A change names the version it was made from, so it never puts
// back what another admin changed or took down. No markup and no requests live
// here, so all of it can be tested on its own.

import type { Announcement, AnnouncementDraft } from "@renown/game-data";
import { parseAnnouncement } from "@renown/game-data";

export interface AdminAnnouncement extends Announcement {
	/** The version, as the API names it; null from an older API. */
	updatedAt: string | null;
}

export interface AnnouncementForm {
	draft: AnnouncementDraft;
	/** The announcement as it was when Edit was pressed; null for a new one. */
	editing: AdminAnnouncement | null;
	/** Names the draft of a new announcement, for as long as it is in the form. */
	key: string;
}

const BLANK: AnnouncementDraft = {
	audience: "everyone",
	body: "",
	endsAt: null,
	link: null,
	severity: "info",
	startsAt: null,
	title: "",
};

export function blankForm(): AnnouncementForm {
	return { draft: BLANK, editing: null, key: crypto.randomUUID() };
}

/** True once anything in the form was typed or chosen. */
export function isStarted({ draft }: AnnouncementForm): boolean {
	const keys = Object.keys(BLANK) as (keyof AnnouncementDraft)[];
	return keys.some((key) => draft[key] !== BLANK[key]);
}

export function editForm(announcement: AdminAnnouncement): AnnouncementForm {
	return {
		...blankForm(),
		draft: {
			audience: announcement.audience,
			body: announcement.body,
			endsAt: announcement.endsAt,
			link: announcement.link,
			severity: announcement.severity,
			startsAt: announcement.startsAt,
			title: announcement.title,
		},
		editing: announcement,
	};
}

/** The list, whichever shape the API wraps it in. */
export function parseList(value: unknown): AdminAnnouncement[] | null {
	const record = value as { announcements?: unknown; items?: unknown } | null;
	const list = Array.isArray(value)
		? value
		: (record?.announcements ?? record?.items);
	return Array.isArray(list)
		? list.flatMap((entry: { updatedAt?: unknown } | null) => {
				const parsed = parseAnnouncement(entry);
				const updatedAt = entry?.updatedAt;
				return parsed
					? {
							...parsed,
							updatedAt: typeof updatedAt === "string" ? updatedAt : null,
						}
					: [];
			})
		: null;
}

/** The request that saves the form, under the path of the announcements. */
export function requestOf({ draft, editing, key }: AnnouncementForm): {
	body: AnnouncementDraft & { key?: string; updatedAt?: string };
	method: "PATCH" | "POST";
	path: string;
} {
	return editing
		? {
				body: { ...draft, updatedAt: editing.updatedAt ?? undefined },
				method: "PATCH",
				path: `/${encodeURIComponent(editing.id)}`,
			}
		: { body: { ...draft, key }, method: "POST", path: "" };
}

/**
 * The form after the API refused to save it, with the list read again. An
 * announcement that changed meanwhile shows as it is now, and one that is over
 * leaves the form. A draft an earlier try did post becomes a change of that
 * one, with the words typed since.
 */
export function formAfterRefusal(
	form: AnnouncementForm,
	list: readonly AdminAnnouncement[],
	now: Date
): AnnouncementForm {
	const id = form.editing?.id ?? form.key;
	const newest = list.find((entry) => entry.id === id);
	if (!newest || newest.updatedAt === form.editing?.updatedAt) {
		return form;
	}
	const over =
		newest.endsAt !== null && Date.parse(newest.endsAt) <= now.getTime();
	if (form.editing) {
		return over ? blankForm() : editForm(newest);
	}
	if (over) {
		return { ...form, key: crypto.randomUUID() };
	}
	return {
		...form,
		draft: { ...form.draft, startsAt: form.draft.startsAt ?? newest.startsAt },
		editing: newest,
	};
}
