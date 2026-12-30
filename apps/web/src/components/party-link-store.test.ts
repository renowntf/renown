import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { PartyStatus } from "@renown/game-data";

import {
	answerStoredLink,
	readStoredLink,
	storeLink,
} from "./party-link-store";
import type { PartyAnswer } from "./party-request";

// An invite link that waits for an answer (?party=CODE). Example data only.

const CODE = "EXAMPLE2";
const page = globalThis as unknown as Record<string, unknown>;
const realWindow = Object.getOwnPropertyDescriptor(page, "window");
let address = "";

beforeEach(() => {
	const kept = new Map<string, string>();
	address = `/play?party=${CODE}&view=squad`;
	Object.defineProperty(page, "window", {
		configurable: true,
		value: {
			history: {
				replaceState(_state: unknown, _title: string, next: string) {
					address = next;
				},
				state: null,
			},
			location: {
				hash: "",
				pathname: "/play",
				search: `?party=${CODE}&view=squad`,
			},
			sessionStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				removeItem: (key: string) => kept.delete(key),
				setItem: (key: string, value: string) => kept.set(key, value),
			},
		},
	});
	storeLink(CODE);
});

afterEach(() => {
	if (realWindow) {
		Object.defineProperty(page, "window", realWindow);
	} else {
		delete page.window;
	}
});

const refused = (httpStatus: number) => (): Promise<PartyAnswer> =>
	Promise.resolve({ error: "Example words", httpStatus, kind: "refused" });

describe("The answer to an invite link", () => {
	test("a join refused for now keeps the link for another try", async () => {
		// No answer, not signed in, queued or full, too many tries, an outage.
		for (const status of [0, 401, 409, 429, 502, 503]) {
			expect(await answerStoredLink(refused(status))).toBe(false);
			expect(readStoredLink()).toBe(CODE);
			expect(address).toContain(CODE);
		}
	});

	test("a code no party has is forgotten", async () => {
		expect(await answerStoredLink(refused(404))).toBe(true);
		expect(readStoredLink()).toBeNull();
		expect(address).toBe("/play?view=squad");
	});

	test("a join that worked and a No thanks forget it too", async () => {
		const joined = () =>
			Promise.resolve<PartyAnswer>({
				kind: "status",
				status: {} as PartyStatus,
			});
		for (const join of [joined, null]) {
			storeLink(CODE);
			expect(await answerStoredLink(join)).toBe(true);
			expect(readStoredLink()).toBeNull();
		}
		expect(address).toBe("/play?view=squad");
	});
});
