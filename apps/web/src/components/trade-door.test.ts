import { expect, test } from "bun:test";

import {
	askForCounter,
	counterAsked,
	takeCounter,
	watchCounter,
} from "./trade-door";

test("an accepted invite waits for the trading post, and is taken once", () => {
	const seen: (string | null)[] = [];
	const stop = watchCounter(() => seen.push(counterAsked()));
	expect(counterAsked()).toBeNull();
	askForCounter("live-1");
	expect(counterAsked()).toBe("live-1");
	takeCounter();
	expect(counterAsked()).toBeNull();
	stop();
	askForCounter("live-2");
	takeCounter();
	expect(seen).toEqual(["live-1", null]);
});
