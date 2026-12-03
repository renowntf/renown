import { describe, expect, test } from "bun:test";
import {
	EVERGREEN_RENOWN_TO_ALCHEMY,
	TENTPOLES,
	xpromoUrl,
} from "@renown/game-data";

import {
	isXpromoSurface,
	localPromo,
	parsePromo,
	surfacePromoPath,
	xpromoClickBody,
	xpromoDismissKey,
} from "@/components/xpromo-data";

const SMISSMAS_DAY = new Date("2026-12-10T12:00:00Z");
const QUIET_DAY = new Date("2026-11-15T12:00:00Z");

const apiPromo = {
	body: "Give your squad a server for Smissmas. Host one on Alchemy.",
	campaign: "smissmas-2026",
	cta: "Host a server",
	headline: "A server for Smissmas",
	loud: true,
	url: "https://alchemy.titan.tf/?utm_source=renown&utm_medium=renown-banner&utm_campaign=smissmas-2026",
};

describe("parsePromo", () => {
	test("reads the API's promo for one surface", () => {
		const promo = parsePromo({ promo: apiPromo }, "renown-banner");
		expect(promo).toEqual({
			campaign: "smissmas-2026",
			copy: {
				body: apiPromo.body,
				cta: apiPromo.cta,
				headline: apiPromo.headline,
				surfaces: ["renown-banner"],
				url: apiPromo.url,
			},
			loud: true,
		});
	});

	test("keeps the API's UTM tags when the link is built", () => {
		const promo = parsePromo({ promo: apiPromo }, "renown-banner");
		if (!promo) {
			throw new Error("expected a promo");
		}
		expect(xpromoUrl(promo, "renown-banner")).toBe(apiPromo.url);
	});

	test("a null promo means the surface shows nothing", () => {
		expect(parsePromo({ promo: null }, "renown-banner")).toBeNull();
	});

	test("a broken answer falls back to the bundled calendar", () => {
		expect(parsePromo(null, "renown-footer")).toBeUndefined();
		expect(parsePromo({ tentpoles: [] }, "renown-footer")).toBeUndefined();
		expect(parsePromo({ promo: "soon" }, "renown-footer")).toBeUndefined();
		expect(
			parsePromo({ promo: { ...apiPromo, headline: " " } }, "renown-banner")
		).toBeUndefined();
		expect(
			parsePromo({ promo: { ...apiPromo, loud: "yes" } }, "renown-banner")
		).toBeUndefined();
		expect(
			parsePromo(
				{ promo: { ...apiPromo, campaign: "Smissmas 2026!" } },
				"renown-banner"
			)
		).toBeUndefined();
	});

	test("never keeps a link that is not a web address", () => {
		expect(
			parsePromo(
				{ promo: { ...apiPromo, url: "javascript:alert(1)" } },
				"renown-banner"
			)
		).toBeUndefined();
	});
});

describe("localPromo", () => {
	test("quiet cards and footer show the evergreen copy outside a tentpole", () => {
		for (const surface of [
			"renown-play-card",
			"renown-run-report",
			"renown-footer",
		] as const) {
			const promo = localPromo(surface, QUIET_DAY);
			expect(promo?.campaign).toBe("evergreen");
			expect(promo?.loud).toBe(false);
			expect(promo?.copy).toBe(EVERGREEN_RENOWN_TO_ALCHEMY);
		}
	});

	test("the banner shows nothing outside a tentpole", () => {
		expect(localPromo("renown-banner", QUIET_DAY)).toBeNull();
	});

	test("the banner is loud during Smissmas, the cards stay quiet", () => {
		const banner = localPromo("renown-banner", SMISSMAS_DAY);
		expect(banner?.campaign).toBe("smissmas-2026");
		expect(banner?.loud).toBe(true);
		expect(localPromo("renown-play-card", SMISSMAS_DAY)?.loud).toBe(false);
	});

	test("Smissmas starts on 1 December", () => {
		expect(
			localPromo("renown-banner", new Date("2026-11-30T23:59:59Z"))
		).toBeNull();
		expect(
			localPromo("renown-banner", new Date("2026-12-01T00:00:00Z"))?.campaign
		).toBe("smissmas-2026");
	});

	test("links carry UTM tags for the surface", () => {
		const promo = localPromo("renown-footer", QUIET_DAY);
		if (!promo) {
			throw new Error("expected a promo");
		}
		const url = new URL(xpromoUrl(promo, "renown-footer"));
		expect(url.origin).toBe("https://alchemy.titan.tf");
		expect(url.searchParams.get("utm_source")).toBe("renown");
		expect(url.searchParams.get("utm_medium")).toBe("renown-footer");
		expect(url.searchParams.get("utm_campaign")).toBe("evergreen");
	});

	test("site copy has no em dashes and one body line", () => {
		const copies = [
			EVERGREEN_RENOWN_TO_ALCHEMY,
			...TENTPOLES.flatMap((tentpole) =>
				tentpole.renown ? [tentpole.renown] : []
			),
		];
		for (const copy of copies) {
			for (const line of [copy.headline, copy.body, copy.cta]) {
				expect(line).not.toContain("\u2014");
				expect(line).not.toContain("\n");
			}
		}
	});
});

describe("xpromo helpers", () => {
	test("asks the API for one surface", () => {
		expect(surfacePromoPath("renown-play-card")).toBe(
			"/api/renown/tentpoles?surface=renown-play-card"
		);
	});

	test("knows the surfaces from the calendar", () => {
		expect(isXpromoSurface("renown-footer")).toBe(true);
		expect(isXpromoSurface("renown-popup")).toBe(false);
	});

	test("reports a click as surface and campaign", () => {
		expect(
			JSON.parse(xpromoClickBody("renown-play-card", "evergreen"))
		).toEqual({
			campaign: "evergreen",
			surface: "renown-play-card",
		});
	});

	test("remembers a closed banner per campaign", () => {
		expect(xpromoDismissKey("smissmas-2026")).not.toBe(
			xpromoDismissKey("smissmas-2027")
		);
	});
});
