import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { BOT_TIERS } from "./bot-tiers";
import {
	chatColourTokens,
	REWARD_QUALITIES,
	renderTf2ColoursCss,
	renderTf2ColoursInclude,
	rewardColour,
	TF2_GRADE_COLOURS,
	TF2_QUALITY_COLOURS,
	TITAN_BLUE,
} from "./tf2-colours";
import { TOKEN_TIERS } from "./tokens";

const ROOT = join(import.meta.dir, "..", "..", "..");
const INCLUDE = join(
	ROOT,
	"game/tf/addons/sourcemod/scripting/include/renown_colours.inc"
);
const CSS = join(ROOT, "apps/web/src/styles/base/tf2-colours.css");

describe("TF2 colours", () => {
	test("the grades match the TF2 wiki", () => {
		expect(TF2_GRADE_COLOURS).toEqual({
			civilian: "#B0C3D9",
			freelance: "#5E98D9",
			mercenary: "#4B69FF",
			commando: "#8847FF",
			assassin: "#D32CE6",
			elite: "#EB4B4B",
		});
	});

	test("the qualities match the TF2 wiki", () => {
		expect(TF2_QUALITY_COLOURS.unique).toBe("#FFD700");
		expect(TF2_QUALITY_COLOURS.strange).toBe("#CF6A32");
		expect(TF2_QUALITY_COLOURS.genuine).toBe("#4D7455");
		expect(TF2_QUALITY_COLOURS.vintage).toBe("#476291");
		expect(TF2_QUALITY_COLOURS.unusual).toBe("#8650AC");
		expect(TF2_QUALITY_COLOURS.haunted).toBe("#38F3AB");
		expect(TF2_QUALITY_COLOURS.collectors).toBe("#AA0000");
		expect(TF2_QUALITY_COLOURS.decorated).toBe("#FAFAFA");
		expect(TF2_QUALITY_COLOURS.selfmade).toBe("#70B04A");
		expect(TF2_QUALITY_COLOURS.community).toBe("#70B04A");
		expect(TF2_QUALITY_COLOURS.valve).toBe("#A50F79");
		expect(TITAN_BLUE).toBe("#4BDEFF");
	});

	test("tokens and robot tiers wear their grade", () => {
		for (const tier of TOKEN_TIERS) {
			expect(tier.color).toBe(TF2_GRADE_COLOURS[tier.id]);
		}
		for (const tier of BOT_TIERS) {
			expect(tier.color).toBe(TF2_GRADE_COLOURS[tier.id]);
		}
	});

	test("rewards wear a TF2 quality, never a generic green", () => {
		for (const kind of Object.keys(REWARD_QUALITIES)) {
			const colour = rewardColour(kind as keyof typeof REWARD_QUALITIES);
			expect(Object.values(TF2_QUALITY_COLOURS) as string[]).toContain(colour);
			expect(colour).not.toBe("#99CC66");
		}
	});

	test("chat tokens are plain lowercase words, each once", () => {
		const names = chatColourTokens().map(([name]) => name);
		expect(new Set(names).size).toBe(names.length);
		for (const name of names) {
			expect(name).toMatch(/^[a-z]+$/);
		}
	});

	test("the plugin include is the one written from this map", () => {
		expect(readFileSync(INCLUDE, "utf8")).toBe(renderTf2ColoursInclude());
	});

	test("the site's CSS is the one written from this map", () => {
		expect(readFileSync(CSS, "utf8")).toBe(renderTf2ColoursCss());
	});

	test("a Freelance token line is Freelance blue in game", () => {
		expect(renderTf2ColoursInclude()).toContain(
			'ReplaceString(text, maxlen, "{freelance}", colored ? "\\x075E98D9" : "");'
		);
	});
});
