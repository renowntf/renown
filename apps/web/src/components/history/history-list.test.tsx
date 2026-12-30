import { describe, expect, test } from "bun:test";
import type { HistoryLine } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { HistoryDays, HistorySince, HistoryTotals } from "./history-list";

// Example data only.

const LINES: HistoryLine[] = [
	{
		amount: 1240,
		at: "2026-12-20T18:00:00.000Z",
		id: "0.example-xp.0",
		kind: "xp",
		name: "XP",
		reason: "Played on Decoy",
		source: "teufort-01",
	},
	{
		amount: -18,
		at: "2026-12-19T18:00:00.000Z",
		id: "1.example-buy.0",
		kind: "bars",
		name: "Australium bars",
		reason: "Bought Example Cap",
		source: "Store",
	},
];

describe("the list of an account history", () => {
	test("shows each line's amount, reason, source and time under its day", () => {
		const page = renderToStaticMarkup(<HistoryDays lines={LINES} zone="UTC" />);
		for (const words of [
			"20 Dec 2026",
			"+1,240 XP",
			"Played on Decoy",
			"teufort-01",
			'dateTime="2026-12-20T18:00:00.000Z"',
			"19 Dec 2026",
			"\u221218 bars",
			"Bought Example Cap",
			"Store",
		]) {
			expect(page).toContain(words);
		}
		expect(page.match(/data-testid="history-line"/g)).toHaveLength(2);
		expect(page.match(/data-way="spent"/g)).toHaveLength(1);
	});

	test("says what the merc holds now", () => {
		const page = renderToStaticMarkup(
			<HistoryTotals totals={{ bars: 1, items: 23, xp: 184_250 }} />
		);
		expect(page).toContain("184,250 XP");
		expect(page).toContain("1 bar<");
		expect(page).toContain("23 items");
		expect(renderToStaticMarkup(<HistoryTotals totals={null} />)).toBe("");
	});

	test("says from when the records are", () => {
		const since = (at: string | null) =>
			renderToStaticMarkup(<HistorySince since={at} zone="UTC" />);
		expect(since("2026-12-30T08:00:00.000Z")).toContain("from 30 Dec 2026");
		expect(since(null)).not.toContain("listed from");
	});
});
