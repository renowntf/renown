import { button, facts, hero, parts, securityLink, whenUtc } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello, notYou } from "./parts";

export interface PasswordChangedData {
	/** When the password changed. */
	changedAt: Date | string;
	/** The device that changed it, "Firefox on Windows". Optional. */
	device?: string | null;
}

export const passwordChanged = defineAccountEmail<PasswordChangedData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Password changed",
				sub: `${hello(ctx)} The password of your Renown account was just changed.`,
				title: "New password set",
			}),
			facts(
				[
					{ label: "When", value: whenUtc(data.changedAt) },
					...(data.device ? [{ label: "Device", value: data.device }] : []),
				],
				"dark"
			),
			button("Review my security", securityLink(ctx), "dark"),
			notYou(
				ctx,
				"Not you? Reset your password from the sign-in page now, then sign out every other device on your security page.",
				"Open security settings"
			),
		]),
	id: "password-changed",
	preheader: (data) => `Changed ${whenUtc(data.changedAt)}. Not you? Act now.`,
	reason: () =>
		"You got this because the password of your Renown account changed.",
	subject: () => "Your Renown password was changed",
	tag: "Security",
});

export const passwordChangedBody = passwordChanged.body;
export const renderPasswordChanged = passwordChanged.render;
