import { beforeEach, describe, expect, test } from "bun:test";

import type { Db } from "mongodb";

import { database, useRenownRoutes } from "./renown-routes-harness";

// The files of Discord's /report (discord/report-port.ts): kept on the
// ticket, or named there when they cannot be. Example data only.

useRenownRoutes();

const { TICKETS, TICKET_MESSAGES } = await import("./tickets/ticket-store");
const { TICKET_FILES } = await import("./tickets/ticket-files");
const { clearReportLimiter, reportPort } = await import(
	"./discord/report-port"
);

const DISCORD_USER = "300000000000000001";
const PNG = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);

const run = <A>(query: (db: Db) => Promise<A>) =>
	query(database as unknown as Db);

describe("Files of a Discord /report", () => {
	beforeEach(() => {
		clearReportLimiter();
		for (const name of [
			TICKETS,
			TICKET_MESSAGES,
			TICKET_FILES,
			"account",
			"renown_ticket_counter",
			"renown_run_sessions",
			"renown_live_matches",
		]) {
			database.seed(name, []);
		}
	});

	test("a /report file that cannot be kept is named on the ticket", async () => {
		const files: Promise<number>[] = [];
		const port = reportPort(
			{
				fetchFile: (async (url: URL) => {
					if (url.pathname.endsWith("gone.png")) {
						return new Response(null, { status: 404 });
					}
					// A log saved as UTF-16: not the text the site keeps.
					return new Response(
						url.pathname.endsWith(".log")
							? new Uint8Array([0xff, 0xfe, 65, 0])
							: PNG
					);
				}) as unknown as typeof fetch,
				now: Date.now,
				run,
			},
			(done) => files.push(done)
		);
		const sent = (name: string, contentType: string) => ({
			contentType,
			name,
			size: 4,
			url: `https://cdn.discordapp.com/attachments/1/2/${name}`,
		});
		await port.openTicket({
			discordUserId: DISCORD_USER,
			files: [
				sent("shot.png", "image/png"),
				sent("console.log", "text/plain"),
				sent("gone.png", "image/png"),
			],
			map: null,
			reporterName: "example",
			server: null,
			steamId: null,
			text: "Example report",
			when: null,
		});
		expect(await Promise.all(files)).toEqual([1]);
		const [first] = database.documents(TICKET_MESSAGES);
		expect(first?.files).toHaveLength(1);
		const text = String(first?.text);
		expect(text.startsWith("Example report\n\n")).toBe(true);
		expect(text).toContain("Not attached: console.log.");
		expect(text).toContain("Not attached: gone.png.");
		expect(text).not.toContain("shot.png");
	});
});
