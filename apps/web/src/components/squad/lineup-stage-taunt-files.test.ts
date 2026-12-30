import { describe, expect, test } from "bun:test";
import { AnimationClip } from "three";

import {
	latestTaunt,
	type StageTaunt,
	type TauntMerc,
	tauntClips,
} from "./lineup-stage-taunts";

// Taunt files that come late or not at all, with no stage and no real files.

interface TauntFile {
	animations: AnimationClip[];
}

const file = (name: string): TauntFile => ({
	animations: [new AnimationClip(name, 1, [])],
});
const taunt = (name: string): StageTaunt => ({ file: name, seconds: 0 });
const merc = (): TauntMerc => ({
	classId: "scout",
	clips: [],
	holdsAsStock: true,
});

/** A loader whose files land when the test says so. */
function slowFiles() {
	const land = new Map<string, () => void>();
	return {
		land: (url: string) => land.get(url)?.(),
		loadAsync: (url: string) =>
			new Promise<TauntFile>((resolve) => {
				land.set(url, () => resolve(file(url)));
			}),
	};
}

describe("a taunt picked while another one is still downloading", () => {
	test("is not cut off when the first one's file lands", async () => {
		const files = slowFiles();
		const tauntOf = latestTaunt(tauntClips(files));
		const you = merc();
		const first = tauntOf(you, taunt("slow"));
		const second = tauntOf(you, taunt("ready"));
		files.land("ready");
		expect((await second)?.clip.name).toBe("ready");
		files.land("slow");
		expect(await first).toBeNull();
	});

	test("does not lose the first one when its own file is missing", async () => {
		const files = slowFiles();
		const tauntOf = latestTaunt(
			tauntClips({
				loadAsync: (url) =>
					url === "missing"
						? Promise.reject(new Error("offline"))
						: files.loadAsync(url),
			})
		);
		const you = merc();
		const first = tauntOf(you, taunt("slow"));
		expect(await tauntOf(you, taunt("missing"))).toBeNull();
		files.land("slow");
		expect((await first)?.clip.name).toBe("slow");
	});

	test("changes nothing for another merc: partners both play", async () => {
		const files = slowFiles();
		const tauntOf = latestTaunt(tauntClips(files));
		const both = [
			tauntOf(merc(), taunt("partner")),
			tauntOf(merc(), taunt("partner")),
		];
		files.land("partner");
		const names = (await Promise.all(both)).map((found) => found?.clip.name);
		expect(names).toEqual(["partner", "partner"]);
	});
});

test("a taunt whose file failed is downloaded again on the next press", async () => {
	let asked = 0;
	const clipOf = tauntClips({
		loadAsync: (url) => {
			asked += 1;
			return asked === 1
				? Promise.reject(new Error("offline"))
				: Promise.resolve(file(url));
		},
	});
	const you = merc();
	expect(await clipOf(you, taunt("conga"))).toBeNull();
	expect((await clipOf(you, taunt("conga")))?.clip.name).toBe("conga");
	// Once it is there it is kept.
	await clipOf(you, taunt("conga"));
	expect(asked).toBe(2);
});
