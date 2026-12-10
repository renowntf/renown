import { button, duration, hero, parts } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello, lifetime, linkFallback, notYou } from "./parts";

export interface MagicLinkData {
	expiresInMinutes: number;
	/** The one-time sign-in link. Absolute URL. */
	signInUrl: string;
}

/** Sign in with one press, no password. */
export const magicLink = defineAccountEmail<MagicLinkData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Sign in",
				sub: `${hello(ctx)} Press the button to sign in to Renown. No password needed.`,
				title: "Your way in",
			}),
			button("Sign in to Renown", data.signInUrl, "dark", { variant: "red" }),
			linkFallback(data.signInUrl),
			lifetime("link", data.expiresInMinutes, "It works once."),
			notYou(
				ctx,
				"Did not try to sign in? Nobody gets in without this link, so you can ignore it."
			),
		]),
	id: "magic-link",
	preheader: (data) =>
		`One press signs you in. The link works for ${duration(data.expiresInMinutes)}.`,
	reason: () =>
		"You got this because someone asked to sign in to Renown with this address.",
	subject: () => "Your Renown sign-in link",
	tag: "Sign in",
});

export const magicLinkBody = magicLink.body;
export const renderMagicLink = magicLink.render;
