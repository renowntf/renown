import { describe, expect, test } from "bun:test";
import type {
	StaffAdmin,
	StaffAdminRequest,
	StaffAnswer,
} from "@renown/game-data";

import type { ChatResult } from "../chat/chat-api";
import { addStaffAdmin } from "./staff-add";

// Adding an admin who is on the list already must not replace their entry.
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
		expect(added.status).toBe("added");
		expect(saved).toEqual([REQUEST]);
	});

	test("a site admin without an entry can get one", async () => {
		const { added, saved } = await add(answer([{ ...ENTRY, source: "site" }]));
		expect(added.status).toBe("added");
		expect(saved).toEqual([REQUEST]);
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
