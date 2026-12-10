import { facts, hero, para, parts, whenUtc } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello } from "./parts";

export interface AccountDeletedData {
	/** When the account was deleted. */
	deletedAt: Date | string;
}

/** The last mail an account gets. It goes out after the delete. */
export const accountDeleted = defineAccountEmail<AccountDeletedData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Account deleted",
				sub: `${hello(ctx)} Your Renown account is deleted and every device is signed out.`,
				title: "Discharged",
			}),
			facts([{ label: "When", value: whenUtc(data.deletedAt) }], "dark"),
			para(
				"Thanks for fighting with us. You are welcome back any time: sign in with Steam or an email and you start a new account.",
				"dark"
			),
			para(
				"Did not ask for this? Reply to this email right away and we will look into it.",
				"dark",
				{ muted: true, size: 13 }
			),
		]),
	id: "account-deleted",
	preheader: () =>
		"Your Renown account is gone. This is the last mail about it.",
	reason: () =>
		"You got this because a Renown account with this address was deleted. We send nothing more.",
	// The account is gone, so the footer has no security page link.
	securityFooter: false,
	subject: () => "Your Renown account is deleted",
	tag: "Account",
});

export const accountDeletedBody = accountDeleted.body;
export const renderAccountDeleted = accountDeleted.render;
