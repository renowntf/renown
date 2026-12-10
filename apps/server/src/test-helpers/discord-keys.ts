import { generateKeyPairSync, type KeyObject, sign } from "node:crypto";

// A Discord app key pair made for one test run, and the signature headers
// Discord would send with a body. Never a real app's key.

/** A key pair as the Developer Portal shows it: the public key as hex. */
export function discordKeyPair(): { privateKey: KeyObject; publicHex: string } {
	const { privateKey, publicKey } = generateKeyPairSync("ed25519");
	const der = publicKey.export({ format: "der", type: "spki" });
	return { privateKey, publicHex: der.subarray(-32).toString("hex") };
}

/** The headers Discord sends with a body, signed with `privateKey`. */
export function signedHeaders(
	privateKey: KeyObject,
	body: string,
	timestamp: string
): { "x-signature-ed25519": string; "x-signature-timestamp": string } {
	return {
		"x-signature-ed25519": sign(
			null,
			Buffer.from(timestamp + body),
			privateKey
		).toString("hex"),
		"x-signature-timestamp": timestamp,
	};
}
