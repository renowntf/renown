import { describe, expect, test } from "bun:test";

import { EMAIL_EXAMPLES, EXAMPLE_CONTEXT, enlisted } from "../src/index";

// The enlisted mail once showed "Servers open: Soon" and promised XP paid
// "the day the servers open". It now states only facts: a servers-open day
// shows only when Admin has set one.

const PROMISE =
	/\b(soon|later|not open|not yet)\b|before the servers open|day the servers open|when the servers open/i;

function allText(data: Parameters<typeof enlisted>[0]): string {
	const mail = enlisted(data, EXAMPLE_CONTEXT);
	return [mail.subject, mail.preheader, mail.html, mail.text].join("\n");
}

describe("enlisted mail", () => {
	test("with no servers-open day it names no day and makes no promise", () => {
		const text = allText({ ...EMAIL_EXAMPLES.enlisted, opensOn: null });
		expect(text).not.toContain("Servers open");
		expect(text).not.toMatch(PROMISE);
	});

	test("a blank servers-open day counts as no day", () => {
		const text = allText({ ...EMAIL_EXAMPLES.enlisted, opensOn: "   " });
		expect(text).not.toContain("Servers open");
	});

	test("a set servers-open day shows as a plain fact", () => {
		const text = allText({
			...EMAIL_EXAMPLES.enlisted,
			opensOn: "Saturday 12 December",
		});
		expect(text).toContain("Servers open");
		expect(text).toContain("Saturday 12 December");
		expect(text).not.toMatch(PROMISE);
	});

	test("the XP list is headed as ways to bank XP", () => {
		const mail = enlisted(EMAIL_EXAMPLES.enlisted, EXAMPLE_CONTEXT);
		expect(mail.text).toContain("WAYS TO BANK XP");
		expect(mail.text.toLowerCase()).not.toContain("before day one");
	});
});
