import { facts, hero, maskAddress, parts, whenUtc } from "../../kit";
import { defineAccountEmail } from "./define";
import { hello, notYou } from "./parts";

export interface EmailChangeNoticeData {
	/** The new address. Shown masked: this mail goes to the old one. */
	newEmail: string;
	/** When the change was asked for. */
	requestedAt: Date | string;
}

/** Sent to the OLD address, so a takeover cannot move an account quietly. */
export const emailChangeNotice = defineAccountEmail<EmailChangeNoticeData>({
	body: (data, ctx) =>
		parts([
			hero({
				kicker: "Change of address",
				sub: `${hello(ctx)} Your Renown account asked to move to a new email address. Once the new address is confirmed, account mail goes there, not here.`,
				title: "Your email is changing",
			}),
			facts(
				[
					{ label: "New address", value: maskAddress(data.newEmail) },
					{ label: "When", value: whenUtc(data.requestedAt) },
				],
				"dark"
			),
			notYou(
				ctx,
				"Not you? Someone may be in your account. Change your password and sign out your other devices.",
				"Secure my account"
			),
		]),
	id: "email-change-notice",
	preheader: () => "Your Renown account is moving to a new email address.",
	reason: () =>
		"You got this because it is the current email of a Renown account.",
	subject: () => "Your Renown email is changing",
	tag: "Security",
});

export const emailChangeNoticeBody = emailChangeNotice.body;
export const renderEmailChangeNotice = emailChangeNotice.render;
