import { describe, expect, test } from "bun:test";

import { saveTimeZone } from "./save";

const holds = (zone: string | null | undefined) => () => Promise.resolve(zone);
const lost = () => Promise.reject(new TypeError("no network"));

describe("saving the time zone", () => {
	test("sends the pick and says it is saved, without asking again", async () => {
		const sent: unknown[] = [];
		const saved = await saveTimeZone(
			(change) => {
				sent.push(change);
				return Promise.resolve({ error: null });
			},
			() => Promise.reject(new Error("asked")),
			"Asia/Singapore"
		);
		expect(saved).toEqual({ held: "Asia/Singapore", isSaved: true });
		expect(sent).toEqual([{ timeZone: "Asia/Singapore" }]);
	});

	test("an error answer is not saved, and says what the account holds", async () => {
		expect(
			await saveTimeZone(
				() => Promise.resolve({ error: { status: 503 } }),
				holds("Europe/Warsaw"),
				null
			)
		).toEqual({ held: "Europe/Warsaw", isSaved: false });
	});

	test("a lost answer is saved when the account holds the pick", async () => {
		expect(await saveTimeZone(lost, holds("Asia/Tokyo"), "Asia/Tokyo")).toEqual(
			{ held: "Asia/Tokyo", isSaved: true }
		);
		expect(await saveTimeZone(lost, holds(null), null)).toEqual({
			held: null,
			isSaved: true,
		});
	});

	test("no connection at all is not saved, and does not throw", async () => {
		expect(await saveTimeZone(lost, lost, "Asia/Singapore")).toEqual({
			held: undefined,
			isSaved: false,
		});
		expect(await saveTimeZone(lost, holds(undefined), null)).toEqual({
			held: undefined,
			isSaved: false,
		});
	});
});
