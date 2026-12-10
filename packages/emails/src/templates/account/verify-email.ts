import { button, duration, hero, parts } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello, ignoreNote, lifetime, linkFallback } from "./parts";

export interface VerifyEmailData {
	/** The address to confirm. Shown back to the reader. */
	email: string;
	expiresInMinutes: number;
	/** The one-time confirm link. Absolute URL. */
	verifyUrl: string;
}

/** Confirm an address by link, after sign-up or on request. */
export const verifyEmail = defineAccountEmail<VerifyEmailData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Confirm your address",
				sub: [
					`${hello(ctx)} Press the button so we know `,
					{ b: data.email },
					" really reaches you.",
				],
				title: "Is this you, merc?",
			}),
			button("Confirm my email", data.verifyUrl, "dark", { variant: "red" }),
			linkFallback(data.verifyUrl),
			lifetime("link", data.expiresInMinutes),
			ignoreNote(
				"Did not sign up? Then someone typed your address by mistake. Ignore this email and nothing happens."
			),
		]),
	id: "verify-email",
	preheader: (data) =>
		`One press confirms your address. The link works for ${duration(data.expiresInMinutes)}.`,
	reason: (data) =>
		`You got this because someone entered ${data.email} on Renown.`,
	subject: () => "Confirm your email for Renown",
	tag: "Confirm email",
});

export const verifyEmailBody = verifyEmail.body;
export const renderVerifyEmail = verifyEmail.render;
