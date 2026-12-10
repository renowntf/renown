import { duration, hero, parts } from "../../kit";
import { defineAccountEmail } from "./define";
import { codeRows, hello, lifetime, notYou } from "./parts";

export interface TwoFactorCodeData {
	/** The one-time second-step code. */
	code: string;
	expiresInMinutes: number;
}

/** The emailed second step, for a merc away from their authenticator app. */
export const twoFactorCode = defineAccountEmail<TwoFactorCodeData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Two-step sign-in",
				sub: `${hello(ctx)} Your password was right. Type this code to finish signing in.`,
				title: "One more step",
			}),
			...codeRows("Your code:", data.code),
			lifetime("code", data.expiresInMinutes),
			notYou(
				ctx,
				"Not you? Someone has your password. Change it now and sign out your other devices."
			),
		]),
	id: "two-factor-code",
	preheader: (data) =>
		`Your code is ${data.code}. It works for ${duration(data.expiresInMinutes)}.`,
	reason: () =>
		"You got this because two-step sign-in is on for your Renown account.",
	subject: () => "Your Renown two-step code",
	tag: "Security",
});

export const twoFactorCodeBody = twoFactorCode.body;
export const renderTwoFactorCode = twoFactorCode.render;
