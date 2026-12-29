import { describe, expect, test } from "bun:test";
import {
	bars,
	EMAIL_EXAMPLE_VARIANTS,
	EMAIL_EXAMPLES,
	EMAIL_TEMPLATE_IDS,
	EMAIL_TEMPLATES,
	type EmailContext,
	EXAMPLE_CONTEXT,
	isQuietMonth,
	LAYOUT_MARK,
	monthlyReport,
	type RenderedEmail,
	receipt,
	renderEmail,
} from "../src/index";

const EM_DASH = /—|&mdash;|&#8212;|&#x2014;/i;
const EN_DASH = /–|&ndash;|&#8211;/i;
const EVIL = `<script>alert("x")</script>`;
const LINK_KEY = /url|path|href/i;
const LINK_VALUE = /^(https?:)?\//;
const WORD_KEY = /quality|tier|kind|reason|classId|mapId/i;

type AnyRender = (data: unknown, ctx: EmailContext) => RenderedEmail;

function renderAny(
	id: string,
	data: unknown,
	ctx: EmailContext = EXAMPLE_CONTEXT
): RenderedEmail {
	const entry = (EMAIL_TEMPLATES as Record<string, { render: AnyRender }>)[id];
	if (!entry) {
		throw new Error(`no template ${id}`);
	}
	return entry.render(data, ctx);
}

const cases: [string, string, unknown][] = [
	...Object.entries(EMAIL_EXAMPLES).map(
		([id, data]) => [id, id, data] as [string, string, unknown]
	),
	...Object.entries(EMAIL_EXAMPLE_VARIANTS).map(
		([name, v]) => [name, v.id, v.data] as [string, string, unknown]
	),
];

/** Replace every string in the data with a script tag, keeping URLs valid. */
function poison(value: unknown, key = ""): unknown {
	if (typeof value === "string") {
		if (LINK_KEY.test(key) || LINK_VALUE.test(value)) {
			return value;
		}
		if (WORD_KEY.test(key)) {
			return value;
		}
		return `${value}${EVIL}`;
	}
	if (Array.isArray(value)) {
		return value.map((v) => poison(v, key));
	}
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value).map(([k, v]) => [k, poison(v, k)])
		);
	}
	return value;
}

describe("registry", () => {
	test("every template has an example", () => {
		for (const id of EMAIL_TEMPLATE_IDS) {
			expect(EMAIL_EXAMPLES).toHaveProperty(id);
		}
		expect(EMAIL_TEMPLATE_IDS.length).toBe(10);
	});
});

