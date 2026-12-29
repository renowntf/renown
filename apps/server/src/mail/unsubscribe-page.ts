import { esc } from "@renown/emails";

// The page behind the unsubscribe link of a monthly report. Opening it changes
// nothing: mail programs and virus scanners open every link of a mail. The
// button on it posts, as a mail app's own unsubscribe button does.

export type UnsubscribeView = "ask" | "broken" | "done" | "unavailable";

const TEXT: Record<UnsubscribeView, { body: string; title: string }> = {
	ask: {
		body: "Renown will stop sending you your month in Mann vs. Machine. You can turn it on again on your account page.",
		title: "Stop the monthly report?",
	},
	broken: {
		body: "This link is not complete. Open it from the mail again, or turn the report off on your account page.",
		title: "This link does not work",
	},
	done: {
		body: "You will not get the monthly report any more. You can turn it on again on your account page.",
		title: "The monthly report is off",
	},
	unavailable: {
		body: "Nothing was changed. Please try again in a few minutes.",
		title: "That did not work",
	},
};

const STYLE =
	"body{margin:0;background:#1b1917;color:#ece2cc;font:16px/1.5 Verdana,Arial,sans-serif}main{max-width:480px;margin:12vh auto 0;padding:24px}h1{font-size:24px;line-height:1.25;margin:0 0 12px}p{margin:0 0 20px}button{min-height:44px;padding:10px 20px;border:0;border-radius:6px;background:#a83a26;color:#fff;font:inherit;font-weight:bold;cursor:pointer}button:focus-visible,a:focus-visible{outline:3px solid #ece2cc;outline-offset:3px}a{color:#ece2cc}";

export function unsubscribePage(
	view: UnsubscribeView,
	accountUrl: string
): string {
	const { body, title } = TEXT[view];
	const again = view === "ask" || view === "unavailable";
	// Without an action the form posts to the page's own address, token and all.
	const form = again
		? `<form method="post"><p><button type="submit">Stop the monthly report</button></p></form>`
		: "";
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}: Renown</title><style>${STYLE}</style></head><body><main><h1>${esc(title)}</h1><p>${esc(body)}</p>${form}<p><a href="${esc(accountUrl)}">Go to your account page</a></p></main></body></html>`;
}
