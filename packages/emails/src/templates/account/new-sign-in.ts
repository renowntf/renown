import { button, facts, hero, parts, securityLink, whenUtc } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello, notYou } from "./parts";

export interface NewSignInData {
	/** Browser and system, "Firefox on Windows". */
	device: string;
	/** How they signed in: "Steam", "Email and password", "Passkey". */
	method?: string | null;
	/** Approximate place, "Berlin, Germany". Renown has no geo lookup today. */
	place?: string | null;
	/** When the sign-in happened. */
	signedInAt: Date | string;
}

/** A sign-in from a device this account has not used before. */
export const newSignIn = defineAccountEmail<NewSignInData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "New sign-in",
				sub: `${hello(ctx)} Your Renown account was just signed in on a device we have not seen before.`,
				title: "Was this you?",
			}),
			facts(
				[
					{ label: "Device", value: data.device },
					...(data.method ? [{ label: "Method", value: data.method }] : []),
					...(data.place ? [{ label: "Near", value: data.place }] : []),
					{ label: "When", value: whenUtc(data.signedInAt) },
				],
				"dark"
			),
			button("Review my sessions", securityLink(ctx), "dark"),
			notYou(
				ctx,
				"If it was you, there is nothing to do. Not you? Sign that device out and change your password.",
				"Open security settings"
			),
		]),
	id: "new-sign-in",
	preheader: (data) =>
		`${data.device}, ${whenUtc(data.signedInAt)}. Not you? Check your sessions.`,
	reason: () =>
		"You got this because your Renown account was signed in on a new device.",
	subject: () => "New sign-in to your Renown account",
	tag: "Security",
});

export const newSignInBody = newSignIn.body;
export const renderNewSignIn = newSignIn.render;
