import { button, duration, hero, parts } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello, ignoreNote, lifetime, linkFallback } from "./parts";

export interface PasswordResetData {
	expiresInMinutes: number;
	/** The one-time reset link. Absolute URL. */
	resetUrl: string;
}

export const passwordReset = defineAccountEmail<PasswordResetData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Password reset",
				sub: `${hello(ctx)} Someone asked to reset the password of your Renown account. If it was you, pick a new one here.`,
				title: "New password",
			}),
			button("Pick a new password", data.resetUrl, "dark", {
				variant: "red",
			}),
			linkFallback(data.resetUrl),
			lifetime("link", data.expiresInMinutes, "It works once."),
			ignoreNote(
				"Did not ask for this? Ignore this email. Your password stays as it is."
			),
		]),
	id: "password-reset",
	preheader: (data) =>
		`Pick a new password. The link works for ${duration(data.expiresInMinutes)}.`,
	reason: () =>
		"You got this because someone asked to reset the password of this Renown account.",
	subject: () => "Reset your Renown password",
	tag: "Security",
});

export const passwordResetBody = passwordReset.body;
export const renderPasswordReset = passwordReset.render;
