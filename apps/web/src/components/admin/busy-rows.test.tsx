import { beforeAll, describe, expect, test } from "bun:test";
import type {
	ChatStanding,
	StaffAdmin,
	StaffBan,
	StaffViewer,
} from "@renown/game-data";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type * as ChatRows from "./admin-chat-rows";
import type * as BanRows from "./admin-staff-ban-rows";
import type * as StaffRows from "./admin-staff-rows";

// While an action of a staff list runs, a press on another row would do
// nothing: those buttons are off, and look it. Example people only.

const AT = "2026-12-01T12:00:00.000Z";
const nothing = () => undefined;
const YOU: StaffViewer = {
	flags: "z",
	name: "Example Owner",
	role: "owner",
	steamId: null,
};
const ADMIN: StaffAdmin = {
	addedBy: YOU.name,
	flags: "bcd",
	immunity: 50,
	name: "Example Admin",
	role: "admin",
	servers: ["*"],
	source: "list",
	steamId: "76561198000000001",
	updatedAt: AT,
};
const BAN: StaffBan = {
	at: AT,
	by: YOU.name,
	demo: null,
	detection: null,
	expiresAt: null,
	name: "Example Merc",
	reason: "Example",
	servers: ["*"],
	source: "web",
	steamId: "76561198000000002",
	waitsForIp: false,
};

let chat: typeof ChatRows;
let bans: typeof BanRows;
let staff: typeof StaffRows;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	chat = await import("./admin-chat-rows");
	bans = await import("./admin-staff-ban-rows");
	staff = await import("./admin-staff-rows");
});

/** The words of every button that is off. */
function off(row: ReactElement): string[] {
	const buttons = renderToStaticMarkup(row).matchAll(
		/<button([^>]*)>([^<]*)<\/button>/g
	);
	return [...buttons].flatMap(([, attributes, words]) =>
		attributes?.includes("disabled") ? [words ?? ""] : []
	);
}

function rows(busy: boolean): string[][] {
	const { MuteRow, ReportRow } = chat;
	const { BanRow, IpBanRow } = bans;
	const { AdminRow } = staff;
	const list = { busy, labelOf: String, run: nothing, you: YOU };
	const line = {
		at: AT,
		id: "line-1",
		name: "Example Merc",
		steamId: BAN.steamId,
		text: "Example line",
	};
	return [
		off(
			<ReportRow
				busy={busy}
				onMute={nothing}
				report={{
					at: AT,
					id: "report-1",
					line,
					lineStanding: true,
					note: "",
					reasons: [],
					reporters: 1,
				}}
				run={nothing}
			/>
		),
		off(
			<MuteRow
				busy={busy}
				mute={{
					at: AT,
					by: YOU.name,
					name: "Example Merc",
					reason: "Example",
					steamId: BAN.steamId,
					until: null,
				}}
				run={nothing}
			/>
		),
		off(<AdminRow {...list} admin={ADMIN} onEdit={nothing} />),
		off(<BanRow {...list} ban={BAN} ips={[]} now={Date.parse(AT)} />),
		off(
			<IpBanRow
				{...list}
				ban={{ ...BAN, id: "ip-1", ip: "203.0.113.9", steamId: null }}
				now={Date.parse(AT)}
			/>
		),
	];
}

describe("A report", () => {
	const row = (writer?: ChatStanding) =>
		renderToStaticMarkup(
			<chat.ReportRow
				busy={false}
				onMute={nothing}
				report={{
					at: AT,
					id: "report-1",
					line: {
						at: AT,
						id: "line-1",
						name: "Example Merc",
						steamId: BAN.steamId,
						text: "Example line",
					},
					lineStanding: true,
					note: "",
					reasons: [],
					reporters: 1,
					writer,
				}}
				run={nothing}
			/>
		);

	test("says that its writer is muted or banned already", () => {
		expect(row()).not.toContain("Writer:");
		expect(
			row({
				at: AT,
				by: YOU.name,
				name: "Example Merc",
				reason: "Example",
				steamId: BAN.steamId,
				until: null,
			})
		).toContain("Writer: Banned from chat");
	});
});

describe("The buttons of a staff list", () => {
	test("are off while an action runs, and on after it", () => {
		expect(rows(true)).toEqual([
			["Delete line", "Close report"],
			["Lift"],
			["Remove"],
			["Lift ban"],
			["Lift ban"],
		]);
		expect(rows(false).flat()).toEqual([]);
	});
});
