import { expect, test } from "bun:test";

import { NO_MARKS, readMarks, writeMarks } from "./notification-marks";

const MARKS = {
	ledger: {
		allReadAt: 1_700_000_000_000,
		dismissed: new Set(["put-away"]),
		read: new Set(["seen"]),
	},
	popped: ["shown"],
};

test("a merc's marks come back to the same merc", () => {
	expect(readMarks(writeMarks(MARKS, "one"), "one")).toEqual(MARKS);
});

test("the next merc in the same browser starts with none", () => {
	expect(readMarks(writeMarks(MARKS, "one"), "two")).toEqual(NO_MARKS);
});

test("marks from before they named an owner still count", () => {
	const old = JSON.stringify({
		allReadAt: null,
		dismissed: [],
		popped: ["shown"],
		read: ["seen", 3],
	});
	expect(readMarks(old, "one")).toEqual({
		ledger: { allReadAt: null, dismissed: new Set(), read: new Set(["seen"]) },
		popped: ["shown"],
	});
});

test("a broken value is no marks", () => {
	expect(readMarks("{", "one")).toEqual(NO_MARKS);
	expect(readMarks(null, "one")).toEqual(NO_MARKS);
});
