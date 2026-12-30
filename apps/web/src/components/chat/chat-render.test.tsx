import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type { ChatLine, ChatReport } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { LogRow as LogRowType } from "../admin/admin-chat-rows";
import type { MuteRow as MuteRowType } from "../admin/admin-chat-rows";
import type { ReportRow as ReportRowType } from "../admin/admin-chat-rows";
import {
	answer,
	fakeEntitiesModule,
	fakeSharedModule,
	forgetAnswers,
	only,
	openMercs,
} from "../board-answers-fake";
import type * as StoreModule from "../records-gate-store";
import type { ChatLineRow as ChatLineRowType } from "./chat-line";

// What a merc typed must reach the page as text and nothing else, in the
// chat and in the admin view. Each test renders the real component and reads
// the HTML it makes. Example data only.

let ChatLineRow: typeof ChatLineRowType;
let ReportRow: typeof ReportRowType;
let MuteRow: typeof MuteRowType;
let LogRow: typeof LogRowType;
let store: typeof StoreModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	const shared = await import("../shared-answer");
	mock.module("../shared-answer", () => fakeSharedModule(shared));
	const entities = await import("../board-entities-store");
	mock.module("../board-entities-store", () => fakeEntitiesModule(entities));
	store = await import("../records-gate-store");
	({ ChatLineRow } = await import("./chat-line"));
	({ LogRow, MuteRow, ReportRow } = await import("../admin/admin-chat-rows"));
});

afterEach(forgetAnswers);

const MARKUP = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
const NOW = Date.parse("2026-12-01T12:00:00.000Z");

const hostile: ChatLine = {
	at: new Date(NOW).toISOString(),
	author: {
		avatar: "javascript:alert(3)",
		name: `<b>${MARKUP}</b>`,
		steamId: "76561198000009002",
	},
	badges: {
		classId: "medic",
		collectorLevel: null,
		inGame: null,
		level: 32,
		role: null,
		title: MARKUP,
	},
	id: "17645904000000000",
	kind: "player",
	mentions: [],
	replyTo: { id: "17645904000000001", name: MARKUP, quote: MARKUP },
	source: {
		classId: "medic",
		kind: "server",
		label: MARKUP,
		map: '"><script>alert(4)</script>',
		serverId: "teufort-01",
	},
	system: null,
	text: `${MARKUP} :tank: @Example <a href="javascript:alert(5)">x</a> &lt;`,
};

/** Tags a merc's text could have opened, had it been used as HTML. */
function assertInert(html: string): void {
	expect(html).not.toContain("<script");
	expect(html).not.toContain("<img src=x");
	expect(html).not.toContain('onerror="alert');
	expect(html).not.toContain('href="javascript:');
	expect(html).not.toContain('src="javascript:');
	// It is there as text: escaped.
	expect(html).toContain("&lt;img src=x onerror=");
	expect(html).toContain("&lt;script&gt;alert(2)&lt;/script&gt;");
}

function row(line: ChatLine): string {
	return renderToStaticMarkup(
		<ChatLineRow
			actions={null}
			continued={false}
			line={line}
			mine={false}
			named={false}
			now={NOW}
			onToggleActions={() => undefined}
		/>
	);
}

describe("A chat line on the page", () => {
	test("markup in the text, name, title, quote and server name is shown as text", () => {
		const html = row(hostile);
		assertInert(html);
		expect(html).toContain("&lt;a href=&quot;javascript:alert(5)&quot;&gt;");
		// An entity typed by a merc stays the characters they typed.
		expect(html).toContain("&amp;lt;");
		// The only pictures are the site's own: the class emblem and the emote.
		const sources = [...html.matchAll(/<img[^>]* src="([^"]*)"/g)].map(
			(match) => match[1]
		);
		expect(sources).toEqual([
			"/assets/renown/robots/medic.png",
			"/assets/renown/robots/heads/tank.webp",
		]);
		expect(html).toContain('<b class="ch-mention">@Example</b>');
	});

	test("a picture that is not https is not loaded: the first letter stands in", () => {
		const html = row({
			...hostile,
			author: {
				avatar: "http://avatars.example/a.jpg",
				name: "Example Gray",
				steamId: "76561198000009002",
			},
		});
		expect(html).not.toContain("avatars.example");
		expect(html).toContain('class="ch-line__face">E</span>');
	});

	test("the name opens the merc's profile, once they have one", () => {
		const link = 'href="/records/player/76561198000009002"';
		const plain = row(hostile);
		expect(plain).not.toContain("<a ");
		answer(store.gateRead, only("timer"));
		openMercs("76561198000009002");
		const linked = row(hostile);
		expect(linked).toContain(link);
		// The name is all of the link, and still only text.
		assertInert(linked);
		expect(linked.match(/<a /g)).toHaveLength(1);
	});

	test("a system line links only to a page of this site", () => {
		const system: ChatLine = {
			...hostile,
			author: null,
			badges: null,
			kind: "system",
			replyTo: null,
			source: { kind: "web" },
			system: { event: "record", link: "/records/mvm-decoy-mission-1" },
			text: `New record by ${MARKUP}`,
		};
		const linked = row(system);
		assertInert(linked);
		expect(linked).toContain('href="/records/mvm-decoy-mission-1"');
		for (const link of [
			"javascript:alert(1)",
			"//evil.example",
			"https://evil.example",
		]) {
			const html = row({ ...system, system: { event: "record", link } });
			expect(html).not.toContain("<a ");
			assertInert(html);
		}
	});
});

describe("The admin view", () => {
	const report: ChatReport = {
		at: new Date(NOW).toISOString(),
		id: hostile.id,
		line: {
			at: hostile.at,
			id: hostile.id,
			name: `<b>${MARKUP}</b>`,
			steamId: "76561198000009002",
			text: MARKUP,
		},
		lineStanding: true,
		note: MARKUP,
		reasons: ["spam", "abuse"],
		reporters: 2,
	};

	test("a reported line, its writer's name and the reporter's note are shown as text", () => {
		const html = renderToStaticMarkup(
			<ReportRow
				busy={false}
				onMute={() => undefined}
				report={report}
				run={() => undefined}
			/>
		);
		assertInert(html);
		expect(html).toContain("2 reports: Spam, Abuse or harassment");
	});

	test("a mute's name and reason, and a log entry, are shown as text", () => {
		const mute = renderToStaticMarkup(
			<MuteRow
				busy={false}
				mute={{
					at: new Date(NOW).toISOString(),
					by: MARKUP,
					name: MARKUP,
					reason: MARKUP,
					steamId: "76561198000009002",
					until: null,
				}}
				run={() => undefined}
			/>
		);
		assertInert(mute);
		expect(mute).toContain("Banned from chat");
		const log = renderToStaticMarkup(
			<LogRow
				entry={{
					action: "delete",
					at: new Date(NOW).toISOString(),
					by: { id: "chat-admin", name: MARKUP },
					id: "log-1",
					line: report.line,
					minutes: null,
					reason: MARKUP,
					target: { name: MARKUP, steamId: "76561198000009002" },
				}}
			/>
		);
		assertInert(log);
		expect(log).toContain("Deleted a line");
	});
});
