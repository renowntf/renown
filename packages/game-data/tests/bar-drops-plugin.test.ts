import { expect, test } from "bun:test";

import { BAR_DROP_CAPS } from "../src/index";
import { defined, pluginSource } from "./plugin-source";

// The caps on bars found in a match: the API holds them, and the plugin keeps
// its own copy so a merc at a cap leaves the bar to the squad.
test("the plugin's bar drop caps are the API's", () => {
	const source = pluginSource("bar_drops.inc");
	expect(Number(defined(source, "RENOWN_BAR_DROP_PICKUP_CAP"))).toBe(
		BAR_DROP_CAPS.pickup
	);
	expect(Number(defined(source, "RENOWN_BAR_DROP_MATCH_CAP"))).toBe(
		BAR_DROP_CAPS.match
	);
	const amounts = [
		...source.matchAll(/"renown_bar_drops_(?:gold|bundle)", "(\d+)"/g),
	].map((match) => Number(match[1]));
	expect(amounts).toHaveLength(2);
	expect(Math.max(...amounts)).toBeLessThanOrEqual(BAR_DROP_CAPS.pickup);
	expect(BAR_DROP_CAPS.match).toBeLessThanOrEqual(BAR_DROP_CAPS.day);
});
