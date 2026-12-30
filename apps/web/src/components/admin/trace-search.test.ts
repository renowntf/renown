import { describe, expect, test } from "bun:test";

import { type TraceSearch, traceParams } from "./trace-search";

const ANY: TraceSearch = { days: "7", kinds: [], level: "any", q: "" };

const asked = (search: Partial<TraceSearch>) =>
	Object.fromEntries(traceParams({ ...ANY, ...search }));

describe("What the Trace section asks the API", () => {
	test("each level choice asks for the levels it shows", () => {
		expect(asked({ level: "any" })).toEqual({ days: "7" });
		expect(asked({ level: "error" })).toEqual({ days: "7", level: "error" });
		expect(asked({ level: "warn" })).toEqual({
			days: "7",
			level: "warn,error",
		});
	});

	test("the id is asked without the spaces around it, the kinds as a list", () => {
		expect(
			asked({ days: "1", kinds: ["api", "web"], q: " R-7KQ2M9XD " })
		).toEqual({ days: "1", kind: "api,web", q: "R-7KQ2M9XD" });
	});
});
