import { describe, expect, test } from "bun:test";

import { type AccountLook, type ArtChoice, meetAccount } from "./account-look";
import { DEFAULT_ART, type MapClears } from "./lobby-art";

const NO_CLEARS: MapClears = new Map();
const TWO_FORT = "lobby-menu-2fort";

function meet({
	clears = NO_CLEARS,
	copied = false,
	device = {},
	equipped = {},
	owned = [],
}: {
	clears?: MapClears | null;
	copied?: boolean;
	device?: ArtChoice;
	equipped?: ArtChoice;
	owned?: readonly string[];
}) {
	const account: AccountLook = { equipped, owned: new Set(owned) };
	return meetAccount({ account, clears, copied, device });
}

describe("the backgrounds equipped on the account", () => {
	test("show on a device that has never seen them", () => {
		expect(
			meet({
				equipped: { loading: "loading-menu-end-of-the-line", lobby: TWO_FORT },
				owned: [TWO_FORT, "loading-menu-end-of-the-line"],
			})
		).toEqual({
			look: { loading: "loading-menu-end-of-the-line", lobby: TWO_FORT },
			move: {},
		});
	});

	test("win over what the device had", () => {
		expect(
			meet({
				device: { lobby: "lobby-menu-mvm" },
				equipped: { lobby: TWO_FORT },
				owned: [TWO_FORT],
			})
		).toEqual({ look: { lobby: TWO_FORT }, move: {} });
	});

	test("with none equipped nothing changes: the standard issue", () => {
		expect(meet({})).toEqual({ look: {}, move: {} });
	});

	test("a key the site no longer has shows the standard issue", () => {
		expect(meet({ equipped: { lobby: "lobby-retired" } }).look).toEqual({
			lobby: DEFAULT_ART.lobby,
		});
	});
});

describe("a choice the device made before the account kept it", () => {
	test("is moved to the account once", () => {
		const first = meet({ device: { lobby: "lobby-menu-mvm" } });
		expect(first).toEqual({
			look: { lobby: "lobby-menu-mvm" },
			move: { lobby: "lobby-menu-mvm" },
		});
		// The device now holds a copy: nothing is moved again.
		expect(meet({ copied: true, device: first.look }).move).toEqual({});
	});

	test("a copy is dropped when the merc took it off on another device", () => {
		expect(
			meet({ copied: true, device: { lobby: TWO_FORT }, owned: [TWO_FORT] })
		).toEqual({ look: {}, move: {} });
	});

	test("the default is an empty slot, so it is not moved", () => {
		expect(meet({ device: { lobby: DEFAULT_ART.lobby } }).move).toEqual({});
	});

	test("art the merc has not bought is not moved", () => {
		expect(meet({ device: { lobby: TWO_FORT } }).move).toEqual({});
		expect(
			meet({ device: { lobby: TWO_FORT }, owned: [TWO_FORT] }).move
		).toEqual({ lobby: TWO_FORT });
	});

	test("a map view is moved with enough clears, or while they are unknown", () => {
		const device: ArtChoice = { lobby: "lobby-decoy-2" };
		expect(
			meet({ clears: new Map([["mvm_decoy", 1]]), device }).move
		).toEqual({});
		expect(
			meet({ clears: new Map([["mvm_decoy", 2]]), device }).move
		).toEqual(device);
		expect(meet({ clears: null, device }).move).toEqual(device);
	});
});