describe.each(cases)("%s", (_name, id, data) => {
	const mail = renderAny(id, data);

	test("renders subject, preheader, html and text", () => {
		expect(mail.subject.trim().length).toBeGreaterThan(0);
		expect(mail.preheader.trim().length).toBeGreaterThan(0);
		expect(mail.html).toStartWith("<!DOCTYPE html>");
		expect(mail.html).toContain("</html>");
		expect(mail.text.trim().length).toBeGreaterThan(100);
	});

	test("has unsubscribe, preferences and the fan line in html and text", () => {
		expect(mail.html).toContain(
			EXAMPLE_CONTEXT.unsubscribeUrl.replace(/&/g, "&amp;")
		);
		expect(mail.html).toContain(EXAMPLE_CONTEXT.preferencesUrl);
		expect(mail.text).toContain(EXAMPLE_CONTEXT.unsubscribeUrl);
		expect(mail.html).toContain("not affiliated with Valve");
		expect(mail.text).toContain("not affiliated with Valve");
	});

	test("no em dash (or en dash) anywhere", () => {
		for (const part of [mail.subject, mail.preheader, mail.html, mail.text]) {
			expect(part).not.toMatch(EM_DASH);
			expect(part).not.toMatch(EN_DASH);
		}
	});

	test("email-safe html: no scripts, no monospace, images have alt, absolute src", () => {
		expect(mail.html).not.toMatch(/<script/i);
		expect(mail.html).not.toMatch(/monospace|courier/i);
		const imgs = mail.html.match(/<img\b[^>]*>/g) ?? [];
		expect(imgs.length).toBeGreaterThan(0);
		for (const img of imgs) {
			expect(img).toMatch(/\salt="[^"]+"/);
			expect(img).toMatch(/\ssrc="https:\/\/renown\.tf\//);
		}
		expect(mail.html).toContain(LAYOUT_MARK);
		expect(mail.html.length).toBeLessThan(100_000);
	});

	test("escapes user strings", () => {
		const evil = renderAny(id, poison(data), {
			...EXAMPLE_CONTEXT,
			recipientName: `Pete${EVIL}`,
		});
		expect(evil.html).not.toContain("<script");
		expect(evil.html).toContain("&lt;script&gt;");
		// The plain-text part is not HTML: it carries the raw string, which is fine.
		expect(evil.subject.length).toBeGreaterThan(0);
	});
});

describe("monthly report", () => {
	const active = EMAIL_EXAMPLES["monthly-report"];
	const quiet = EMAIL_EXAMPLE_VARIANTS["monthly-report-quiet"].data;

	test("quiet month is detected and gets the come-back copy", () => {
		expect(isQuietMonth(active)).toBe(false);
		expect(isQuietMonth(quiet)).toBe(true);
		const mail = monthlyReport(quiet, EXAMPLE_CONTEXT);
		expect(mail.subject).toContain("missed you");
		expect(mail.html).toContain("A quiet month on the front");
		expect(mail.html).toContain("Back to the front");
		expect(mail.html).not.toContain("Combat record");
		expect(mail.html).toContain("Season 12");
	});

	test("active month shows the numbers, best run, share link and new season", () => {
		const mail = monthlyReport(
			{ ...active, recordsPageOpen: true },
			EXAMPLE_CONTEXT
		);
		expect(mail.html).toContain("14,820");
		expect(mail.html).toContain("18:42");
		expect(mail.html).toContain("3rd on the");
		expect(mail.html).toContain(
			`https://renown.tf/records/player/${active.steamId}`
		);
		expect(mail.html).toContain(
			"https://renown.tf/assets/maps/mvm_mannworks.png"
		);
		expect(mail.html).toContain("https://renown.tf/assets/tf2/class-heavy.png");
		expect(mail.text).toContain("Best run".toUpperCase());
		expect(mail.html).toContain("A new season starts 1 December");
	});

	test("a month with no extras still renders", () => {
		const mail = monthlyReport(
			{
				activity: active.activity,
				monthLabel: "November 2026",
				recordsPageOpen: false,
				steamId: "1",
				xp: active.xp,
			},
			EXAMPLE_CONTEXT
		);
		expect(mail.html).toContain("Combat record");
		expect(mail.html).not.toContain("Best run");
	});

	test("what is not known is left out, never shown as a zero", () => {
		const bare = {
			monthLabel: "November 2026",
			recordsPageOpen: false,
			steamId: "1",
		};
		const mail = monthlyReport(
			{
				...bare,
				activity: {
					missionsCleared: 4,
					missionsPlayed: 6,
					robotsDestroyed: 900,
					wavesCleared: 31,
				},
			},
			EXAMPLE_CONTEXT
		);
		expect(mail.html).toContain("Robots destroyed");
		expect(mail.html).not.toContain("Giants downed");
		expect(mail.html).not.toContain("Tanks destroyed");
		expect(mail.html).not.toContain("XP");
		expect(mail.html).not.toContain("what you earned");
		expect(mail.preheader).toBe("31 waves cleared in 6 missions.");
		const quietMail = monthlyReport(
			{ ...bare, activity: { ...quiet.activity } },
			EXAMPLE_CONTEXT
		);
		expect(quietMail.html).toContain("A quiet month on the front");
		expect(quietMail.html).not.toContain("Season level");
	});
});

describe("receipt", () => {
	test("bars for items, dollars only for passes", () => {
		const mail = receipt(EMAIL_EXAMPLES.receipt, EXAMPLE_CONTEXT);
		expect(mail.html).toContain("30 bars");
		expect(mail.html).toContain("Total in Australium bars");
		expect(mail.text).toContain("Total in Australium bars: 282");
		expect(mail.html).toContain("$4.99");
		const itemsOnly = receipt(
			{
				...EMAIL_EXAMPLES.receipt,
				lines: EMAIL_EXAMPLES.receipt.lines.filter((l) => l.kind === "item"),
			},
			EXAMPLE_CONTEXT
		);
		expect(itemsOnly.html).not.toContain("$");
		expect(itemsOnly.text).not.toContain("$");
	});

	test("bars read as one whole number", () => {
		expect(bars(1)).toBe("1 Australium bar");
		expect(bars(0)).toBe("0 Australium bars");
		expect(bars(12)).toBe("12 Australium bars");
		expect(bars(1350)).toBe("1,350 Australium bars");
		expect(bars(-4)).toBe("0 Australium bars");
	});
});

describe("links", () => {
	test("unsafe link values fall back to the site root", () => {
		const mail = renderEmail(
			"party-invite",
			{ ...EMAIL_EXAMPLES["party-invite"], joinUrl: "javascript:alert(1)" },
			EXAMPLE_CONTEXT
		);
		expect(mail.html).not.toContain("javascript:");
	});

	test("call-up link uses /join/<code>", () => {
		const mail = renderEmail(
			"enlisted",
			EMAIL_EXAMPLES.enlisted,
			EXAMPLE_CONTEXT
		);
		expect(mail.html).toContain("https://renown.tf/join/PETE-1204");
	});

	test("the birthday crate button opens the Gifts tab, not the removed /dashboard", () => {
		// The example sets no openPath, so the default is what renders.
		expect(EMAIL_EXAMPLES.birthday.openPath).toBeUndefined();
		const mail = renderEmail(
			"birthday",
			EMAIL_EXAMPLES.birthday,
			EXAMPLE_CONTEXT
		);
		expect(mail.html).toContain("https://renown.tf/items#gifts");
		expect(mail.html).not.toContain("/dashboard");
	});
});
