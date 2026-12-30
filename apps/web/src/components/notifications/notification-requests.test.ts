import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";

process.env.NEXT_PUBLIC_SERVER_URL ??= "http://localhost:3000";

const { askNotifications, sendMarks, sendMissedMarks } = await import(
	"./notification-requests"
);

/** Stands in for the browser's timer: `pass` lets the ten seconds go by. */
function exampleTimer() {
	const timer = new AbortController();
	const spy = spyOn(AbortSignal, "timeout").mockImplementation(
		() => timer.signal
	);
	return {
		pass: () => timer.abort(new DOMException("Example", "TimeoutError")),
		restore: () => spy.mockRestore(),
		spy,
	};
}

/** A network that never answers: a request ends with its signal only. */
function hang(_url: unknown, init?: RequestInit): Promise<Response> {
	return new Promise((_answer, fail) => {
		init?.signal?.addEventListener("abort", () => fail(init.signal?.reason));
	});
}

const realFetch = globalThis.fetch;
let timer: ReturnType<typeof exampleTimer>;

beforeEach(() => {
	timer = exampleTimer();
	globalThis.fetch = hang as unknown as typeof fetch;
});

afterEach(() => {
	timer.restore();
	globalThis.fetch = realFetch;
});

describe("a request of the bell that hangs", () => {
	test("a read ends after ten seconds, as a failed one", async () => {
		const read = askNotifications(new AbortController().signal);
		timer.pass();
		// Not an AbortError: that one ends the bell's round for good.
		await expect(read).rejects.toMatchObject({ name: "TimeoutError" });
		expect(timer.spy).toHaveBeenCalledWith(10_000);
	});

	test("a read ends at once when the bell goes away", async () => {
		const bell = new AbortController();
		const read = askNotifications(bell.signal);
		bell.abort();
		await expect(read).rejects.toMatchObject({ name: "AbortError" });
	});

	test("a mark is given up on after ten seconds", async () => {
		const sent = sendMarks("/read", { ids: ["n1"] });
		timer.pass();
		expect(await sent).toBeUndefined();
	});
});

test("marks that were lost go out in one request of each kind", () => {
	const sent: [string, unknown][] = [];
	globalThis.fetch = ((url: URL, init: RequestInit) => {
		sent.push([url.pathname, JSON.parse(String(init.body))]);
		return Promise.resolve(new Response("{}"));
	}) as unknown as typeof fetch;
	sendMissedMarks({ dismissed: [], read: [] });
	expect(sent).toEqual([]);
	sendMissedMarks({ allRead: true, dismissed: ["n2"], read: ["n1"] });
	expect(sent).toEqual([
		["/api/renown/notifications/dismiss", { ids: ["n2"] }],
		["/api/renown/notifications/read", { all: true }],
	]);
});
