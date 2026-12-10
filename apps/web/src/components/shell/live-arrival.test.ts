import { expect, test } from "bun:test";

import { markLiveArrival, takeLiveArrival } from "./live-arrival";

test("the live board opens once per tap on the queue bar", () => {
	expect(takeLiveArrival()).toBe(false);
	markLiveArrival();
	expect(takeLiveArrival()).toBe(true);
	expect(takeLiveArrival()).toBe(false);
});
