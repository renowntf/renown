import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { settleRegistrations, useSteamRegistrar } from "./auto-register";
import {
	database,
	makePayload,
	postJson,
	request,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Every merc who joins a game server is registered with Renown: a site
// account for their Steam ID and a place on the enlistment list, with no
// sign-in on renown.tf first. Example Steam IDs only.

useRenownRoutes();

describe("Registering on joining a server", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	let made: string[] = [];
	const accounts = new Map<string, { id: string; name: string }>();

	beforeEach(() => {
		database.clear();
		made = [];
		accounts.clear();
		useSteamRegistrar((steamId) => {
			let account = accounts.get(steamId);
			if (!account) {
				account = { id: `user-${steamId.slice(-4)}`, name: "Example Merc" };
				accounts.set(steamId, account);
				made.push(steamId);
			}
			return Promise.resolve(account);
		});
	});

	afterEach(() => {
		useSteamRegistrar(null);
	});

	async function join(steamId: string): Promise<void> {
		const query = new URLSearchParams({ serverId: "expeditions-01", steamId });
		await request(`/api/renown/player-config?${query}`, { headers });
		await settleRegistrations();
	}

	test("a new merc gets an account and a recruit number on joining", async () => {
		await join("76561198000000101");
		expect(made).toEqual(["76561198000000101"]);
		const listed = database.documents("renown_enlistments") as Array<
			Record<string, unknown>
		>;
		expect(listed).toHaveLength(1);
		expect(listed[0]).toMatchObject({
			_id: "user-0101",
			email: null,
			name: "Example Merc",
			number: 1,
			steamId: "76561198000000101",
		});
	});

	test("the newest Steam accounts are registered, a bad ID is not", async () => {
		await join("76561200000000101");
		await join("76561210000000101");
		expect(made).toEqual(["76561200000000101"]);
	});

	test("joining again makes nothing new and keeps the number", async () => {
		await join("76561198000000101");
		await join("76561198000000102");
		await join("76561198000000101");
		expect(made).toEqual(["76561198000000101", "76561198000000102"]);
		const numbers = (
			database.documents("renown_enlistments") as Array<{
				_id: string;
				number: number;
			}>
		)
			.sort((a, b) => a._id.localeCompare(b._id))
			.map((row) => [row._id, row.number]);
		expect(numbers).toEqual([
			["user-0101", 1],
			["user-0102", 2],
		]);
	});

	test("a merc who enlisted on the site keeps their enlistment", async () => {
		accounts.set("76561198000000103", {
			id: "site-user",
			name: "Example Merc",
		});
		database.seed("renown_enlistments", [
			{
				_id: "site-user",
				email: "merc@example.com",
				enlistedAt: new Date("2026-11-30T00:00:00.000Z"),
				name: "Example Merc",
				number: 7,
				region: "eu",
				steamId: "76561198000000103",
				updatedAt: new Date("2026-11-30T00:00:00.000Z"),
			},
		]);
		await join("76561198000000103");
		const listed = database.documents("renown_enlistments") as Array<
			Record<string, unknown>
		>;
		expect(listed).toHaveLength(1);
		expect(listed[0]).toMatchObject({
			email: "merc@example.com",
			number: 7,
			region: "eu",
		});
	});

	test("a merc already on a server registers on their next sync", async () => {
		const payload = makePayload({ steamId: "76561198000000104" });
		await postJson("/api/renown/server-sync", payload, headers);
		await settleRegistrations();
		expect(made).toContain("76561198000000104");
	});

	test("no account for an ID that is not a real Steam account", async () => {
		await join("12345678901234567");
		expect(made).toEqual([]);
		expect(database.documents("renown_enlistments")).toHaveLength(0);
	});
});
