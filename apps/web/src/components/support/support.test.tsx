import { beforeAll, describe, expect, spyOn, test } from "bun:test";
import type {
	StaffTicket,
	SupportChatAnswer,
	TicketMessage,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { NoAccountNote as NoAccountNoteType } from "../admin/admin-ticket";
import type { TicketRow as TicketRowType } from "../admin/admin-tickets";
import type { TicketRows as TicketRowsType } from "./own-tickets";
import type * as ApiModule from "./support-api";
import type {
	PersonStep as PersonStepType,
	SupportChatBody as SupportChatBodyType,
} from "./support-chat";
import type {
	ShowMore as ShowMoreType,
	SupportSignIn as SupportSignInType,
} from "./support-parts";
import { ticketNumber } from "./ticket-number";
import type { oneAtATime as oneAtATimeType } from "./use-live-read";

// The support chat as the page draws it: what a player or staff typed
// reaches it as text and nothing else, the words are true for the account,
// and a change heard twice is read once. Example data only.

let api: typeof ApiModule;
let NoAccountNote: typeof NoAccountNoteType;
let PersonStep: typeof PersonStepType;
let ShowMore: typeof ShowMoreType;
let SupportChatBody: typeof SupportChatBodyType;
let SupportSignIn: typeof SupportSignInType;
let TicketRow: typeof TicketRowType;
let TicketRows: typeof TicketRowsType;
let oneAtATime: typeof oneAtATimeType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	api = await import("./support-api");
	({ PersonStep, SupportChatBody } = await import("./support-chat"));
	({ ShowMore, SupportSignIn } = await import("./support-parts"));
	({ NoAccountNote } = await import("../admin/admin-ticket"));
	({ TicketRow } = await import("../admin/admin-tickets"));
	({ TicketRows } = await import("./own-tickets"));
	({ oneAtATime } = await import("./use-live-read"));
});

const MARKUP = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const at = new Date(NOW).toISOString();

const message = (over: Partial<TicketMessage> = {}): TicketMessage => ({
	at,
	author: "player",
	files: [],
	guide: [],
	id: "1042-a",
	name: null,
	text: "My coin did not arrive",
	...over,
});

const ticket: StaffTicket = {
	assistant: false,
	category: "chat",
	createdAt: at,
	errorId: null,
	map: null,
	matchId: null,
	messageCount: 1,
	noAccount: false,
	number: 1042,
	reporterName: "Example Ada",
	reportId: null,
	server: null,
	source: "site",
	status: "open",
	steamId: null,
	subject: "My coin did not arrive",
	updatedAt: at,
};

function chat(
	messages: TicketMessage[],
	over: Partial<StaffTicket> = {},
	notifies = true
): string {
	const answer: SupportChatAnswer = {
		chat: { messages, ticket: { ...ticket, ...over } },
		notifies,
	};
	return renderToStaticMarkup(<SupportChatBody answer={answer} now={NOW} />);
}

/** Tags somebody's text could have opened, had it been used as HTML. */
function assertInert(html: string): void {
	expect(html).not.toContain("<script");
	expect(html).not.toContain("<img src=x");
	expect(html).toContain("&lt;script&gt;alert(2)&lt;/script&gt;");
}

