import { describe, expect, test } from "bun:test";
import type { LiveCounts, LiveServerCount } from "@renown/game-data";

import { liveServersChanged, liveServersKey } from "./live-servers-key";

// Example data only.

function server(patch: Partial<LiveServerCount> = {}): LiveServerCount {
	return {
		label: "Example server",
		map: "mvm_example",
		maxPlayers: 6,
		players: 0,
		playlistId: "missions",
		serverId: "example-1",
		...patch,
	};
}

function counts(
	servers: LiveServerCount[],
	patch: Partial<LiveCounts> = {}
): LiveCounts {
	return {
		at: "2026-12-17T00:00:00.000Z",
		inChat: 0,
		playing: 0,
		playlists: [],
		queued: 0,
		servers,
		...patch,
	};
}

describe("the server list follows the live counts", () => {
	test("a merc joining, a new map or a server coming up changes the key", () => {
		const base = liveServersKey(counts([server()]));
		expect(liveServersKey(counts([server({ players: 1 })]))).not.toBe(base);
		expect(liveServersKey(counts([server({ map: "mvm_other" })]))).not.toBe(
			base
		);
		expect(
			liveServersKey(counts([server(), server({ serverId: "example-2" })]))
		).not.toBe(base);
		expect(liveServersKey(counts([]))).not.toBe(base);
	});

	test("what the counts do not say, such as a new address, changes it too", () => {
		const before = liveServersKey(counts([server({ changedAt: 1000 })]));
		expect(liveServersKey(counts([server({ changedAt: 1000 })]))).toBe(before);
		expect(liveServersKey(counts([server({ changedAt: 2000 })]))).not.toBe(
			before
		);
		// An older API does not send it.
		expect(liveServersKey(counts([server()]))).not.toContain("undefined");
	});

	test("the queue, the chat or the order alone do not", () => {
		const two = [server(), server({ serverId: "example-2" })];
		const base = liveServersKey(counts(two));
		expect(
			liveServersKey(
				counts([...two].reverse(), {
					at: "2026-12-17T00:01:00.000Z",
					inChat: 4,
					queued: 2,
				})
			)
		).toBe(base);
	});

	test("the first counts on a page are a change like the ones after", () => {
		expect(liveServersChanged(null, "a")).toBe(true);
		expect(liveServersChanged("a", "a")).toBe(false);
		expect(liveServersChanged("a", "b")).toBe(true);
	});
});
