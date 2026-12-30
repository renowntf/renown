import { describe, expect, test } from "bun:test";
import type {
	StaffAdmin,
	StaffAdminRequest,
	StaffAnswer,
} from "@renown/game-data";

import type { ChatResult } from "../chat/chat-api";
import { addStaffAdmin, changeStaffAdmin } from "./staff-add";

// Adding an admin who is on the list already must not replace their entry, and
// an edit must not overwrite what another admin saved meanwhile.
// Example people only.

const REQUEST: StaffAdminRequest = {
	flags: "bcd",
	immunity: 20,
	name: "Typed again",
	role: "moderator",
	servers: ["*"],
	steamId: "76561198000000001",
};
const ENTRY: StaffAdmin = {
	addedBy: "Example Owner",
	flags: "bcdefg",
	immunity: 80,
	name: "Example Admin",
	role: "admin",
	servers: ["teufort-01"],
	source: "list",
	steamId: REQUEST.steamId,
	updatedAt: "2026-12-01T12:00:00.000Z",
};

const answer = (admins: StaffAdmin[]): ChatResult<StaffAnswer> => ({
	data: {
		admins,
		bans: [],
		ipBans: [],
		log: [],
		servers: [],
		you: { flags: "z", name: "Example Owner", role: "owner", steamId: null },
	},
	ok: true,
});

/** Adds REQUEST to a list, and says what was saved. */
async function add(list: ChatResult<StaffAnswer>) {
	const saved: StaffAdminRequest[] = [];
	const added = await addStaffAdmin(REQUEST, {
		read: () => Promise.resolve(list),
		save: (admin) => {
			saved.push(admin);
			return Promise.resolve(answer([{ ...ENTRY, ...admin }]));
		},
	});
	return { added, saved };
}

describe("Add an admin of the game servers", () => {
	test("somebody on the list is found, and nothing is saved", async () => {
		const { added, saved } = await add(answer([ENTRY]));
		expect(added).toMatchObject({ admin: ENTRY, status: "listed" });
		expect(saved).toEqual([]);
	});

	test("somebody new is saved", async () => {
		const { added, saved } = await add(
			answer([{ ...ENTRY, steamId: "76561198000000002" }])
		);
		expect(added.status).toBe("saved");
		expect(saved).toEqual([{ ...REQUEST, add: true }]);
	});

	test("a site admin without an entry can get one", async () => {
		const { added, saved } = await add(answer([{ ...ENTRY, source: "site" }]));
		expect(added.status).toBe("saved");
		expect(saved).toEqual([{ ...REQUEST, add: true }]);
	});

	test("somebody another admin added in between is found too", async () => {
		const lists = [answer([]), answer([ENTRY])];
		const added = await addStaffAdmin(REQUEST, {
			read: () => Promise.resolve(lists.shift() ?? answer([])),
			save: () =>
				Promise.resolve({
					error: "This admin is on the list already. Nothing was saved.",
					ok: false,
					status: 409,
				}),
		});
		expect(added).toMatchObject({ admin: ENTRY, status: "listed" });
	});

	test("nothing is saved over a list that did not load", async () => {
		const { added, saved } = await add({
			error: "Not available",
			ok: false,
			status: 503,
		});
		expect(added).toEqual({ error: "Not available", status: "refused" });
		expect(saved).toEqual([]);
	});
});

describe("Change an admin of the game servers", () => {
	const FROM = "2026-12-01T12:00:00.000Z";
	const WORDS = "Somebody changed this admin's entry";
	const change = (list: ChatResult<StaffAnswer>) =>
		changeStaffAdmin(REQUEST, FROM, {
			read: () => Promise.resolve(list),
			save: () => Promise.resolve({ error: WORDS, ok: false, status: 409 }),
		});

	test("the save names the entry it was made from", async () => {
		const sent: StaffAdminRequest[] = [];
		const saved = await changeStaffAdmin(REQUEST, FROM, {
			read: () => Promise.resolve(answer([])),
			save: (admin) => {
				sent.push(admin);
				return Promise.resolve(answer([ENTRY]));
			},
		});
		expect(saved.status).toBe("saved");
		expect(sent).toEqual([{ ...REQUEST, from: FROM }]);
	});

	test("refused over another admin's change, it finds the entry as it is now", async () => {
		const now = { ...ENTRY, updatedAt: "2026-12-01T12:05:00.000Z" };
		expect(await change(answer([now]))).toMatchObject({
			admin: now,
			note: WORDS,
			status: "listed",
		});
	});

	test("an entry somebody removed is only said", async () => {
		const refused = { error: WORDS, status: "refused" } as const;
		expect(await change(answer([]))).toEqual(refused);
		expect(await change(answer([ENTRY]))).toEqual(refused);
	});
});
