import {
	type AdminArea,
	mayOpen,
	type StaffRole,
	staffRoleOf,
} from "@renown/game-data";
import { Effect } from "effect";

import { type AppContext, refuse } from "./http";
import { Auth } from "./services/auth";

// Who may open which part of the admin portal (game-data admin-access.ts).
// An `admin` opens every area; a `mod` opens Overview, Moderation and
// Players. The role is read from the session on every request, never from
// the browser, so a role in a body or a header changes nothing.

/** The staff member behind a request. */
export interface StaffMember {
	id: string;
	name: string;
	role: StaffRole;
}

/** The staff member a session belongs to, or null for everyone else. */
export function staffOfSession(
	session: { user: unknown } | null
): StaffMember | null {
	const user = session?.user as
		| { id?: unknown; name?: unknown; role?: unknown }
		| undefined;
	const role = staffRoleOf(user?.role);
	if (!(role && typeof user?.id === "string")) {
		return null;
	}
	return {
		id: user.id,
		name: typeof user.name === "string" ? user.name : "",
		role,
	};
}

/** The staff member behind the request, or null. */
export const readStaff = Effect.fnUntraced(function* (c: AppContext) {
	const auth = yield* Auth;
	return staffOfSession(yield* auth.session(c.req.raw.headers));
});

/**
 * A 403 answer unless the signed-in account's role opens `area`. A guest,
 * a merc and a mod outside their areas all get the same answer.
 */
export const requireArea = Effect.fnUntraced(function* (
	c: AppContext,
	area: AdminArea
) {
	const staff = yield* readStaff(c);
	if (!(staff && mayOpen(staff.role, area))) {
		return yield* refuse(403, "Admin role required");
	}
	return staff;
});

/** A 403 answer unless the signed-in account is an admin or a mod. */
export const requireStaff = Effect.fnUntraced(function* (c: AppContext) {
	const staff = yield* readStaff(c);
	if (!staff) {
		return yield* refuse(403, "Admin role required");
	}
	return staff;
});
