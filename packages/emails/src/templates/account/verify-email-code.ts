import { duration, hero, parts } from "../../kit";
import { defineAccountEmail } from "./define";
import { codeRows, hello, ignoreNote, lifetime } from "./parts";

export interface VerifyEmailCodeData {
	/** The one-time code. */
	code: string;
	/** The address to confirm. Shown back to the reader. */
	email: string;
	expiresInMinutes: number;
}

/** Confirm an address by typing a code (email OTP verification). */
export const verifyEmailCode = defineAccountEmail<VerifyEmailCodeData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Confirm your address",
				sub: [
					`${hello(ctx)} Type this code on Renown to confirm `,
					{ b: data.email },
					".",
				],
				title: "Your confirmation code",
			}),
			...codeRows("Your code:", data.code),
			lifetime("code", data.expiresInMinutes),
			ignoreNote(
				"Did not ask for this? Then someone typed your address by mistake. Ignore this email and nothing happens."
			),
		]),
	id: "verify-email-code",
	preheader: (data) =>
		`Your code is ${data.code}. It works for ${duration(data.expiresInMinutes)}.`,
	reason: (data) =>
		`You got this because someone entered ${data.email} on Renown.`,
	subject: () => "Your Renown confirmation code",
	tag: "Confirm email",
});

export const verifyEmailCodeBody = verifyEmailCode.body;
export const renderVerifyEmailCode = verifyEmailCode.render;
