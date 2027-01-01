import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ReadFailed, SIGNED_OUT } from "./read-failed";

const markup = (isStale: boolean) =>
	renderToStaticMarkup(
		<ReadFailed
			error="That did not work. Try again."
			isStale={isStale}
			onRetry={() => undefined}
		/>
	);

test("a first read that failed says why and offers Retry", () => {
	expect(markup(false)).toContain(">That did not work. Try again.</p>");
	expect(markup(false)).toContain("Retry");
});

test("a later one says that what is on show may be old", () => {
	expect(markup(true)).toContain(
		"These settings may be out of date. That did not work. Try again."
	);
	expect(markup(true)).toContain("Retry");
});

test("a sign-in that ended leads to the sign-in page, not to Retry", () => {
	const ended = renderToStaticMarkup(
		<ReadFailed error={SIGNED_OUT} onRetry={() => undefined} />
	);
	expect(ended).toContain('href="/login"');
	expect(ended).not.toContain("Retry");
});
