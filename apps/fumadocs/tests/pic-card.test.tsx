/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PicCard } from "../src/components/field-guide";
import { cardSizes } from "../src/lib/site-art";

// A card on a phone is about 200 pixels wide and its photo up to 1920, so the
// photo comes in the width it is shown at (issue #783).

const PHOTO = "/assets/maps/backgrounds/mannhattan-1.webp";

describe("the photo of a picture card", () => {
	test("offers renown.tf's smaller copies, and the original to old browsers", () => {
		const html = renderToStaticMarkup(<PicCard art={PHOTO} title="Records" />);
		expect(html).toContain(`src="https://renown.tf${PHOTO}"`);
		expect(html).toContain(
			"https://renown.tf/pictures/docs/picture.webp?url=%2Fassets%2Fmaps%2Fbackgrounds%2Fmannhattan-1.webp&amp;w=640&amp;q=75 640w"
		);
		expect(html).toContain('sizes="(max-width: 640px) 50vw, 400px"');
		expect(html).toContain('loading="lazy"');
	});

	test("asks only for widths the site's resizer answers", () => {
		// images.imageSizes and images.deviceSizes, which apps/web leaves as
		// Next has them.
		const answered = [
			32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048,
			3840,
		];
		const widths = [...(cardSizes(PHOTO).srcSet ?? "").matchAll(/&w=(\d+)&/g)];
		expect(widths.length).toBeGreaterThan(0);
		for (const [, width] of widths) {
			expect(answered).toContain(Number(width));
		}
	});

	test("a cut-out picture stays as it is, and so does art from elsewhere", () => {
		const html = renderToStaticMarkup(
			<PicCard
				art="/assets/renown/medals/tank-buster.webp"
				fit="contain"
				title="Contracts"
			/>
		);
		expect(html).not.toContain("srcset");
		expect(html).not.toContain("srcSet");
		expect(cardSizes("/assets/art/season-pass/stamp-holly.svg")).toEqual({});
		expect(cardSizes("https://example.com/a.webp")).toEqual({});
	});
});
