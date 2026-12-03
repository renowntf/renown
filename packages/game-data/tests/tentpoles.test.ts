import { describe, expect, test } from "bun:test";

import {
	isKnownCampaign,
	isTentpoleLive,
	promoFor,
	seasonTentpoles,
	TENTPOLES,
	XPROMO_SURFACES,
	xpromoUrl,
} from "../src/index";

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);

const season4 = {
	endDate: "2026-12-31",
	id: "season-4",
	label: "Season 4",
	number: 4,
	startDate: "2026-12-01",
};

describe("tentpoles calendar", () => {
	test("ids are unique, lowercase and valid campaigns", () => {
		const ids = TENTPOLES.map((tentpole) => tentpole.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of ids) {
			expect(id).toMatch(/^[a-z0-9-]+$/);
			expect(isKnownCampaign(id)).toBe(true);
		}
	});

	test("dated entries end on or after they start, and copy lists known surfaces", () => {
		for (const tentpole of TENTPOLES) {
			if (tentpole.start && tentpole.end) {
				expect(tentpole.end >= tentpole.start).toBe(true);
			}
			for (const copy of [tentpole.renown, tentpole.alchemy]) {
				for (const surface of copy?.surfaces ?? []) {
					expect(XPROMO_SURFACES).toContain(surface);
				}
			}
		}
	});

	test("a season start is a one-week tentpole, cut at the season end", () => {
		const [week] = seasonTentpoles([season4]);
		expect(week?.id).toBe("season-4-start");
		expect(week?.start).toBe("2026-12-01");
		expect(week?.end).toBe("2026-12-07");
		const [short] = seasonTentpoles([{ ...season4, endDate: "2026-12-03" }]);
		expect(short?.end).toBe("2026-12-03");
		expect(isTentpoleLive(week!, at("2026-12-07"))).toBe(true);
		expect(isTentpoleLive(week!, at("2026-12-08"))).toBe(false);
	});

	test("undated tentpoles are never live", () => {
		const opening = TENTPOLES.find(
			(tentpole) => tentpole.id === "renown-opening-day"
		);
		expect(opening && isTentpoleLive(opening, at("2026-12-03"))).toBe(false);
	});

	test("promoFor picks the live tentpole, then evergreen, then nothing", () => {
		const all = [...TENTPOLES, ...seasonTentpoles([season4])];
		const chat = promoFor("renown-chat", all, at("2026-12-03"));
		expect(chat?.campaign).toBe("smissmas-2026");
		expect(chat?.loud).toBe(true);
		const footer = promoFor("renown-footer", all, at("2026-11-20"));
		expect(footer?.campaign).toBe("evergreen");
		expect(promoFor("renown-banner", all, at("2026-11-20"))).toBeNull();
		expect(
			promoFor("alchemy-dashboard-banner", all, at("2026-11-20"))
		).toBeNull();
	});

	test("xpromoUrl tags the source app, surface and campaign", () => {
		const chat = promoFor("renown-chat", TENTPOLES, at("2026-12-03"));
		const url = new URL(xpromoUrl(chat!, "renown-chat"));
		expect(url.searchParams.get("utm_source")).toBe("renown");
		expect(url.searchParams.get("utm_medium")).toBe("renown-chat");
		expect(url.searchParams.get("utm_campaign")).toBe("smissmas-2026");
	});

	test("isKnownCampaign accepts season starts and evergreen only", () => {
		expect(isKnownCampaign("evergreen")).toBe(true);
		expect(isKnownCampaign("season-12-start")).toBe(true);
		expect(isKnownCampaign("season-start")).toBe(false);
		expect(isKnownCampaign("black-friday")).toBe(false);
	});
});
