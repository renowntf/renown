import { beforeAll, describe, expect, test } from "bun:test";
import {
	DEFAULT_TRADE_RULES,
	TRADE_CHANGES_MAX,
	type TradeRulesChange,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as RulesModule from "./admin-trade-rules";
import { ListLimit } from "./list-limit";

// A staff list that stops at its newest rows says so. Example data only.

let rules: typeof RulesModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	rules = await import("./admin-trade-rules");
});

const changes = (count: number): TradeRulesChange[] =>
	Array.from({ length: count }, (_, n) => ({
		at: "2026-12-01T12:00:00.000Z",
		by: "Example Admin",
		from: DEFAULT_TRADE_RULES,
		rev: count - n,
		to: { ...DEFAULT_TRADE_RULES, dailyBars: n + 1 },
	}));

describe("A staff list with a most", () => {
	test("says so when it is full, and nothing before", () => {
		expect(renderToStaticMarkup(<ListLimit max={50} shown={50} />)).toContain(
			"The newest 50. Older ones are not shown."
		);
		expect(renderToStaticMarkup(<ListLimit max={50} shown={49} />)).toBe("");
	});

	test("the changes of the trade rules do", () => {
		const { TradeRulesChanges } = rules;
		const html = (count: number) =>
			renderToStaticMarkup(<TradeRulesChanges changes={changes(count)} />);
		expect(html(TRADE_CHANGES_MAX)).toContain("Older ones are not shown.");
		expect(html(TRADE_CHANGES_MAX - 1)).not.toContain("Older ones");
	});
});