describe("Support chat on the page", () => {
	test("messages and subjects are text, never markup", () => {
		assertInert(chat([message({ text: MARKUP })]));
		assertInert(chat([message({ author: "staff", text: MARKUP })]));
		assertInert(
			renderToStaticMarkup(
				<TicketRows now={NOW} tickets={[{ ...ticket, subject: MARKUP }]} />
			)
		);
		assertInert(
			renderToStaticMarkup(
				<ul>
					<TicketRow
						ticket={{ ...ticket, reporterName: MARKUP, subject: MARKUP }}
					/>
				</ul>
			)
		);
	});

	test("the player's messages are You, an answer is Renown staff", () => {
		const html = chat([
			message(),
			message({ author: "staff", id: "1042-b", text: "We are looking" }),
		]);
		expect(html).toContain("<b>You</b>");
		expect(html).toContain("<b>Renown staff</b>");
		expect(html.indexOf("My coin")).toBeLessThan(html.indexOf("We are"));
	});

	test("the guide answers as the guide, with the page it is from", () => {
		const html = chat(
			[
				message({ text: "How do rerolls work?" }),
				message({
					author: "assistant",
					guide: [
						{ path: "/docs/contracts#rerolls", title: "Contracts: Rerolls" },
					],
					id: "1042-a-guide",
					text: MARKUP,
				}),
			],
			{ assistant: true }
		);
		assertInert(html);
		expect(html).toContain("<b>Renown guide</b>");
		expect(html).not.toContain("<b>Renown staff</b>");
		expect(html).toContain("The guide answered");
		expect(html).toContain('/docs/contracts#rerolls"');
		expect(html).toContain("Read more: Contracts: Rerolls");
		// Staff have the last word once they, or the player, take it.
		expect(chat([message()], { assistant: false })).toContain(
			"Waiting for staff"
		);
		expect(chat([message()], { assistant: true, status: "closed" })).toContain(
			"Closed"
		);
	});

	test("a person is one press away while the guide answers", () => {
		const step = (isWithStaff: boolean) =>
			renderToStaticMarkup(
				<PersonStep
					busy={false}
					isWithStaff={isWithStaff}
					onAsk={() => undefined}
				/>
			);
		expect(step(false)).toContain("Talk to a person</button>");
		expect(step(true)).not.toContain("<button");
		expect(step(true)).toContain("Staff read what you write here");
	});

	test("a notification is promised only to an account that gets one", () => {
		expect(chat([message()], {}, true)).toContain("comes as a notification");
		const without = chat([message()], {}, false);
		expect(without).not.toContain("comes as a notification");
		expect(without).toContain("Connect Steam");
	});

	test("nothing says that somebody is online", () => {
		for (const status of ["open", "answered", "closed"] as const) {
			expect(chat([message()], { status })).not.toMatch(/online/i);
		}
		expect(chat([message()], { status: "closed" })).toContain(
			"Write again to open it"
		);
	});

	test("staff read that nobody gets an answer to a guest's report", () => {
		const note = (noAccount: boolean) =>
			renderToStaticMarkup(<NoAccountNote ticket={{ ...ticket, noAccount }} />);
		expect(note(true)).toContain("sent without an account");
		expect(note(false)).toBe("");
	});

	test("a list that goes on says so and has a button for more", () => {
		const html = renderToStaticMarkup(
			<ShowMore onMore={() => Promise.resolve()} shown={100} />
		);
		expect(html).toContain("100 shown. There are more.");
		expect(html).toContain("Show more</button>");
	});

	test("a visitor gets the sign-in step", () => {
		const html = renderToStaticMarkup(<SupportSignIn why="Sign in first." />);
		expect(html).toContain("Sign in with Steam");
		expect(html).toContain('href="/login"');
		expect(html).toContain('href="/report"');
	});

	test("a ticket's address holds a number", () => {
		expect(ticketNumber("1042")).toBe(1042);
		for (const value of ["", "0", "-1", "1e3", "12a", undefined, ["1"]]) {
			expect(ticketNumber(value)).toBeNull();
		}
	});

	test("asked again and again while it reads, it reads once more", async () => {
		let reads = 0;
		let finish = () => {};
		const load = oneAtATime(() => {
			reads += 1;
			return new Promise<void>((resolve) => {
				finish = resolve;
			});
		});
		const first = load();
		const second = load();
		const third = load();
		expect(reads).toBe(1);
		finish();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(reads).toBe(2);
		finish();
		await Promise.all([first, second, third]);
		expect(reads).toBe(2);
		const later = load();
		expect(reads).toBe(3);
		finish();
		await later;
	});

	test("a read without an answer ends, so the next one can start", async () => {
		const realFetch = globalThis.fetch;
		const timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
			AbortSignal.abort(new DOMException("Too long", "TimeoutError"))
		);
		globalThis.fetch = ((_url: URL, init: RequestInit) =>
			init.signal?.aborted
				? Promise.reject(init.signal.reason)
				: new Promise(() => undefined)) as unknown as typeof fetch;
		const { signal } = new AbortController();
		try {
			const reads = await Promise.all([
				api.readSupportChat(signal),
				api.readOwnTickets(null, signal),
				api.readOwnTicket(1042, signal),
				api.readStaffTickets("", null, signal),
				api.readStaffTicket(1042, signal),
			]);
			expect(reads.map((read) => read.ok)).toEqual(reads.map(() => false));
		} finally {
			timeout.mockRestore();
			globalThis.fetch = realFetch;
		}
	});
});
