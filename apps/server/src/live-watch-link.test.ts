import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	downCollections,
	postJson,
	request,
	setSession,
	useRenownRoutes,
} from "./renown-routes-harness";
import { headers, merc, report, steamA } from "./live-watch-harness";

useRenownRoutes();

// "Copy watch link" on your own match: a private server's match has no
// public page, so its answer says there is no link to copy.

const SERVER = "expeditions-01";

async function ownMatch() {
	const response = await request("/api/renown/live");
	const { match } = (await response.json()) as {
		match: { serverId: string; watchable: boolean } | null;
	};
	return match;
}

async function publicMatch() {
	const response = await request(`/api/renown/watch/${SERVER}`);
	return ((await response.json()) as { match: object | null }).match;
}

describe("the watch link of your own match", () => {
	beforeEach(async () => {
		database.clear();
		downCollections.clear();
		setSystemTime();
		database.seed("account", [
			{ accountId: steamA, providerId: "steam", userId: "merc-1" },
		]);
		setSession({ user: { id: "merc-1", name: "Example Merc" } });
		const sent = await postJson(
			"/api/renown/server-live",
			report(SERVER, [merc(3, steamA)]),
			headers
		);
		expect(sent.status).toBe(202);
	});

	test("is there on a public server, whose match anyone can watch", async () => {
		expect((await ownMatch())?.watchable).toBe(true);
		expect(await publicMatch()).not.toBeNull();
	});

	test("is not there on a private server, whose match has no page", async () => {
		database.seed("renown_server_access", [
			{ _id: SERVER, allow: [steamA], private: true },
		]);
		const match = await ownMatch();
		expect(match?.serverId).toBe(SERVER);
		expect(match?.watchable).toBe(false);
		expect(await publicMatch()).toBeNull();
	});
});
