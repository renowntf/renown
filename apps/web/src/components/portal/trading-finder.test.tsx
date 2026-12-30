import { beforeAll, describe, expect, test } from "bun:test";
import type { TradePartner } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { TradeFinder as TradeFinderType } from "./trading-finder";

let TradeFinder: typeof TradeFinderType;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ TradeFinder } = await import("./trading-finder"));
});

function finder(
	partners: readonly TradePartner[] | null,
	problem: string | null
): string {
	return renderToStaticMarkup(
		<TradeFinder
			blocked={false}
			busy={null}
			onChoices={() => undefined}
			onLive={() => undefined}
			onOffer={() => undefined}
			onQuery={() => undefined}
			onRetry={() => undefined}
			partners={partners}
			problem={problem}
			query=""
		/>
	);
}

describe("the mercs to trade with", () => {
	test("a list that cannot be read says so, and can be tried again", () => {
		for (const partners of [null, []]) {
			const markup = finder(partners, "No connection to the trading post.");
			expect(markup).toContain("No connection to the trading post.");
			expect(markup).toContain("Try again");
			expect(markup).not.toContain("Nobody yet");
			expect(markup).not.toContain("Looking for mercs");
		}
	});

	test("an empty list and a first look have their own words", () => {
		expect(finder([], null)).toContain("Nobody yet");
		expect(finder(null, null)).toContain("Looking for mercs");
		expect(finder([], null)).not.toContain("Try again");
	});
});
