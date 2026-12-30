import { afterAll, beforeAll, expect, test } from "bun:test";
import { newPlayerMission } from "@renown/game-data";

import type * as Api from "./workshop-api";

// What a save and the list do when the API answers late or says no.

const ID = "abcdefghij12";
const realFetch = globalThis.fetch;
let api: typeof Api;
let status = 200;
const asked: string[] = [];

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = ((_input: URL, init?: RequestInit) => {
		asked.push(init?.method ?? "GET");
		return Promise.resolve(Response.json({ error: "No." }, { status }));
	}) as unknown as typeof fetch;
	api = await import("./workshop-api");
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

test("signed out while editing: the change waits, it is not given up", async () => {
	status = 401;
	const answer = await api.saveMission(ID, newPlayerMission(), 1);
	expect(answer).toMatchObject({ kind: "later" });
});

test("a mission that is gone takes no more saves", async () => {
	status = 404;
	expect(await api.saveMission(ID, newPlayerMission(), 1)).toMatchObject({
		kind: "refused",
		over: true,
	});
});

test("a new mission on somebody else's address needs one of its own", async () => {
	status = 404;
	expect(await api.saveMission(ID, newPlayerMission(), 0)).toMatchObject({
		kind: "taken",
	});
});

test("the list waits for the editor that closes", async () => {
	status = 200;
	asked.length = 0;
	const editor = Promise.withResolvers<void>();
	api.listAfter(editor.promise);
	const list = api.loadOwnMissions();
	await new Promise((resolve) => setTimeout(resolve, 5));
	expect(asked).toEqual([]);
	editor.resolve();
	await list;
	expect(asked).toEqual(["GET"]);
});
