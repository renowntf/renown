import { beforeEach, describe, expect, test } from "bun:test";

import { type DiscordAttachment, EPHEMERAL, ResponseType } from "./discord-api";
import {
	ada,
	ADA_DISCORD,
	type FakeState,
	fakeState,
	isRefusal,
	messageOf,
	modalSubmit,
	reportWith,
	runOn,
	SITE,
	STRANGER_DISCORD,
	textOf,
} from "./fakes";
import {
	FILE_RULES,
	FILES_GONE,
	REPORT_FORM,
	reportFileOf,
} from "./report-handlers";
import { UNAVAILABLE } from "./reply";

// /report on fake data: the form it opens, the files it keeps, and the
// ticket the sent form opens. Example data only.

const CDN = "https://cdn.discordapp.com/attachments/1/2";

function file(over: Partial<DiscordAttachment> = {}): DiscordAttachment {
	return {
		content_type: "image/png",
		filename: "example.png",
		id: "700000000000000001",
		size: 2048,
		url: `${CDN}/example.png`,
		...over,
	};
}

let state: FakeState;

beforeEach(() => {
	state = fakeState();
});

describe("reportFileOf", () => {
	test("takes screenshots and text logs from Discord's CDN", () => {
		expect(reportFileOf(file())?.contentType).toBe("image/png");
		expect(
			reportFileOf(
				file({
					content_type: "text/plain; charset=utf-8",
					filename: "console.log",
					url: `${CDN}/console.log`,
				})
			)?.contentType
		).toBe("text/plain");
	});

	test("refuses other types, big files and other hosts", () => {
		expect(reportFileOf(file({ content_type: "application/zip" }))).toBeNull();
		expect(reportFileOf(file({ size: 5 * 1024 * 1024 }))).toBeNull();
		expect(
			reportFileOf(
				file({ content_type: "text/plain", filename: "notes.exe" })
			)
		).toBeNull();
		expect(reportFileOf(file({ url: "https://example.com/a.png" }))).toBeNull();
		expect(reportFileOf(file({ url: "http://cdn.discordapp.com/a.png" }))).toBeNull();
		expect(reportFileOf(file({ size: 0 }))).toBeNull();
	});
});

describe("/report", () => {
	test("with no files opens the form straight away", async () => {
		const answer = await runOn(state, reportWith([]));
		expect(answer.type).toBe(ResponseType.Modal);
		if (answer.type !== ResponseType.Modal) {
			return;
		}
		expect(answer.data.custom_id).toBe(REPORT_FORM);
		const ids = answer.data.components.map((row) => row.components[0].custom_id);
		expect(ids).toEqual(["text", "server", "map", "when"]);
		expect(answer.data.components[0]?.components[0].required).toBe(true);
		expect(state.reportDrafts.size).toBe(0);
	});

	test("keeps the files and carries their key in the form", async () => {
		const answer = await runOn(state, reportWith([file(), file({ id: "7002" })]));
		expect(answer.type).toBe(ResponseType.Modal);
		if (answer.type !== ResponseType.Modal) {
			return;
		}
		expect(answer.data.custom_id).toBe(`${REPORT_FORM}:exampledraft1`);
		expect(state.reportDrafts.get("exampledraft1")?.files).toHaveLength(2);
	});

	test("refuses a file that breaks the rules, privately", async () => {
		const answer = await runOn(
			state,
			reportWith([file({ content_type: "application/x-msdownload" })])
		);
		expect(isRefusal(answer, FILE_RULES)).toBe(true);
		expect(state.reportDrafts.size).toBe(0);
	});
});

describe("the sent form", () => {
	test("opens a ticket for a linked player and answers its number privately", async () => {
		const answer = await runOn(
			state,
			modalSubmit(REPORT_FORM, {
				map: "mvm_example",
				server: "Example Server",
				text: "The tank went through the wall.",
				when: "",
			})
		);
		expect(messageOf(answer).flags).toBe(EPHEMERAL);
		expect(textOf(answer)).toContain("Ticket #1001 is open");
		expect(textOf(answer)).toContain(`${SITE}/account/tickets/1001`);
		expect(state.tickets).toHaveLength(1);
		expect(state.tickets[0]).toMatchObject({
			discordUserId: ADA_DISCORD,
			files: [],
			map: "mvm_example",
			server: "Example Server",
			steamId: ada.steamId,
			text: "The tank went through the wall.",
			when: null,
		});
	});

	test("fills the place from the last match when the player gives none", async () => {
		const answer = await runOn(
			state,
			modalSubmit(REPORT_FORM, { text: "Lag spikes every wave." })
		);
		expect(textOf(answer)).toContain("your last match");
		expect(textOf(answer)).toContain("Example Server");
	});

	test("opens a ticket for an unlinked caller too, and says how to see it", async () => {
		const answer = await runOn(
			state,
			modalSubmit(REPORT_FORM, { text: "Crash on join." }, STRANGER_DISCORD)
		);
		expect(textOf(answer)).toContain("Ticket #1001");
		expect(textOf(answer)).toContain("/link");
		expect(state.tickets[0]?.steamId).toBeNull();
	});

	test("sends the kept files once, and only the caller's", async () => {
		await runOn(state, reportWith([file()]));
		const stolen = await runOn(
			state,
			modalSubmit(
				`${REPORT_FORM}:exampledraft1`,
				{ text: "Not my files." },
				STRANGER_DISCORD
			)
		);
		expect(textOf(stolen)).toContain(JSON.stringify(FILES_GONE).slice(1, -1));
		expect(state.tickets[0]?.files).toEqual([]);
		await runOn(
			state,
			modalSubmit(`${REPORT_FORM}:exampledraft1`, { text: "My files." })
		);
		expect(state.tickets[1]?.files).toHaveLength(1);
	});

	test("refuses a form with too few words or an unknown id", async () => {
		expect(
			isRefusal(await runOn(state, modalSubmit(REPORT_FORM, { text: " a " })))
		).toBe(true);
		expect(
			isRefusal(await runOn(state, modalSubmit("other", { text: "Hello there" })))
		).toBe(true);
		expect(state.tickets).toHaveLength(0);
	});

	test("an outage answers privately", async () => {
		state.down = true;
		const answer = await runOn(
			state,
			modalSubmit(REPORT_FORM, { text: "The tank went through the wall." })
		);
		expect(isRefusal(answer, UNAVAILABLE)).toBe(true);
	});
});
