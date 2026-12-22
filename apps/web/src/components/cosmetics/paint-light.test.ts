import { expect, test } from "bun:test";

import { isLightPaint, QUALITY_INK } from "./types";

test("a light paint gets the dark plate on cream, a dark one stays plain", () => {
	expect(isLightPaint("#e7b53b")).toBe(true);
	expect(isLightPaint("#e6e6e6")).toBe(true);
	expect(isLightPaint(QUALITY_INK.unique)).toBe(true);
	expect(isLightPaint("#141414")).toBe(false);
	expect(isLightPaint("#424f3b")).toBe(false);
	expect(isLightPaint("#b8383b")).toBe(false);
});
