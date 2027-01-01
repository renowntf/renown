// The auth API's two-step calls, in one place: the confirm sheet, the
// security page and the sign-in page all go through here. A call that fails
// throws an Error with words for the person: a RefusedCall when the API said
// no, another one when no answer came (change-answer.ts).

import {
	parseSecondStepAsk,
	parseSecondStepStatus,
	type SecondStepStatus,
} from "@renown/game-data";
import {
	browserSupportsWebAuthn,
	type PublicKeyCredentialCreationOptionsJSON,
	type PublicKeyCredentialRequestOptionsJSON,
	startAuthentication,
	startRegistration,
	WebAuthnError,
} from "@simplewebauthn/browser";

import { authClient } from "./auth-client";
import { RefusedCall } from "./change-answer";
import { reachRenown } from "./offline";
import { askForStep, withJson } from "./second-step";

const FALLBACK = "That did not work. Try again.";
const CLOSED_PROMPT = "The passkey prompt was closed. Try again.";
const MOST_ASKS = 2;

interface Init {
	body?: Record<string, unknown>;
	method?: "GET" | "POST";
	query?: Record<string, string>;
}

interface Refusal {
	body: unknown;
	message: string;
	status: number;
}

type Answer<T> = { data: T } | Refusal;

async function send<T>(path: string, init: Init): Promise<Answer<T>> {
	const { data, error } = await reachRenown(() =>
		authClient.$fetch<T>(path, { method: "GET", ...withJson(init) })
	);
	return error
		? { body: error, message: error.message || FALLBACK, status: error.status }
		: { data: data as T };
}

function refused({ body, message, status }: Refusal): RefusedCall {
	const code = (body as { code?: unknown } | null)?.code;
	return new RefusedCall(
		message,
		status,
		typeof code === "string" ? code : null
	);
}

/** A call to the auth API. */
export async function authCall<T>(path: string, init: Init = {}): Promise<T> {
	const answer = await send<T>(path, init);
	if ("data" in answer) {
		return answer.data;
	}
	throw refused(answer);
}

/** The same, for a call the API may want confirmed: asks, then sends again. */
export async function steppedAuthCall<T>(
	path: string,
	init: Init = {}
): Promise<T> {
	let answer = await send<T>(path, init);
	for (let asked = 0; asked < MOST_ASKS && !("data" in answer); asked += 1) {
		const ask = parseSecondStepAsk(answer.status, answer.body);
		if (!(ask && (await askForStep(ask)))) {
			break;
		}
		answer = await send<T>(path, init);
	}
	if ("data" in answer) {
		return answer.data;
	}
	throw refused(answer);
}

/** Whether this browser holds a session now; no answer counts as no. */
export async function isSignedIn(): Promise<boolean> {
	try {
		const { data } = await authClient.getSession();
		return Boolean(data?.user);
	} catch {
		return false;
	}
}

/** What a passkey prompt that did not end well means, in plain words. */
export function passkeyProblem(error: unknown): Error {
	if (
		error instanceof WebAuthnError &&
		error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED"
	) {
		return new Error("This device already has a passkey for this account.");
	}
	const name = error instanceof Error ? error.name : "";
	return new Error(
		name === "NotAllowedError" || name === "AbortError"
			? CLOSED_PROMPT
			: "This device could not use a passkey here. Try another way."
	);
}

export const canUsePasskeys = (): boolean => browserSupportsWebAuthn();

export async function readSecondStep(): Promise<SecondStepStatus> {
	const status = parseSecondStepStatus(
		await authCall<unknown>("/second-step/status")
	);
	if (!status) {
		throw new Error(FALLBACK);
	}
	return status;
}

async function answerPasskey(
	optionsJSON: PublicKeyCredentialRequestOptionsJSON
) {
	const answer = await startAuthentication({ optionsJSON }).catch(
		(error: unknown) => {
			throw passkeyProblem(error);
		}
	);
	// Not every browser can put these in JSON, and no check reads them.
	const { clientExtensionResults: _, ...response } = answer;
	return response;
}

const forAction = (action: string | null) => (action ? { action } : {});

/** Confirms with a code from the app, or with a recovery code. */
export async function confirmWithCode(
	method: "app" | "recovery",
	code: string,
	action: string | null
): Promise<void> {
	await authCall("/second-step/confirm", {
		body: { code, method, ...forAction(action) },
		method: "POST",
	});
}

/** Confirms with one of the account's passkeys. */
export async function confirmWithPasskey(action: string | null): Promise<void> {
	const options = await authCall<PublicKeyCredentialRequestOptionsJSON>(
		"/second-step/passkey-options",
		{ method: "POST" }
	);
	await authCall("/second-step/confirm", {
		body: {
			method: "passkey",
			response: await answerPasskey(options),
			...forAction(action),
		},
		method: "POST",
	});
}

/** Signs in with a passkey: the device knows which account it is for. */
export async function signInWithPasskey(): Promise<void> {
	const options = await authCall<PublicKeyCredentialRequestOptionsJSON>(
		"/passkey/generate-authenticate-options"
	);
	await authCall("/passkey/verify-authentication", {
		body: { response: await answerPasskey(options) },
		method: "POST",
	});
}

/** Makes a passkey on this device and saves it on the account. */
export async function addPasskey(name: string): Promise<void> {
	const optionsJSON =
		await steppedAuthCall<PublicKeyCredentialCreationOptionsJSON>(
			"/passkey/generate-register-options",
			{ query: { name } }
		);
	const made = await startRegistration({ optionsJSON }).catch(
		(error: unknown) => {
			throw passkeyProblem(error);
		}
	);
	const { clientExtensionResults: _, ...response } = made;
	await authCall("/passkey/verify-registration", {
		body: { name, response },
		method: "POST",
	});
}
