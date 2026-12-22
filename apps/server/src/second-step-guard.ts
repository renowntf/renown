import {
	CONFIRM_QUIET_MS,
	SECOND_STEP_CODES,
	type SecondStepCode,
	staffStepPhase,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import { STAFF_ROLE_LOG } from "./admin-team-store";
import { ApiError } from "./errors";
import { type AppContext, orUnavailable, refuse } from "./http";
import { softly } from "./lib/or-default";
import {
	hasMethod,
	logSecondStep,
	takeConfirmation,
} from "./second-step-store";
import { Auth, type AuthSession } from "./services/auth";
import { Database } from "./services/database";
import { staffNotice } from "./staff-notice";

// The one guard behind every admin route (admin-access.ts calls it):
//
// - access: a staff account with an authenticator or a passkey must have
//   passed it on this session. Without one, the admin routes shut when the
//   notice ends; staff made after the notice began have no grace.
// - critical: passed within the last 30 minutes on this session.
// - always: a confirmation for this one action, used once.
//
// The session is read from the database on every request, so a reset or a
// sign-out counts at once. A database that is down answers 503: nobody gets
// in because the check could not run. Jobs and bots never pass here; they use
// their own keys (requireGameServer, the bot service token).

const UNAVAILABLE = "Two-step sign-in could not be checked. Try again.";

const MESSAGES: Readonly<Record<SecondStepCode, string>> = {
	confirm_it_is_you: "Confirm it's you to do this",
	second_step_needed: "Confirm it's you to open the admin pages",
	second_step_setup: "Set up two-step sign-in to use the admin pages",
	sign_in_again: "Sign in again to do this",
};

function ask(
	code: SecondStepCode,
	action?: string
): Effect.Effect<never, ApiError> {
	return Effect.fail(
		new ApiError({
			...(action ? { action } : {}),
			code,
			message: MESSAGES[code],
			status: 403,
		})
	);
}

interface Marks {
	id: string | null;
	/** When the second step was last passed on this session. */
	passedAt: number | null;
}

/** The second step's marks on a session. */
function marksOf(session: AuthSession): Marks {
	const row = (session as { session?: Record<string, unknown> }).session;
	const at = row?.secondStepAt;
	const passedAt =
		at instanceof Date || typeof at === "string"
			? new Date(at).getTime()
			: Number.NaN;
	return {
		id: typeof row?.id === "string" ? row.id : null,
		passedAt: Number.isFinite(passedAt) ? passedAt : null,
	};
}

/** What a staff session may do right now. */
export interface StaffStep {
	/** The step still missing, or null when the admin routes are open. */
	missing: SecondStepCode | null;
	/** When the routes shut for an account with nothing set up. */
	setUpBy: string | null;
}

const OPEN: StaffStep = { missing: null, setUpBy: null };

/** Whether this staff session may use the admin routes. */
export const readStaffStep = Effect.fnUntraced(function* (
	session: AuthSession,
	userId: string
) {
	if (marksOf(session).passedAt !== null) {
		return OPEN;
	}
	const database = yield* Database;
	const setUp = yield* database
		.run((db) => hasMethod(db, userId))
		.pipe(orUnavailable(UNAVAILABLE));
	if (setUp) {
		return { missing: SECOND_STEP_CODES.needed, setUpBy: null } as StaffStep;
	}
	const notice = staffNotice.current;
	const phase = staffStepPhase(yield* Clock.currentTimeMillis, notice);
	if (!notice || phase === "off") {
		return OPEN;
	}
	const newcomer =
		phase === "notice" &&
		(yield* database
			.run((db) =>
				db.collection(STAFF_ROLE_LOG).countDocuments({
					action: "grant_mod",
					at: { $gte: new Date(notice.startsAt) },
					"target.id": userId,
				})
			)
			.pipe(orUnavailable(UNAVAILABLE))) > 0;
	return (
		phase === "closed" || newcomer
			? { missing: SECOND_STEP_CODES.setup, setUpBy: null }
			: { missing: null, setUpBy: notice.closesAt }
	) as StaffStep;
});

/** Fails with the missing step, or answers when the routes will shut. */
export const requireStaffStep = Effect.fnUntraced(function* (
	session: AuthSession,
	userId: string
) {
	const step = yield* readStaffStep(session, userId);
	return step.missing ? yield* ask(step.missing) : step.setUpBy;
});

const note = Effect.fnUntraced(function* (
	kind: string,
	userId: string,
	action: string
) {
	const at = new Date(yield* Clock.currentTimeMillis);
	const database = yield* Database;
	yield* database
		.run((db) => logSecondStep(db, { action, at, kind, userId }))
		.pipe(softly("A critical staff action was not logged", () => undefined));
});

/**
 * For a critical action, after `requireStaffStep`: passed in the last 30
 * minutes, counted from the confirmation. An account with nothing set up only
 * gets here before the notice ends.
 */
export const requireRecentStep = Effect.fnUntraced(function* (
	c: AppContext,
	session: AuthSession,
	userId: string
) {
	const { passedAt } = marksOf(session);
	const now = yield* Clock.currentTimeMillis;
	if (passedAt !== null && now - passedAt > CONFIRM_QUIET_MS) {
		return yield* ask(SECOND_STEP_CODES.confirm);
	}
	yield* note("critical", userId, `${c.req.method} ${c.req.path}`);
});

/**
 * For an action that asks every time: uses up the confirmation given for
 * exactly this action (game-data confirmActions). Call it after the input is
 * checked, right before the write.
 */
export const requireConfirmation = Effect.fnUntraced(function* (
	c: AppContext,
	action: string
) {
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	if (!session) {
		return yield* refuse(401, "Authentication required");
	}
	const { id, passedAt } = marksOf(session);
	const now = yield* Clock.currentTimeMillis;
	if (passedAt === null) {
		// Nothing set up. Fine until the notice starts, not after.
		if (staffStepPhase(now, staffNotice.current) !== "off") {
			return yield* ask(SECOND_STEP_CODES.setup);
		}
	} else {
		const database = yield* Database;
		const confirmed =
			id !== null &&
			(yield* database
				.run((db) => takeConfirmation(db, id, action, new Date(now)))
				.pipe(orUnavailable(UNAVAILABLE)));
		if (!confirmed) {
			return yield* ask(SECOND_STEP_CODES.confirm, action);
		}
	}
	yield* note("confirmed", session.user.id, action);
});
