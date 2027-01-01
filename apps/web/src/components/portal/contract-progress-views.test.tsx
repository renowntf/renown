import { beforeAll, describe, expect, test } from "bun:test";
import {
	getPortalSnapshot,
	type PortalSnapshot,
	withContractProgress,
	withHolidayContracts,
	withoutContractProgress,
	withReportedProgress,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { RecordState } from "../record-state";
import type { BoardContracts as BoardContractsType } from "./board-contracts";
import {
	type Folder,
	folderTree,
	type NestContract,
} from "./contracker-folders";
import type { NestSheet as NestSheetType } from "./contracker-nest";
import { CONTRACTS_TABS, type ContractsTab } from "./contracts-place";
import type { ContractsView as ContractsViewType } from "./contracts-view";
import type { SeasonEventView as SeasonEventViewType } from "./season-event-view";

// Home "Today" and the Contracts tab show a merc's own progress and nothing
// else: none at all to a visitor, 0 on every contract to a new account, and
// never the sample counts the API once served to everyone (audit R-02). A
// signed-in merc whose record has not loaded sees no count, not a 0. Each
// test renders the real component from what the site holds after reading
// the API's answer, or from the site's own copy before any answer came.

let BoardContracts: typeof BoardContractsType;
let ContractsView: typeof ContractsViewType;
let NestSheet: typeof NestSheetType;
let SeasonEventView: typeof SeasonEventViewType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ BoardContracts } = await import("./board-contracts"));
	({ ContractsView } = await import("./contracts-view"));
	({ NestSheet } = await import("./contracker-nest"));
	({ SeasonEventView } = await import("./season-event-view"));
	// The tabs that are chunks of their own (lazy-contracts.ts) draw nothing
	// until their code is there: the first draw asks for it.
	contracts(false, signedOut());
	const { tabCode } = await import("./lazy-contracts");
	await Promise.all(CONTRACTS_TABS.map((tab) => tabCode(tab)?.()));
	await new Promise((done) => setTimeout(done, 0));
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

function recordOf(state: RecordState) {
	return { retry: () => undefined, state };
}

/** Every tab of Contracts, one after the other, as one page. */
function contracts(
	authenticated: boolean,
	snapshot: PortalSnapshot,
	state: RecordState = "ready",
	tabs: readonly ContractsTab[] = CONTRACTS_TABS
): string {
	return tabs
		.map((tab) =>
			renderToStaticMarkup(
				<ContractsView
					authenticated={authenticated}
					initialTab={tab}
					record={recordOf(state)}
					snapshot={snapshot}
				/>
			)
		)
		.join("");
}

/** The event tab with the Smissmas contracts, as the API sends them. */
function smissmas(state: RecordState): string {
	const base = freshAccount();
	return renderToStaticMarkup(
		<SeasonEventView
			authenticated
			record={recordOf(state)}
			snapshot={{
				...base,
				seasonContracts: withHolidayContracts(
					base.seasonContracts,
					"winter",
					base.season.id
				),
			}}
		/>
	);
}

/** The first contract filed in a folder or in one inside it. */
function firstContract(folder: Folder): NestContract | null {
	const [first] = folder.contracts;
	if (first) {
		return first;
	}
	for (const inner of folder.folders) {
		const found = firstContract(inner);
		if (found) {
			return found;
		}
	}
	return null;
}

function expectNoSample(html: string) {
	for (const sample of SAMPLE_COUNTS) {
		expect(html).not.toContain(sample);
	}
}

describe("Contract progress on Today and Contracts", () => {
	test("each tab with its own chunk draws its board", () => {
		const drawn = (tab: ContractsTab) =>
			contracts(false, signedOut(), "ready", [tab]);
		expect(drawn("community")).toContain('class="cgx"');
		expect(drawn("duty")).toContain('aria-label="Daily duty"');
		expect(drawn("missions")).toContain("Filter mission contracts");
		expect(drawn("mastery")).toContain('aria-label="Class mastery"');
	});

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

	test("until the record has loaded, Contracts shows no count at all", () => {
		const fallback = getPortalSnapshot(DATE);
		const tabs: ContractsTab[] = ["missions", "mastery", "season"];
		for (const state of ["loading", "error", "offline"] as const) {
			const html = contracts(true, fallback, state, tabs);
			expect(shownCounts(html)).toEqual([]);
			expect(meterValues(html)).toEqual([]);
		}
		const waiting = contracts(true, fallback, "loading", tabs);
		expect(waiting).toContain("Fetching your progress");
		expect(waiting).not.toContain("Try again");
	});

	test("a failed load says so on every tab it counts, with another try", () => {
		const fallback = getPortalSnapshot(DATE);
		const tabs = ["contracker", "missions", "mastery", "season"] as const;
		for (const tab of tabs) {
			const failed = contracts(true, fallback, "error", [tab]);
			expect(failed).toContain("Could not load your progress");
			expect(failed).toContain("Try again");
			const offline = contracts(true, fallback, "offline", [tab]);
			expect(offline).toContain("No connection");
		}
		// A visitor has no progress to miss.
		expect(contracts(false, signedOut(), "error")).not.toContain(
			"Could not load your progress"
		);
	});

	test("a card in the ConTracker's folders waits for the count too", () => {
		const root = folderTree(getPortalSnapshot(DATE), false, {
			done: 0,
			total: 0,
		});
		const contract = firstContract(root);
		if (!contract) {
			throw new Error("The folders hold no contract");
		}
		const open = { ...contract, locked: false };
		const sheet = (counted: boolean) =>
			renderToStaticMarkup(
				<NestSheet authenticated contract={open} counted={counted} />
			);
		expect(sheet(false)).toContain("Your progress has not loaded yet");
		expect(sheet(true)).not.toContain("Your progress has not loaded yet");
	});
});

describe("Smissmas progress on the event tab", () => {
	test("a loaded record shows how many are done", () => {
		const html = smissmas("ready");
		expect(html).toContain("<b>0</b> of ");
		expect(html).toContain("xm-slip__meter");
	});

	test("a record on its way or lost shows the contracts with no count", () => {
		for (const state of ["loading", "error", "offline"] as const) {
			const html = smissmas(state);
			expect(html).toContain("Home for Smissmas");
			expect(html).not.toContain("<b>0</b> of ");
			expect(html).not.toContain("xm-slip__meter");
			expect(html).not.toContain(" cancelled");
		}
		expect(smissmas("loading")).toContain("Fetching your progress");
		expect(smissmas("error")).toContain("Could not load your progress");
		expect(smissmas("error")).toContain("Try again");
	});

	test("no event is running only once the API has said so", () => {
		const event = (state: RecordState) =>
			renderToStaticMarkup(
				<SeasonEventView
					authenticated={false}
					record={recordOf(state)}
					snapshot={signedOut()}
				/>
			);
		expect(event("ready")).toContain("No holiday event is running");
		expect(event("loading")).not.toContain("No holiday event is running");
		expect(event("error")).toContain("Could not load the event");
	});
});
