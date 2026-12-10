// Australium bars are Renown's one currency: an amount is the bar and a whole
// number, read out in words, never a fraction or a metal.

import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { BAR_ART, BarAmount, barsLabel, barsShort } from "./tf-backpack-art";

describe("Australium bars", () => {
	test("reads out whole bars, one bar singular", () => {
		expect(barsLabel(1)).toBe("1 Australium bar");
		expect(barsLabel(12)).toBe("12 Australium bars");
		expect(barsLabel(1500)).toBe("1,500 Australium bars");
	});

	test("the short form, where space is tight", () => {
		expect(barsShort(1)).toBe("1 bar");
		expect(barsShort(1350)).toBe("1,350 bars");
		expect(barsShort(-2)).toBe("0 bars");
	});

	test("never shows a fraction or a negative amount", () => {
		expect(barsLabel(2.6)).toBe("3 Australium bars");
		expect(barsLabel(-4)).toBe("0 Australium bars");
		expect(barsLabel(Number.NaN)).toBe("0 Australium bars");
	});

	test("an amount is the bar icon and the number", () => {
		const html = renderToStaticMarkup(<BarAmount amount={12} />);
		expect(html).toContain('aria-label="12 Australium bars"');
		expect(html).toContain('class="tf-bar"');
		expect(html).toContain("<b>12</b>");
		expect(html).not.toMatch(/metal|scrap|refined|reclaimed/i);
	});

	test("the icon is the game's gold bar", () => {
		expect(BAR_ART).toBe("/assets/tf2/australium-bar.webp");
	});
});
