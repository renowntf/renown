import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
	type AnnouncementForms,
	openForm,
	readForms,
	saveForms,
	withEdit,
	withOpenForm,
	withoutForm,
} from "./announcement-draft";
import {
	type AdminAnnouncement,
	blankForm,
	formAfterRefusal,
	isStarted,
	requestOf,
} from "./announcement-form";

// Example data only.
const NOW = new Date("2026-11-30T12:00:00.000Z");
const LATER = "2026-11-30T11:00:00.000Z";
const POSTED: AdminAnnouncement = {
	audience: "site",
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
const KEY = "rn-announcement-draft:ada";

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
let kept: Map<string, string>;

beforeEach(() => {
	kept = new Map();
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			sessionStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				removeItem: (key: string) => kept.delete(key),
				setItem: (key: string, text: string) => kept.set(key, text),
			},
		},
		writable: true,
	});
});

afterEach(() => {
	if (before) {
		Object.defineProperty(globalThis, "window", before);
	} else {
		Reflect.deleteProperty(globalThis, "window");
	}
});

/** The page with a new announcement that is half written. */
function halfWritten(): AnnouncementForms {
	const blank = readForms("ada");
	return withOpenForm(blank, {
		...blank.fresh,
		draft: { ...blank.fresh.draft, endsAt: LATER, title: "Smissmas is live" },
	});
}

describe("What is typed on the announcements page", () => {
	test("stays over a refresh, under the same key, until it is posted", () => {
		const forms = halfWritten();
		saveForms("ada", forms);
		expect(readForms("ada")).toEqual(forms);
		expect(requestOf(openForm(readForms("ada"))).body.key).toBe(
			forms.fresh.key
		);
		const posted = withoutForm(forms, forms.fresh);
		expect(isStarted(posted.fresh)).toBe(false);
		expect(posted.fresh.key).not.toBe(forms.fresh.key);
		saveForms("ada", posted);
		expect(kept.size).toBe(0);
	});

	test("is not shown to another account in this tab", () => {
		saveForms("ada", halfWritten());
		expect(isStarted(readForms("ben").fresh)).toBe(false);
		expect(isStarted(readForms(null).fresh)).toBe(false);
	});

	test("a change stays too, with the version it was made from", () => {
		const forms = withEdit(halfWritten(), POSTED);
		saveForms("ada", forms);
		expect(readForms("ada")).toEqual(forms);
		expect(requestOf(openForm(readForms("ada")))).toMatchObject({
			body: { title: POSTED.title, updatedAt: POSTED.updatedAt },
			method: "PATCH",
		});
	});

	test("what is no form is left out", () => {
		const { fresh } = halfWritten();
		for (const value of [
			"{",
			"null",
			"[]",
			JSON.stringify({ change: fresh, fresh: { ...fresh, key: "1" } }),
			JSON.stringify({ fresh: { draft: { title: "x" }, key: fresh.key } }),
		]) {
			kept.set(KEY, value);
			const forms = readForms("ada");
			expect(forms.change).toBeNull();
			expect(isStarted(forms.fresh)).toBe(false);
		}
	});
});

describe("Edit over a new announcement that is half written", () => {
	test("keeps it, and it is back after Save, Cancel or Take down", () => {
		const forms = halfWritten();
		const editing = withEdit(forms, POSTED);
		expect(openForm(editing).draft.title).toBe(POSTED.title);
		expect(withoutForm(editing, openForm(editing))).toEqual(forms);
	});

	test("and after another admin took the edited one down", () => {
		const forms = halfWritten();
		const editing = withEdit(forms, POSTED);
		const down = { ...POSTED, endsAt: LATER, updatedAt: LATER };
		const next = formAfterRefusal(openForm(editing), [down], NOW);
		expect(withOpenForm(editing, next)).toEqual(forms);
	});

	test("a new one that an earlier try did post becomes a change", () => {
		const forms = halfWritten();
		const posted = { ...POSTED, id: forms.fresh.key };
		const next = formAfterRefusal(forms.fresh, [posted], NOW);
		const after = withOpenForm(forms, next);
		expect(openForm(after)).toEqual(next);
		expect(isStarted(after.fresh)).toBe(false);
	});

	test("an empty form is not started", () => {
		expect(isStarted(blankForm())).toBe(false);
	});
});
