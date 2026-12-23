import { confirmActions } from "@renown/game-data";

import {
	admin,
	database,
	mod,
	send,
	setSession,
} from "../chat-routes-harness";
import { SESSION_ID } from "./route-app";

// Staff sessions with and without a passed second step, for the tests of the
// guard. Example data only.

const STAFF = { admin, mod } as const;

/** Signs staff in; `secondStepAt` is when this session passed the step. */
export function signInStaff(
	role: keyof typeof STAFF,
	secondStepAt: Date | null = null
): void {
	const { id, name } = STAFF[role];
	setSession({
		session: { id: SESSION_ID, secondStepAt },
		user: { id, image: null, name, role },
	});
}

/** `seed` replaces a collection; this keeps what is in it. */
export function addRow(name: string, row: Record<string, unknown>): void {
	database.seed(name, [...database.documents(name), row]);
}

/** An authenticator on the account. */
export function seedApp(userId: string, verified = true): void {
	addRow("twoFactor", { _id: `app-${userId}`, userId, verified });
}

export function seedPasskey(userId: string): void {
	addRow("passkey", { _id: `passkey-${userId}`, userId });
}

/** "Confirm it's you", passed for one action at a moment. */
export function seedConfirmation(
	userId: string,
	confirmedFor: string,
	confirmedAt: Date
): void {
	database.seed("session", [
		{ _id: SESSION_ID, confirmedAt, confirmedFor, userId },
	]);
}

/** Adds or edits a game server admin, with the confirmation it asks for. */
export function saveAdmin(
	entry: { steamId: string } & Record<string, unknown>
) {
	const action = confirmActions.serverAdmin(entry.steamId);
	seedConfirmation(admin.id, action, new Date());
	return send("POST", "/api/renown/admin/staff/admins", entry);
}

/** Removes a game server admin, with the confirmation it asks for. */
export function removeAdmin(steamId: string) {
	seedConfirmation(admin.id, confirmActions.serverAdmin(steamId), new Date());
	return send("DELETE", `/api/renown/admin/staff/admins/${steamId}`);
}

/** What the log holds, as "kind action". */
export const stepLog = () =>
	database
		.documents("renown_second_step_log")
		.map((line) => `${line.kind} ${line.action}`);
