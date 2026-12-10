import { button, duration, hero, parts } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello, ignoreNote, lifetime, linkFallback } from "./parts";

export interface EmailChangeVerifyData {
	expiresInMinutes: number;
	/** The new address, the one this mail goes to. */
	newEmail: string;
	/** The one-time confirm link. Absolute URL. */
	verifyUrl: string;
}

/** Sent to the NEW address: the change only happens once it is confirmed. */
export const emailChangeVerify = defineAccountEmail<EmailChangeVerifyData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Change of address",
				sub: [
					`${hello(ctx)} Your Renown account wants to use `,
					{ b: data.newEmail },
					" from now on. Confirm it and the switch is done.",
				],
				title: "Confirm your new email",
			}),
			button("Confirm new email", data.verifyUrl, "dark", { variant: "red" }),
			linkFallback(data.verifyUrl),
			lifetime(
				"link",
				data.expiresInMinutes,
				"Until then, your old address stays."
			),
			ignoreNote(
				"Did not ask for this? Ignore this email. Nothing changes without this link."
			),
		]),
	id: "email-change-verify",
	preheader: (data) =>
		`Confirm ${data.newEmail} for your Renown account. The link works for ${duration(data.expiresInMinutes)}.`,
	reason: (data) =>
		`You got this because someone asked to move a Renown account to ${data.newEmail}.`,
	subject: () => "Confirm your new email for Renown",
	tag: "Account",
});

export const emailChangeVerifyBody = emailChangeVerify.body;
export const renderEmailChangeVerify = emailChangeVerify.render;
