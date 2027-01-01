import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
	firstWait,
	RecordsWait,
	retryFailed,
	type WaitLoad,
	waits,
} from "./records-wait";

// What a records page says while its answer is on its way or did not come.

const load = (
	status: WaitLoad["status"],
	retry: () => void = () => undefined
): WaitLoad => ({ retry, status });

const markup = (of: WaitLoad | null) =>
	renderToStaticMarkup(<RecordsWait load={of} what="the ranking" />);

test("bars while it is on its way, and a try again when it did not come", () => {
	expect(markup(load("loading"))).toContain("Fetching the ranking");
	for (const status of ["error", "offline"] as const) {
		expect(markup(load(status))).toContain("Try again</button>");
	}
	expect(markup(load("error"))).toContain("Could not load the ranking");
	expect(markup(load("offline"))).toContain("No connection");
});

test("nothing to say with an answer, or with nothing to answer", () => {
	expect(markup(load("ready"))).toBe("");
	expect(markup(load("missing"))).toBe("");
	expect(markup(null)).toBe("");
	expect(waits(load("missing"))).toBe(false);
});

test("the first answer that is not in is the one to speak of", () => {
	const late = load("loading");
	const down = load("error");
	expect(firstWait(load("ready"), down, late)).toBe(down);
	expect(firstWait(load("ready"), load("ready"))).toBeNull();
});

test("one try again asks for what failed, and only that", () => {
	const asked: string[] = [];
	const of = (status: WaitLoad["status"]) =>
		load(status, () => asked.push(status));
	retryFailed([of("error"), of("loading"), of("ready"), of("offline")])();
	expect(asked).toEqual(["error", "offline"]);
});
