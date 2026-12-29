import { describe, expect, test } from "bun:test";
import { TF_CLASS_IDS } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { ClassMark } from "./class-mark";
import { CLASS_ICON_MAX, classPicture, mercTeam } from "./class-mark-rules";

describe("A class's picture", () => {
	test("is the icon at the smallest sizes and the portrait above", () => {
		for (const classId of TF_CLASS_IDS) {
			expect(classPicture(classId, CLASS_ICON_MAX)?.kind).toBe("icon");
			expect(classPicture(classId, CLASS_ICON_MAX + 1)?.src).toBe(
				`/assets/renown/portraits/${classId}-red-128.webp`
			);
		}
	});

	test("takes the large file above 64 px, in the player's team", () => {
		expect(classPicture("spy", 64, "blu")?.src).toBe(
			"/assets/renown/portraits/spy-blu-128.webp"
		);
		expect(classPicture("spy", 76, "blu")?.src).toBe(
			"/assets/renown/portraits/spy-blu-512.webp"
		);
	});

	test("is nothing for a class nobody knows", () => {
		expect(classPicture("civilian", 40)).toBeNull();
	});
});

describe("The mercs' team", () => {
	test("is RED on a Mann vs. Machine map", () => {
		expect(mercTeam({ aotSide: "attack", mapId: "mvm_decoy" })).toBe("red");
	});
});

describe("The class mark", () => {
	test("names its class, unless the name is beside it", () => {
		expect(
			renderToStaticMarkup(<ClassMark classId="medic" size={36} />)
		).toContain('alt="Medic"');
		expect(
			renderToStaticMarkup(<ClassMark classId="medic" named size={36} />)
		).toContain('alt=""');
	});

	test("holds its size before the picture is there", () => {
		const html = renderToStaticMarkup(<ClassMark classId="medic" size={36} />);
		expect(html).toContain('width="36"');
		expect(html).toContain('height="36"');
	});
});