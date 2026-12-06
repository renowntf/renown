import { describe, expect, test } from "bun:test";
import {
	ACCOUNT_EMAIL_EXAMPLES,
	ACCOUNT_EMAIL_IDS,
	ACCOUNT_EXAMPLE_CONTEXT,
	type AccountEmailContext,
	EMAIL_EXAMPLES,
	EMAIL_TEMPLATES,
	EXAMPLE_CONTEXT,
	type EmailContext,
	maskAddress,
	type RenderedEmail,
	renderAccountEmail,
	renderEmailChangeNotice,
	renderNewSignIn,
	renderSignInCode,
	renderVerifyEmail,
	whenUtc,
} from "../src/index";

const EM_DASH = String.fromCodePoint(0x20_14);
const EVIL = `<script>alert("x")</script>`;

type AnyAccountRender = (
	id: string,
	data: unknown,
	ctx: AccountEmailContext
) => RenderedEmail;
const renderAny = renderAccountEmail as unknown as AnyAccountRender;

function hrefs(html: string): string[] {
	return [...html.matchAll(/\shref="([^"]*)"/g)].map((m) => m[1] ?? "");
}

describe.each(ACCOUNT_EMAIL_IDS)("%s", (id) => {
	const data = ACCOUNT_EMAIL_EXAMPLES[id];
	const mail = renderAny(id, data, ACCOUNT_EXAMPLE_CONTEXT);

	test("renders subject, preheader, html and a text version", () => {
		expect(mail.subject.trim().length).toBeGreaterThan(0);
		expect(mail.preheader.trim().length).toBeGreaterThan(0);
		expect(mail.html).toStartWith("<!DOCTYPE html>");
		expect(mail.html).toContain("</html>");
		expect(mail.text.trim().length).toBeGreaterThan(100);
		expect(mail.text).not.toContain("<");
	});

	test("no em dash in subject, preheader, html or text", () => {
		for (const part of [mail.subject, mail.preheader, mail.html, mail.text]) {
			expect(part).not.toContain(EM_DASH);
			expect(part).not.toMatch(/&mdash;|&#8212;|&#x2014;/i);
		}
	});

	test("every link is absolute https", () => {
		const links = hrefs(mail.html);
		expect(links.length).toBeGreaterThan(0);
		for (const href of links) {
			expect(href).toMatch(/^https:\/\//);
		}
	});

	test("account footer: no unsubscribe, the security note and the fan line", () => {
		expect(mail.html).not.toMatch(/unsubscribe/i);
		expect(mail.text).not.toMatch(/unsubscribe/i);
		expect(mail.text).toContain("account security email");
		expect(mail.html).toContain("not affiliated with Valve");
	});

	test("escapes user strings", () => {
		const evil = renderAny(id, data, {
			...ACCOUNT_EXAMPLE_CONTEXT,
			recipientName: `Pete${EVIL}`,
		});
		expect(evil.html).not.toContain("<script");
		expect(evil.html).toContain("&lt;script&gt;");
	});
});

describe("lifecycle templates", () => {
	test.each(
		Object.keys(EMAIL_TEMPLATES)
	)("%s links are absolute https", (id) => {
		const render = (
			EMAIL_TEMPLATES as Record<
				string,
				{ render: (d: unknown, c: EmailContext) => RenderedEmail }
			>
		)[id]?.render;
		const data = (EMAIL_EXAMPLES as Record<string, unknown>)[id];
		const mail = render?.(data, EXAMPLE_CONTEXT);
		expect(mail).toBeDefined();
		for (const href of hrefs(mail?.html ?? "")) {
			expect(href).toMatch(/^https:\/\//);
		}
		expect(mail?.html).not.toContain(EM_DASH);
		expect(mail?.text).not.toContain(EM_DASH);
	});
});

describe("account email content", () => {
	test("codes show in html, text and preheader", () => {
		const mail = renderSignInCode(
			{ code: "482913", expiresInMinutes: 5 },
			ACCOUNT_EXAMPLE_CONTEXT
		);
		expect(mail.html).toContain("482913");
		expect(mail.text).toContain("Code: 482913");
		expect(mail.preheader).toContain("482913");
		expect(mail.text).toContain("5 minutes");
	});

	test("verify link shows as a button and as a fallback link", () => {
		const url = "https://api.renown.tf/api/auth/verify-email?token=abc&x=1";
		const mail = renderVerifyEmail(
			{ email: "pete@example.org", expiresInMinutes: 60, verifyUrl: url },
			ACCOUNT_EXAMPLE_CONTEXT
		);
		expect(
			hrefs(mail.html).filter((h) => h === url.replace("&", "&amp;"))
		).toHaveLength(2);
		expect(mail.text).toContain(url);
		expect(mail.text).toContain("1 hour");
	});

	test("an unsafe link falls back to the site root in the security footer", () => {
		const mail = renderNewSignIn(ACCOUNT_EMAIL_EXAMPLES["new-sign-in"], {
			...ACCOUNT_EXAMPLE_CONTEXT,
			securityUrl: "javascript:alert(1)",
		});
		expect(mail.html).not.toContain("javascript:");
	});

	test("new sign-in lists device, method, place and time; place is optional", () => {
		const full = renderNewSignIn(
			ACCOUNT_EMAIL_EXAMPLES["new-sign-in"],
			ACCOUNT_EXAMPLE_CONTEXT
		);
		expect(full.text).toContain("Device: Firefox on Windows");
		expect(full.text).toContain("Near: Berlin, Germany");
		expect(full.text).toContain("When: 6 Dec 2026, 07:04 UTC");
		expect(full.html).toContain("https://renown.tf/dashboard/security");
		const bare = renderNewSignIn(
			{ device: "Safari on iPhone", signedInAt: "2026-12-06T07:04:00Z" },
			ACCOUNT_EXAMPLE_CONTEXT
		);
		expect(bare.text).not.toContain("Near:");
		expect(bare.text).not.toContain("Method:");
	});

	test("the email change notice masks the new address", () => {
		const mail = renderEmailChangeNotice(
			{ newEmail: "pootis.pete@example.net", requestedAt: new Date(0) },
			ACCOUNT_EXAMPLE_CONTEXT
		);
		expect(mail.html).not.toContain("pootis.pete@");
		expect(mail.text).toContain("p***e@example.net");
	});

	test("account deleted has no security page link", () => {
		const mail = renderAccountEmail(
			"account-deleted",
			ACCOUNT_EMAIL_EXAMPLES["account-deleted"],
			ACCOUNT_EXAMPLE_CONTEXT
		);
		expect(mail.html).not.toContain("/dashboard/security");
		expect(mail.text).not.toContain("/dashboard/security");
	});

	test("default security page is /dashboard/security", () => {
		const mail = renderSignInCode(
			{ code: "1", expiresInMinutes: 5 },
			{ siteUrl: "https://renown.tf/" }
		);
		expect(mail.html).toContain("https://renown.tf/dashboard/security");
		expect(mail.text).toContain("Hello merc.");
	});
});

describe("text helpers", () => {
	test("maskAddress", () => {
		expect(maskAddress("pete@example.org")).toBe("p***e@example.org");
		expect(maskAddress("ab@example.org")).toBe("a***@example.org");
		expect(maskAddress("nope")).toBe("***");
	});

	test("whenUtc", () => {
		expect(whenUtc("2026-12-06T07:04:00Z")).toBe("6 Dec 2026, 07:04 UTC");
		expect(whenUtc(new Date(Date.UTC(2027, 0, 1, 23, 9)))).toBe(
			"1 Jan 2027, 23:09 UTC"
		);
		expect(whenUtc("not a date")).toBe("not a date");
	});
});
