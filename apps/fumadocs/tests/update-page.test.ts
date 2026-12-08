/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { SEASON_UPDATE } from "../../web/src/components/season-0/season-update";
import { MAIN_SITE_URL, UPDATE_PAGE } from "../src/lib/layout.shared";

/*
 * The manual's way to the major update page (the home card, the sidebar and
 * the footer) names the update as renown.tf does. The docs image does not
 * build apps/web, so this test holds the two together (R-23, CEO's decision
 * of 8 Dec 2026: the update is The Renown Major Update: The Foundry, never a
 * season).
 */

describe("the major update page in the manual", () => {
	test("goes by the main site's name for the update", () => {
		expect(UPDATE_PAGE).toEqual({
			href: `${MAIN_SITE_URL}${SEASON_UPDATE.href}`,
			label: SEASON_UPDATE.kicker,
			name: SEASON_UPDATE.name,
		});
		expect(`${UPDATE_PAGE.label}: ${UPDATE_PAGE.name}`).toBe(
			"The Renown Major Update: The Foundry"
		);
	});
});
