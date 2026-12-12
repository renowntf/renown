import { beforeAll, describe, expect, test } from "bun:test";
import {
	getPortalSnapshot,
	type PortalSnapshot,
	withContractProgress,
	withoutContractProgress,
	withReportedProgress,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { BoardContracts as BoardContractsType } from "./board-contracts";
import { CONTRACTS_TABS } from "./contracts-place";
import type { ContractsView as ContractsViewType } from "./contracts-view";

// Home "Today" and the Contracts tab show a merc's own progress and nothing
// else: none at all to a visitor, 0 on every contract to a new account, and
// never the sample counts the API once served to everyone (audit R-02). Each
// test renders the real component from what the site holds after reading
// the API's answer, or from the site's own copy before any answer came.

let BoardContracts: typeof BoardContractsType;
let ContractsView: typeof ContractsViewType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ BoardContracts } = await import("./board-contracts"));
	({ ContractsView } = await import("./contracts-view"));
	// The Contracts tab pulls in most of the portal: a first, uncached load
	// can take longer than the 5 s a hook gets by default.
}, 30_000);

const DATE = new Date("2026-12-07T04:00:00Z");

/** The counts the API served to everyone before the fix, as shown on screen. */
const SAMPLE_COUNTS = [
	"105 of 250",
	"7 of 18",
	"2 of 6",
	"1,380",
	"820 of",
	"105 /",
];

/** What the site holds after a visitor's answer: no counts in it. */
function signedOut(): PortalSnapshot {
	return withReportedProgress(withoutContractProgress(getPortalSnapshot(DATE)));
}

/** What the site holds after a brand-new account's answer: 0 everywhere. */
function freshAccount(): PortalSnapshot {
	return withReportedProgress(withContractProgress(getPortalSnapshot(DATE)));
}

/** Every "<count> of <goal>" or "<count> / <goal>" on the page, as counts. */
function shownCounts(html: string): string[] {
	const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
	return [...text.matchAll(/(\d[\d,]*) ?(?:of|\/) ?\d[\d,]*/g)].map(
		(match) => match[1] ?? ""
	);
}

/** The filled share of every progress bar on the page. */
function meterValues(html: string): string[] {
	return [...html.matchAll(/aria-valuenow="(\d+)"/g)].map(
		(match) => match[1] ?? ""
	);
}

function today(authenticated: boolean, snapshot: PortalSnapshot): string {
	return renderToStaticMarkup(
		<BoardContracts
			authenticated={authenticated}
			limit={3}
			live={null}
			snapshot={snapshot}
		/>
	);
}

/** Every tab of Contracts, one after the other, as one page. */
function contracts(authenticated: boolean, snapshot: PortalSnapshot): string {
	return CONTRACTS_TABS.map((tab) =>
		renderToStaticMarkup(
			<ContractsView
				authenticated={authenticated}
				initialTab={tab}
				snapshot={snapshot}
			/>
		)
	).join("");
}

function expectNoSample(html: string) {
	for (const sample of SAMPLE_COUNTS) {
		expect(html).not.toContain(sample);
	}
}

describe("Contract progress on Today and Contracts", () => {
	test("signed out, Today lists the contracts with no progress", () => {
		const html = today(false, signedOut());
		expect(html).toContain("rn-slip");
		expect(meterValues(html)).toEqual([]);
		expect(shownCounts(html)).toEqual([]);
		expectNoSample(html);
	});

	test("signed out, Contracts shows no progress on any contract", () => {
		const html = contracts(false, signedOut());
		expect(html).toContain("Season contracts");
		expect(meterValues(html)).toEqual([]);
		expect(shownCounts(html)).toEqual([]);
		expect(html).not.toContain("Paid");
		expectNoSample(html);
	});

	test("a new account sees 0 on every contract of Today", () => {
		const html = today(true, freshAccount());
		const counts = shownCounts(html);
		expect(counts.length).toBe(3);
		expect(counts.filter((count) => count !== "0")).toEqual([]);
		expect(meterValues(html).filter((value) => value !== "0")).toEqual([]);
		expectNoSample(html);
	});

	test("a new account sees 0 on every contract of Contracts", () => {
		const html = contracts(true, freshAccount());
		const counts = shownCounts(html);
		expect(counts.length).toBeGreaterThan(0);
		expect(counts.filter((count) => count !== "0")).toEqual([]);
		expect(meterValues(html).filter((value) => value !== "0")).toEqual([]);
		expect(html).not.toContain("rn-stamp");
		expectNoSample(html);
	});

	test("the site's own copy, before or without the API, shows 0 at most", () => {
		const fallback = getPortalSnapshot(new Date());
		for (const html of [
			today(true, fallback),
			contracts(true, fallback),
			today(false, fallback),
			contracts(false, fallback),
		]) {
			expect(shownCounts(html).filter((count) => count !== "0")).toEqual([]);
			expect(meterValues(html).filter((value) => value !== "0")).toEqual([]);
			expectNoSample(html);
		}
	});

	test("a merc's reported count shows on their contract and nowhere else", () => {
		const base = getPortalSnapshot(DATE);
		const [first] = base.seasonContracts;
		expect(first).toBeDefined();
		const counted = withReportedProgress(
			withContractProgress(base, new Map([[first?.id ?? "", 3]]))
		);
		const counts = shownCounts(today(true, counted));
		expect(counts[0]).toBe("3");
		expect(counts.slice(1).filter((count) => count !== "0")).toEqual([]);
	});
});
