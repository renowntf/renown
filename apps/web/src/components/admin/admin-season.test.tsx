import {
	afterAll,
	beforeAll,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import {
	DEFAULT_ADMIN_CONFIG,
	type RenownAdminConfig,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as SeasonModule from "./admin-season";

let admin: typeof SeasonModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	setSystemTime(new Date("2027-01-05T12:00:00Z"));
	admin = await import("./admin-season");
});

afterAll(() => {
	setSystemTime();
});

/** The Season card, with a first season from 1 January 2027. */
function card(
	endDate: string | null,
	tunables?: RenownAdminConfig["tunables"]
): string {
	const config: RenownAdminConfig = {
		...DEFAULT_ADMIN_CONFIG,
		season: {
			...DEFAULT_ADMIN_CONFIG.season,
			endDate,
			mode: "automated",
			startDate: "2027-01-01",
		},
		tunables,
	};
	return renderToStaticMarkup(
		<admin.AdminSeason config={config} setConfig={() => undefined} />
	);
}

const endField = (html: string) =>
	/<input[^>]*id="end-date"[^>]*>/.exec(html)?.[0] ?? "";

describe("The automated season schedule", () => {
	test("the next seasons count from the day after the end date", () => {
		const html = card("2027-01-15");
		expect(html).toContain("starts on 2027-01-16");
		expect(html).toContain("every month on day 16 (UTC)");
		expect(html).toContain("from 2027-02-16");
		expect(html).not.toContain("on day 1 ");
	});

	test("the end date of the first season can be set", () => {
		const field = endField(card("2027-01-15"));
		expect(field).toContain('value="15 Jan 2027"');
		expect(field).not.toContain("disabled");
		// Without one the field is empty, and the first season is a month.
		expect(endField(card(null))).toContain('value=""');
		expect(card(null)).toContain("starts on 2027-02-01");
	});

	test("the length and the day of the season tunables count", () => {
		const html = card("2027-01-15", {
			seasons: { lengthMonths: 2, startDay: 5 },
		});
		expect(html).toContain("starts on 2027-01-16");
		expect(html).toContain("every 2 months on day 5 (UTC)");
		expect(html).toContain("from 2027-03-05");
	});
});
