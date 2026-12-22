// What the two-step sign-in tests hold in their hands: an authenticator app,
// a passkey, and the clock.

import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { expect, setSystemTime } from "bun:test";
import {
	database,
	PASSWORD,
	post,
	sessionCookieOf,
} from "./account-linking-harness";
import { totpCode, totpStep } from "./second-step-totp";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Moves the clock, for the code under test too. */
export function wait(ms: number) {
	setSystemTime(new Date(Date.now() + ms));
}

/** Reads the secret the way an authenticator app does, from the QR address. */
function secretOf(totpUri: string): string {
	const text = new URL(totpUri).searchParams.get("secret") ?? "";
	let bits = "";
	for (const letter of text.replace(/=+$/, "")) {
		bits += BASE32.indexOf(letter).toString(2).padStart(5, "0");
	}
	const bytes = bits.match(/.{8}/g) ?? [];
	return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2))).toString();
}

/** The code the app shows right now. */
export const codeNow = (secret: string) =>
	totpCode(secret, totpStep(Date.now()));

/** Six digits that are not the code around now. */
export function wrongCode(secret: string): string {
	const step = totpStep(Date.now());
	const right = [-1, 0, 1].map((offset) => totpCode(secret, step + offset));
	return ["111111", "222222", "333333", "444444"].find(
		(code) => !right.includes(code)
	) as string;
}

export const enableApp = (cookie: string) =>
	post("/two-factor/enable", { password: PASSWORD }, cookie);

/** Sets up an authenticator; the session is a new one afterwards. */
export async function addApp(cookie: string) {
	const made = await enableApp(cookie);
	expect(made.status).toBe(200);
	const { backupCodes, totpURI } = (await made.json()) as {
		backupCodes: string[];
		totpURI: string;
	};
	const secret = secretOf(totpURI);
	const verified = await post(
		"/two-factor/verify-totp",
		{ code: codeNow(secret) },
		cookie
	);
	expect(verified.status).toBe(200);
	return {
		codes: backupCodes,
		cookie: sessionCookieOf(verified) ?? cookie,
		secret,
	};
}

export const confirm = (cookie: string, body: Record<string, unknown>) =>
	post("/second-step/confirm", body, cookie);

const sha256 = (data: Buffer | string) =>
	createHash("sha256").update(data).digest();

/** A passkey of a test device, saved on the account as if it was added. */
export function addPasskey(userId: string) {
	const { privateKey, publicKey } = generateKeyPairSync("ec", {
		namedCurve: "P-256",
	});
	const jwk = publicKey.export({ format: "jwk" });
	const cose = Buffer.concat([
		Buffer.from("a5010203262001215820", "hex"),
		Buffer.from(jwk.x ?? "", "base64url"),
		Buffer.from("225820", "hex"),
		Buffer.from(jwk.y ?? "", "base64url"),
	]);
	const id = Buffer.from(`passkey-of-${userId}`).toString("base64url");
	database.passkey.push({
		backedUp: false,
		counter: 0,
		createdAt: new Date(),
		credentialID: id,
		deviceType: "singleDevice",
		id: `row-${userId}`,
		publicKey: cose.toString("base64"),
		userId,
	});
	return {
		/** The device's answer. `person` false: it did not check who holds it. */
		answer(
			challenge: string,
			{ origin = "http://web.test", person = true } = {}
		) {
			const clientData = Buffer.from(
				JSON.stringify({ challenge, origin, type: "webauthn.get" })
			);
			const authenticator = Buffer.concat([
				sha256("web.test"),
				Buffer.from([person ? 0x05 : 0x01, 0, 0, 0, 0]),
			]);
			const signature = sign(
				"sha256",
				Buffer.concat([authenticator, sha256(clientData)]),
				privateKey
			);
			return {
				clientExtensionResults: {},
				id,
				rawId: id,
				response: {
					authenticatorData: authenticator.toString("base64url"),
					clientDataJSON: clientData.toString("base64url"),
					signature: signature.toString("base64url"),
				},
				type: "public-key",
			};
		},
	};
}
