import {
	button,
	codePlate,
	hero,
	para,
	parts,
	plural,
	recipient,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, RenderedEmail } from "../types";

export interface ConfirmEmailData {
	/** The address the merc typed in. Shown back to them. */
	email: string;
	/** The one-time link that confirms it. Absolute URL. */
	confirmUrl: string;
	/** The same token as a short code, for typing in by hand. */
	code: string;
	/** How long the link and code work. */
	expiresInMinutes: number;
}

function expiry(minutes: number): string {
	if (minutes >= 60 && minutes % 60 === 0) return plural(minutes / 60, "hour");
	return plural(minutes, "minute");
}

/** Steam gives Renown no email, so a merc confirms the one they typed in. */
export function confirmEmail(
	data: ConfirmEmailData,
	ctx: EmailContext
): RenderedEmail {
	const name = recipient(ctx);
	const lasts = expiry(data.expiresInMinutes);
	const body = parts([
		hero({
			kicker: "Confirm your address",
			sub: [
				`Hello ${name}. Steam does not hand out email addresses, so we ask. Press the button and we will know `,
				{ b: data.email },
				" really reaches you.",
			],
			title: "Is this you, merc?",
		}),
		button("Confirm my email", data.confirmUrl, "dark", { variant: "red" }),
		para(
			"Button not working? Type this code on the page that sent you here:",
			"dark",
			{ bottom: 10 }
		),
		codePlate(data.code, "dark"),
		para(
			[
				`The link and the code stop working in `,
				{ b: lasts },
				". After that, ask for a fresh one from your profile.",
			],
			"dark",
			{ muted: true, size: 13 }
		),
		para(
			"Did not ask for this? Then somebody typed your address by mistake. Ignore this email and nothing happens: no list, no more mail.",
			"dark",
			{ muted: true, size: 13 }
		),
	]);
	return shell(
		{
			body,
			preheader: `Your code is ${data.code}. It works for ${lasts}.`,
			reason: `You got this because someone entered ${data.email} on Renown. Until it is confirmed, we send nothing else.`,
			subject: "Confirm your email for Renown",
			tag: "Confirm email",
		},
		ctx
	);
}
