// Rows that several account emails share: the code, the link fallback, the
// lifetime line and the "not you?" line.

import {
	codePlate,
	duration,
	type Inline,
	type Part,
	para,
	recipient,
	securityLink,
} from "../../kit";
import type { AccountEmailContext } from "../../types";

/** "Hello Pete." */
export function hello(ctx: AccountEmailContext): string {
	return `Hello ${recipient(ctx)}.`;
}

/** A one-time code with the line that says what to do with it. */
export function codeRows(lead: Inline | Inline[], code: string): Part[] {
	return [para(lead, "dark", { bottom: 10 }), codePlate(code, "dark")];
}

/** The raw link under a button, for mail apps that break buttons. */
export function linkFallback(url: string): Part {
	return para(
		[
			"Button not working? Copy this link into your browser: ",
			{ href: url, t: url },
		],
		"dark",
		{ breakAnywhere: true, muted: true, size: 12 }
	);
}

/** "The code stops working in 10 minutes. After that, ask for a new one." */
export function lifetime(
	thing: "code" | "link",
	minutes: number,
	after = "After that, ask for a new one."
): Part {
	return para(
		[`The ${thing} stops working in `, { b: duration(minutes) }, `. ${after}`],
		"dark",
		{ muted: true, size: 13 }
	);
}

/** A muted closing line that ends with a link to the security page. */
export function notYou(
	ctx: AccountEmailContext,
	lead: string,
	linkText = "Check your security settings"
): Part {
	return para(
		[`${lead} `, { href: securityLink(ctx), t: linkText }, "."],
		"dark",
		{ muted: true, size: 13 }
	);
}

/** A muted line for mail the reader did not ask for. */
export function ignoreNote(textValue: string): Part {
	return para(textValue, "dark", { muted: true, size: 13 });
}
