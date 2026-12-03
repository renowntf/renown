import { describe, expect, test } from "bun:test";

import {
	type PodiumPlace,
	podiumClassOf,
	podiumInitials,
	podiumSquadMerc,
} from "./podium-places";

// Example data only.
describe("podium places", () => {
	test("initials take two letters of one word or the first of two", () => {
		expect(podiumInitials("heavyweapons")).toBe("HE");
		expect(podiumInitials("Gray Mann")).toBe("GM");
		expect(podiumInitials("__")).toBe("?");
	});

	test("a class counts only when TF2 has it", () => {
		const place = (classId: string | null): PodiumPlace => ({
			classId,
			key: "a",
			name: "A",
			plainName: "A",
			value: 1,
		});
		expect(podiumClassOf(place(" Medic "))).toBe("medic");
		expect(podiumClassOf(place("tank"))).toBeNull();
		expect(podiumClassOf(place(null))).toBeNull();
	});

	test("a squad stands up its first merc in from the start", () => {
		expect(
			podiumSquadMerc([
				{ classId: "spy", fromStart: false, steamId: "1" },
				{ classId: "heavy", fromStart: true, steamId: "2" },
			])
		).toEqual({ classId: "heavy", steamId: "2" });
		expect(
			podiumSquadMerc([{ classId: "spy", fromStart: false, steamId: "1" }])
		).toEqual({ classId: "spy", steamId: "1" });
		expect(podiumSquadMerc([{ steamId: "1" }])).toBeNull();
	});
});
