import { describe, expect, test } from "bun:test";

import { lookOf } from "./card-look";

const base = { displayName: "Example Heavy", steamId: "76561198000000011" };

describe("the merc as a profile picture (#231)", () => {
	test("the Steam picture is the default", () => {
		expect(lookOf(base, undefined, []).merc).toBeUndefined();
		expect(
			lookOf(base, { hat: "hat-bonk-helm", pose: "pose-high-five" }, []).merc
		).toBeUndefined();
	});

	test("he comes in their hat, paint and pose, before the catalog loads", () => {
		const look = lookOf(
			base,
			{
				avatar: "avatar-heavy",
				hat: "hat-officers-ushanka",
				paint: "paint-team-spirit",
				pose: "pose-schadenfreude-animated",
			},
			[]
		);
		expect(look.merc).toEqual({
			classId: "heavy",
			hat: "hat-officers-ushanka",
			paint: "paint-team-spirit",
			pose: "pose-schadenfreude-animated",
		});
	});

	test("with nothing else worn he is the class alone", () => {
		expect(lookOf(base, { avatar: "avatar-spy" }, []).merc).toEqual({
			classId: "spy",
		});
	});

	test("an id that is no picture leaves the Steam one", () => {
		expect(lookOf(base, { avatar: "avatar-tank" }, []).merc).toBeUndefined();
	});
});

describe("the title on the card", () => {
	const title = (id: string, name: string) =>
		({
			blurb: "",
			id,
			kind: "title",
			name,
			quality: "unique",
			source: { bars: 27, kind: "bars" },
		}) as const;
	const catalog = [
		title("title-custom", "Custom Title"),
		title("title-example", "Example Title"),
	];

	test("a custom title shows the merc's own words (#282)", () => {
		const words = { title: "title-custom", titleText: "Robot Repairman" };
		expect(lookOf(base, words, catalog).title).toBe("Robot Repairman");
		expect(lookOf(base, { title: "title-custom" }, catalog)).toEqual(base);
	});

	test("any other title shows its name", () => {
		const look = { title: "title-example", titleText: "Robot Repairman" };
		expect(lookOf(base, look, catalog).title).toBe("Example Title");
	});
});
