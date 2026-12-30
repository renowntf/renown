import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";

import { limited, REQUEST_TIMEOUT_MS } from "./request-limit";

/** Stands in for the browser's timer: aborting it lets the time pass. */
let timer = new AbortController();
let timeout: Mock<typeof AbortSignal.timeout>;

beforeAll(() => {
	timeout = spyOn(AbortSignal, "timeout").mockImplementation(
		() => timer.signal
	);
});

beforeEach(() => {
	timer = new AbortController();
	timeout.mockClear();
});

afterAll(() => {
	timeout.mockRestore();
});

describe("The time limit of a request", () => {
	test("gives up after ten seconds", () => {
		const signal = limited();
		expect(REQUEST_TIMEOUT_MS).toBe(10_000);
		expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
		expect(signal.aborted).toBe(false);
		timer.abort();
		expect(signal.aborted).toBe(true);
	});

	test("counts next to the screen's own signal", () => {
		const late = limited(new AbortController().signal);
		timer.abort();
		expect(late.aborted).toBe(true);

		timer = new AbortController();
		const screen = new AbortController();
		const gone = limited(screen.signal);
		expect(gone.aborted).toBe(false);
		screen.abort();
		expect(gone.aborted).toBe(true);
	});
});
