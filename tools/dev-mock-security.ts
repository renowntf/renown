// The security page in the mock API (see dev-mock-api.ts). Example data only:
// the example merc has an authenticator app, no password and no passkey, so
// one press of "New recovery codes" shows ten example codes.
//
//   GET  /api/auth/second-step/status
//   GET  /api/auth/passkey/list-user-passkeys
//   POST /api/auth/two-factor/generate-backup-codes

import type { SecondStepStatus } from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";

/** EXAMPLE DATA: codes that work nowhere. */
const CODES: readonly string[] = Array.from(
	{ length: 10 },
	(_, index) => `EXMPL-CODE${index}`
);

const STATUS: SecondStepStatus = {
	codesLeft: CODES.length,
	hasPassword: false,
	methods: { app: true, passkeys: 0 },
	passed: true,
	signInAgain: false,
};

const ANSWERS: Readonly<Record<string, unknown>> = {
	"/api/auth/passkey/list-user-passkeys": [],
	"/api/auth/second-step/status": STATUS,
	"/api/auth/two-factor/generate-backup-codes": { backupCodes: CODES },
};

/** Answers one of the security page's paths, or null for another one. */
export function handleMockSecurity(
	pathname: string,
	signedIn: boolean
): MockAnswer | null {
	if (!(pathname in ANSWERS)) {
		return null;
	}
	return signedIn
		? ok(ANSWERS[pathname])
		: refuse("Authentication required", 401);
}
