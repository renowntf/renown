import { duration, hero, parts } from "../../kit";
import { defineAccountEmail } from "./define";
import { codeRows, hello, lifetime, notYou } from "./parts";

export interface SignInCodeData {
	/** The one-time sign-in code. */
	code: string;
	expiresInMinutes: number;
}

/** Sign in with a code sent to the address (email OTP sign-in). */
export const signInCode = defineAccountEmail<SignInCodeData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Sign in",
				sub: `${hello(ctx)} Type this code on Renown to sign in.`,
				title: "Your sign-in code",
			}),
			...codeRows("Your code:", data.code),
			lifetime("code", data.expiresInMinutes),
			notYou(
				ctx,
				"Did not try to sign in? Nobody gets in without this code, so you can ignore it."
			),
		]),
	id: "sign-in-code",
	preheader: (data) =>
		`Your code is ${data.code}. It works for ${duration(data.expiresInMinutes)}.`,
	reason: () =>
		"You got this because someone asked to sign in to Renown with this address.",
	subject: () => "Your Renown sign-in code",
	tag: "Sign in",
});

export const signInCodeBody = signInCode.body;
export const renderSignInCode = signInCode.render;
