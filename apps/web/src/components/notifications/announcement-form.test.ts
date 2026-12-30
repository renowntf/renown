import { describe, expect, test } from "bun:test";

import {
	type AdminAnnouncement,
	blankForm,
	editForm,
	formAfterRefusal,
	parseList,
	requestOf,
} from "./announcement-form";

// Example data only.
const NOW = new Date("2026-11-30T12:00:00.000Z");
const POSTED: AdminAnnouncement = {
	audience: "everyone",
	body: "The servers rest for an hour tonight.",
	createdAt: "2026-11-30T10:00:00.000Z",
	createdBy: "Example Admin",
	endsAt: null,
	id: "a-1",
	link: null,
	severity: "maintenance",
	startsAt: "2026-11-30T10:00:00.000Z",
	title: "Maintenance tonight",
	updatedAt: "2026-11-30T10:00:00.000Z",
};
const LATER = "2026-11-30T11:00:00.000Z";

describe("a new announcement", () => {
	test("the same draft goes out under the same key until it is posted", () => {
		const form = blankForm();
		const first = requestOf(form);
		const changed = requestOf({
			...form,
			draft: { ...form.draft, title: "Other words" },
		});
		expect(first).toMatchObject({ method: "POST", path: "" });
		expect(first.body.key).toBe(form.key);
		expect(changed.body.key).toBe(form.key);
		expect(blankForm().key).not.toBe(form.key);
	});

	test("a refused draft that was never posted stays as it is", () => {
		const form = blankForm();
		expect(formAfterRefusal(form, [POSTED], NOW)).toBe(form);
	});

	test("a draft an earlier try posted becomes a change of that one", () => {
		const blank = blankForm();
		const form = { ...blank, draft: { ...blank.draft, title: "Other words" } };
		const posted = { ...POSTED, id: form.key };
		const next = formAfterRefusal(form, [posted], NOW);
		expect(requestOf(next)).toEqual({
			body: {
				...form.draft,
				startsAt: posted.startsAt,
				updatedAt: posted.updatedAt ?? undefined,
			},
			method: "PATCH",
			path: `/${form.key}`,
		});
		const over = formAfterRefusal(form, [{ ...posted, endsAt: LATER }], NOW);
		expect(over.editing).toBeNull();
		expect(over.key).not.toBe(form.key);
		expect(over.draft).toEqual(form.draft);
	});
});

describe("a change of an announcement", () => {
	test("names the version it was made from", () => {
		const [entry] = parseList({ announcements: [POSTED] }) ?? [];
		expect(entry).toEqual(POSTED);
		expect(requestOf(editForm(entry ?? POSTED))).toMatchObject({
			body: { title: POSTED.title, updatedAt: POSTED.updatedAt },
			method: "PATCH",
			path: "/a-1",
		});
	});

	test("one that another admin took down leaves the form", () => {
		const down = { ...POSTED, endsAt: LATER, updatedAt: LATER };
		const next = formAfterRefusal(editForm(POSTED), [down], NOW);
		expect(next.editing).toBeNull();
		expect(next.draft.title).toBe("");
	});

	test("one that another admin changed shows as it is now", () => {
		const newer = { ...POSTED, body: "Back at ten.", updatedAt: LATER };
		const next = formAfterRefusal(editForm(POSTED), [newer], NOW);
		expect(next.editing).toEqual(newer);
		expect(next.draft.body).toBe("Back at ten.");
	});

	test("refused for another reason, the typed words stay", () => {
		const open = editForm(POSTED);
		const form = { ...open, draft: { ...open.draft, title: "Typed" } };
		expect(formAfterRefusal(form, [POSTED], NOW)).toBe(form);
	});
});
