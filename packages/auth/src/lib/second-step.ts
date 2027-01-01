// Two-step sign-in: an authenticator app with recovery codes, and passkeys.
// Better Auth keeps the methods; this adds what staff need on top (the rules
// in second-step-gates.ts, "Confirm it's you" in second-step-confirm.ts).
// Codes never go out by email or text.

import { passkey } from "@better-auth/passkey";
import type { BetterAuthPlugin } from "better-auth";
import { APIError } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";

import {
	CONFIRM_PATH,
	confirmSecondStep,
	type PasskeySite,
	passkeyQuestion,
	secondStepStatus,
} from "./second-step-confirm";
import { secondStepHooks } from "./second-step-gates";
import { LOCK_SECONDS, MAX_WRONG_CODES } from "./second-step-store";

const APP_NAME = "Renown";
export const SECOND_STEP_PLUGIN = "renown-second-step";

/** The site that asks for passkeys, from its public address. */
export function passkeySite(webUrl: string): PasskeySite {
	const { hostname, origin } = new URL(webUrl);
	return { origin, rpID: hostname };
}

/** A passkey counts only when the device checked the person. */
function needPerson(isVerified: boolean | undefined) {
	if (!isVerified) {
		throw APIError.fromStatus("BAD_REQUEST", {
			message: "Use a passkey that asks for your fingerprint, face or PIN",
		});
	}
}

function secondStep(site: PasskeySite): BetterAuthPlugin {
	return {
		endpoints: {
			confirmSecondStep: confirmSecondStep(site),
			passkeyQuestion: passkeyQuestion(site),
			secondStepStatus,
		},
		hooks: secondStepHooks,
		id: SECOND_STEP_PLUGIN,
		rateLimit: [
			{ max: 5, pathMatcher: (path) => path === CONFIRM_PATH, window: 10 },
		],
		schema: {
			session: {
				fields: {
					// The one action the last confirmation is for, until it is used.
					confirmedAt: {
						input: false,
						required: false,
						returned: false,
						type: "date",
					},
					confirmedFor: {
						input: false,
						required: false,
						returned: false,
						type: "string",
					},
					// Made by the game's own window (steam-motd.ts), not by Steam's
					// sign-in page: it adds no way to sign in.
					inGame: { input: false, required: false, type: "boolean" },
					// When this session last passed the second step.
					secondStepAt: { input: false, required: false, type: "date" },
				},
			},
			twoFactor: {
				fields: {
					// The newest 30 seconds a code was used from.
					lastUsedStep: {
						defaultValue: 0,
						input: false,
						required: false,
						returned: false,
						type: "number",
					},
				},
			},
		},
		version: "0.1.0",
	};
}

/** Every plugin of the second step, for one site. */
export function secondStepPlugins(webUrl: string): BetterAuthPlugin[] {
	const site = passkeySite(webUrl);
	return [
		twoFactor({
			accountLockout: {
				durationSeconds: LOCK_SECONDS,
				maxFailedAttempts: MAX_WRONG_CODES,
			},
			// Steam accounts have no password.
			allowPasswordless: true,
			issuer: APP_NAME,
		}),
		passkey({
			authentication: {
				afterVerification: ({ verification }) =>
					needPerson(verification.authenticationInfo.userVerified),
			},
			authenticatorSelection: {
				residentKey: "preferred",
				userVerification: "required",
			},
			origin: site.origin,
			registration: {
				afterVerification: ({ verification }) =>
					needPerson(verification.registrationInfo?.userVerified),
			},
			rpID: site.rpID,
			rpName: APP_NAME,
		}),
		secondStep(site),
	];
}
