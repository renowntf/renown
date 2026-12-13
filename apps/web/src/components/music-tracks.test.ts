import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
	ALL_TRACKS,
	pickTrack,
	trackFitsPlace,
	trackFitsTheme,
} from "./music-tracks";

/** A fixed sequence standing in for Math.random. */
function sequence(...values: number[]): () => number {
	let index = 0;
	return () => {
		const value = values[index % values.length] ?? 0;
		index += 1;
		return value;
	};
}

describe("menu music", () => {
	test("every track has its file in public/assets/music", () => {
		const folder = join(import.meta.dir, "../../public/assets/music");
		const missing = ALL_TRACKS.filter(
			(track) => !existsSync(join(folder, `${track.id}.mp3`))
		);
		expect(missing).toEqual([]);
		expect(ALL_TRACKS.length).toBe(47);
	});

	test("Halloween plays only Halloween music", () => {
		for (let roll = 0; roll < 1; roll += 0.05) {
			const track = pickTrack("halloween", [], () => roll);
			expect(track.id.startsWith("halloween-")).toBe(true);
		}
	});

	test("the everyday theme plays only the menu themes", () => {
		for (let roll = 0; roll < 1; roll += 0.05) {
			expect(pickTrack("foundry", [], () => roll).id).toStartWith("menu-");
		}
	});

	test("winter and summer mix in their own piece", () => {
		expect(pickTrack("winter", [], sequence(0.1)).id).toBe("winter-cossack");
		expect(pickTrack("winter", [], sequence(0.9, 0)).id).toBe("menu-01");
		expect(pickTrack("summer", [], sequence(0.1)).id).toBe("summer-mannrobics");
	});

	test("the seasonal piece never plays twice in a row", () => {
		const track = pickTrack("winter", ["winter-cossack"], sequence(0, 0));
		expect(track.id).toStartWith("menu-");
	});

	test("recent tracks are skipped while others are left", () => {
		const recent = ["menu-01", "menu-02", "menu-03"];
		expect(pickTrack("foundry", recent, () => 0).id).toBe("menu-04");
		// Four Halloween tracks: with all four recent, the last one still waits.
		const all = [
			"halloween-haunted",
			"halloween-misfortune",
			"halloween-bump",
			"halloween-carousel",
		];
		expect(pickTrack("halloween", all, () => 0.99).id).not.toBe(
			"halloween-carousel"
		);
	});

	test("the ConTracker plays only its own radio, in every season", () => {
		for (const theme of ["foundry", "halloween", "winter"] as const) {
			for (let roll = 0; roll < 1; roll += 0.05) {
				const track = pickTrack(theme, [], () => roll, "contracker");
				expect(track.id).toStartWith("contracker-");
				expect(trackFitsPlace(track, theme, "contracker")).toBe(true);
				expect(trackFitsPlace(track, theme, "menu")).toBe(false);
			}
		}
		const menu = { id: "menu-07", title: "Main menu theme 7" };
		expect(trackFitsPlace(menu, "foundry", "contracker")).toBe(false);
		expect(trackFitsPlace(menu, "foundry", "menu")).toBe(true);
	});

	test("a track that does not fit the new season gives way", () => {
		const menu = { id: "menu-07", title: "Main menu theme 7" };
		const cossack = { id: "winter-cossack", title: "Cossack Sandvich" };
		expect(trackFitsTheme(menu, "winter")).toBe(true);
		expect(trackFitsTheme(menu, "halloween")).toBe(false);
		expect(trackFitsTheme(cossack, "foundry")).toBe(false);
	});
});
