import {
	type AdminArea,
	mayOpen,
	type StaffRole,
	staffRoleOf,
} from "@renown/game-data";
import { Effect } from "effect";

import { type AppContext, refuse } from "./http";
import { requireRecentStep, requireStaffStep } from "./second-step-guard";
import { Auth } from "./services/auth";

// Who may open which part of the admin portal (game-data admin-access.ts).
// An `admin` opens every area; a `mod` opens Overview, Moderation and
// Players. The role is read from the session on every request, never from
// the browser, so a role in a body or a header changes nothing. Every admin
// route also passes the second step here (second-step-guard.ts).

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

/** `critical` also asks for the second step again after 30 minutes. */
export type AdminStep = "critical";

/**
 * The staff member behind the request, once `allowed` says yes to their role
 * and their second step is passed (second-step-guard.ts). A guest, a merc and
 * a mod outside their areas all get the same 403, before any question about
 * two-step sign-in.
 */
const staffBehind = Effect.fnUntraced(function* (
	c: AppContext,
	allowed: (role: StaffRole) => boolean,
	step?: AdminStep
) {
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	const staff = staffOfSession(session);
	if (!(session && staff && allowed(staff.role))) {
		return yield* refuse(403, "Admin role required");
	}
	const setUpBy = yield* requireStaffStep(session, staff.id);
	if (step === "critical") {
		yield* requireRecentStep(c, session, staff.id);
	}
	return { setUpBy, staff };
});

/** A 403 answer unless the signed-in account's role opens `area`. */
export const requireArea = Effect.fnUntraced(function* (
	c: AppContext,
	area: AdminArea,
	step?: AdminStep
) {
	return (yield* staffBehind(c, (role) => mayOpen(role, area), step)).staff;
});

/** A 403 answer unless the signed-in account has the admin role. */
export const requireAdmin = Effect.fnUntraced(function* (
	c: AppContext,
	step?: AdminStep
) {
	return (yield* staffBehind(c, (role) => role === "admin", step)).staff;
});

/**
 * A 403 answer unless the signed-in account is an admin or a mod. Also says
 * when the admin routes shut for an account with no two-step sign-in.
 */
export const requireStaff = Effect.fnUntraced(function* (c: AppContext) {
	return yield* staffBehind(c, () => true);
});
