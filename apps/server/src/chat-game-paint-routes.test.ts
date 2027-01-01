import { describe, expect, test } from "bun:test";

import {
	advance,
	ben,
	database,
	request,
	send,
	syncToken,
	useChatRoutes,
} from "./chat-routes-harness";

// A two-colour name paint (Smissmas Spirit, #674) on a `!g` line: the second
// colour goes to the other game servers beside the first. The rest of the
// bridge is in chat-game-routes.test.ts. Example data.

useChatRoutes();

const TOKEN = { authorization: `Bearer ${syncToken}` };
const SERVER = "teufort-01";
const OTHER = "expeditions-01";
const SPIRIT = { nameColor: "B8383B", nameColor2: "4C6B22" };

interface GamePage {
	last: string;
	lines: Record<string, unknown>[];
}

function gameSay(text: string, look: Record<string, unknown>) {
	return send(
		"POST",
		"/api/renown/server-chat",
		{ name: ben.name, serverId: SERVER, steamId: ben.steamId, text, ...look },
		TOKEN
	);
}

async function poll(query: string): Promise<GamePage> {
	const response = await request(`/api/renown/server-chat/poll?${query}`, {
		headers: TOKEN,
	});
	expect(response.status).toBe(200);
	return (await response.json()) as GamePage;
}

describe("Chat game bridge: a name the game could not send", () => {
	test("does not cost the merc their line", async () => {
		const { data, response } = await gameSay("hello", { name: undefined });
		expect(response.status).toBe(201);
		expect(data.line).toMatchObject({ name: "Mercenary", text: "hello" });
	});
});

describe("Chat game bridge: a two-colour name", () => {
	test("both colours reach the writer's server and the others", async () => {
		const { last } = await poll(`serverId=${OTHER}`);
		advance(10);
		const { data, response } = await gameSay("merry Smissmas", SPIRIT);
		expect(response.status).toBe(201);
		expect(data.line).toMatchObject(SPIRIT);
		const page = await poll(`serverId=${OTHER}&after=${last}`);
		expect(page.lines).toHaveLength(1);
		expect(page.lines[0]).toMatchObject(SPIRIT);
	});

	test("one colour, as the plugin sent before, comes back alone", async () => {
		const { data, response } = await gameSay("hello", { nameColor: "FF4040" });
		expect(response.status).toBe(201);
		expect(data.line).toMatchObject({ nameColor: "FF4040" });
		expect(data.line).not.toHaveProperty("nameColor2");
	});

	test("a second colour without a first is not kept", async () => {
		const { data, response } = await gameSay("hello", {
			nameColor2: "4C6B22",
			title: "Robot Wrecker",
		});
		expect(response.status).toBe(201);
		expect(data.line).not.toHaveProperty("nameColor2");
	});

	test("anything but six hex digits is refused", async () => {
		for (const nameColor2 of ["#4C6B22", "team", "4C6B2", "", 5]) {
			const { response } = await gameSay("hello", { ...SPIRIT, nameColor2 });
			expect(`${nameColor2} ${response.status}`).toBe(`${nameColor2} 400`);
		}
		expect(database.documents("renown_chat_lines")).toHaveLength(0);
	});
});
