// Two-step sign-in for staff: the words the API and the site share. The API
// checks every admin route (apps/server second-step-guard.ts); the site only
// shows what the API asks for.
//
// - Every staff role needs an authenticator app or a passkey, and passes it
//   once per sign-in before any admin page or route opens.
// - A critical action asks again, then not for 30 minutes on that session.
// - Changing a role, resetting someone's two-step sign-in, changing one's own
//   ways in and changing the sign-in email ask every time.
// - Players may set it up too; nothing asks them to.

import { isRecord } from "./lib/numbers";

/** How the API says which step is missing. Sent as `code` with a 403. */
export const SECOND_STEP_CODES = {
	/** Pass the second step again. With an `action` it counts for that only. */
	confirm: "confirm_it_is_you",
	/** Set up on the account, not passed on this session yet. */
	needed: "second_step_needed",
	/** No authenticator and no passkey on a staff account. */
	setup: "second_step_setup",
	/** Adding the first one needs a sign-in from the last hour. */
	signInAgain: "sign_in_again",
} as const;
export type SecondStepCode =
	(typeof SECOND_STEP_CODES)[keyof typeof SECOND_STEP_CODES];

/** How long one confirmation covers critical actions. It does not slide. */
export const CONFIRM_QUIET_MS = 30 * 60_000;
/** How long a confirmation for one named action waits to be used, once. */
export const CONFIRM_ONCE_MS = 2 * 60_000;
/** How fresh a sign-in must be to add the first authenticator or passkey. */
export const FRESH_SIGN_IN_MS = 60 * 60_000;

/** The actions that ask every time, each bound to what it changes. */
export const confirmActions = {
	email: "email",
	/** The account's own authenticator, passkeys and recovery codes. */
	methods: "methods",
	reset: (userId: string) => `reset:${userId}`,
	role: (userId: string) => `role:${userId}`,
	serverAdmin: (steamId: string) => `server-admin:${steamId}`,
} as const;

/** What a confirmation may be asked for. */
export const CONFIRM_ACTION_PATTERN =
	/^(?:email|methods|(?:reset|role|server-admin):[A-Za-z0-9_:-]{1,64})$/;

/** The days existing staff have to set it up. */
export interface StaffStepNotice {
	/** From here, admin pages and routes stay shut without it. */
	closesAt: string;
	/** Staff made after this moment set it up first. */
	startsAt: string;
}

/** The notice in force. With null, nobody is asked to set it up. */
export const STAFF_STEP_NOTICE: StaffStepNotice | null = {
	closesAt: "2026-12-25T11:00:00.000Z",
	startsAt: "2026-12-22T11:00:00.000Z",
};

export type StaffStepPhase = "closed" | "notice" | "off";

/** Where the change is at a moment. */
export function staffStepPhase(
	now: number,
	notice: StaffStepNotice | null
): StaffStepPhase {
	if (!notice || now < Date.parse(notice.startsAt)) {
		return "off";
	}
	return now < Date.parse(notice.closesAt) ? "notice" : "closed";
}

/** A refusal that asks for a step, as the site reads it from an answer. */
export interface SecondStepAsk {
	/** Set when the confirmation counts for this one action only. */
	action: string | null;
	code: SecondStepCode;
}

const CODES: readonly string[] = Object.values(SECOND_STEP_CODES);

/** The step a refused call asks for, or null when it was refused for else. */
export function parseSecondStepAsk(
	status: number,
	body: unknown
): SecondStepAsk | null {
	if (
		!(
			status === 403 &&
			isRecord(body) &&
			typeof body.code === "string" &&
			CODES.includes(body.code)
		)
	) {
		return null;
	}
	return {
		action:
			typeof body.action === "string" &&
			CONFIRM_ACTION_PATTERN.test(body.action)
				? body.action
				: null,
		code: body.code as SecondStepCode,
	};
}

/** The ways an account can pass the second step. */
export interface SecondStepMethods {
	/** An authenticator app. */
	app: boolean;
	passkeys: number;
}

/** Whether an account has any way to pass the second step. */
export function hasSecondStep(methods: SecondStepMethods): boolean {
	return methods.app || methods.passkeys > 0;
}

/** The answer of GET /api/auth/second-step/status, for the signed-in account. */
export interface SecondStepStatus {
	/** Recovery codes not used yet; null without an authenticator. */
	codesLeft: number | null;
	/** True when setting it up needs the account's password. */
	hasPassword: boolean;
	methods: SecondStepMethods;
	/** True when this session has passed the second step. */
	passed: boolean;
	/** True when the sign-in is too old to add the first one. */
	signInAgain: boolean;
}

/** The status answer, or null when it is not one. */
export function parseSecondStepStatus(value: unknown): SecondStepStatus | null {
	if (!(isRecord(value) && isRecord(value.methods))) {
		return null;
	}
	const { passkeys } = value.methods;
	return {
		codesLeft: typeof value.codesLeft === "number" ? value.codesLeft : null,
		hasPassword: value.hasPassword === true,
		methods: {
			app: value.methods.app === true,
			passkeys: typeof passkeys === "number" && passkeys > 0 ? passkeys : 0,
		},
		passed: value.passed === true,
		signInAgain: value.signInAgain === true,
	};
}
