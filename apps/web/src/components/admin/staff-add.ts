// Saving an admin of the game servers. Somebody who is on the list already is
// found, never replaced: the list is read first, and the API refuses the save
// when another admin added or changed them in between. No markup.

import type {
	StaffAdmin,
	StaffAdminRequest,
	StaffAnswer,
} from "@renown/game-data";

import type { ChatResult } from "../chat/chat-api";

export type SavedAdmin =
	| { admin: StaffAdmin; note?: string; status: "listed"; view: StaffAnswer }
	| { status: "saved"; view: StaffAnswer }
	| { error: string; status: "refused" };

interface Calls {
	read: () => Promise<ChatResult<StaffAnswer>>;
	save: (admin: StaffAdminRequest) => Promise<ChatResult<StaffAnswer>>;
}

/** The entry with this Steam ID, when the list has one. */
function listedIn(view: StaffAnswer, steamId: string) {
	const admin = view.admins.find(
		(entry) => entry.source === "list" && entry.steamId === steamId
	);
	return admin ? { admin, status: "listed" as const, view } : null;
}

/** Adds `admin`, or finds their entry. A site admin stands in the list as an
 * owner without an entry of their own, and can still get one. */
export async function addStaffAdmin(
	admin: StaffAdminRequest,
	{ read, save }: Calls
): Promise<SavedAdmin> {
	const list = await read();
	if (!list.ok) {
		return { error: list.error, status: "refused" };
	}
	const listed = listedIn(list.data, admin.steamId);
	if (listed) {
		return listed;
	}
	const saved = await save({ ...admin, add: true });
	if (saved.ok) {
		return { status: "saved", view: saved.data };
	}
	const newer = saved.status === 409 ? await read() : null;
	return (
		(newer?.ok ? listedIn(newer.data, admin.steamId) : null) ?? {
			error: saved.error,
			status: "refused",
		}
	);
}

/** Changes the entry the form was opened with. When another admin changed it
 * since, it answers the entry as it is now, and nothing was saved. */
export async function changeStaffAdmin(
	admin: StaffAdminRequest,
	from: string,
	{ read, save }: Calls
): Promise<SavedAdmin> {
	const saved = await save({ ...admin, from });
	if (saved.ok) {
		return { status: "saved", view: saved.data };
	}
	const list = saved.status === 409 ? await read() : null;
	const now = list?.ok ? listedIn(list.data, admin.steamId) : null;
	return now && now.admin.updatedAt !== from
		? { ...now, note: saved.error }
		: { error: saved.error, status: "refused" };
}
