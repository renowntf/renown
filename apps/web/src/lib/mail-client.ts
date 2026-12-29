"use client";

// The mail a merc can choose to get (/account) and whether Renown sends any
// (apps/server/src/routes/mail.ts). Without the server's mail settings there
// is no switch, and no way to reset a password: the link would never arrive.

import { env } from "@renown/env/web";
import { type MailAnswer, parseMailAnswer } from "@renown/game-data";
import { useEffect, useState } from "react";

import { authCall } from "./second-step-api";

const TIMEOUT_MS = 15_000;

function call(path: string, body?: unknown) {
	return fetch(
		new URL(
			`/api/renown/notifications/mail${path}`,
			env.NEXT_PUBLIC_SERVER_URL
		),
		{
			cache: "no-store",
			credentials: "include",
			signal: AbortSignal.timeout(TIMEOUT_MS),
			...(body === undefined
				? {}
				: {
						body: JSON.stringify(body),
						headers: { "Content-Type": "application/json" },
						method: "POST",
					}),
		}
	);
}

/** The switch; "off" while the server sends no mail. */
export async function readMail(): Promise<MailAnswer | "off" | null> {
	try {
		const response = await call("");
		if (response.status === 404) {
			return "off";
		}
		return response.ok ? parseMailAnswer(await response.json()) : null;
	} catch {
		return null;
	}
}

export async function saveMonthlyReport(on: boolean): Promise<boolean> {
	try {
		return (await call("/settings", { monthly: on })).ok;
	} catch {
		return false;
	}
}

/** Mails the signed-in merc a link that confirms their address. */
export async function sendConfirmLink(email: string): Promise<void> {
	await authCall("/send-verification-email", {
		body: { email },
		method: "POST",
	});
}

/** Mails a link for a new password, to an address that has an account. */
export async function sendResetLink(email: string): Promise<void> {
	await authCall("/request-password-reset", {
		body: { email },
		method: "POST",
	});
}

/** Saves the new password with the token of that link. */
export async function saveNewPassword(
	token: string,
	newPassword: string
): Promise<void> {
	await authCall("/reset-password", {
		body: { newPassword, token },
		method: "POST",
	});
}

/** Whether Renown sends mail; "unknown" when the API did not say. */
export type MailSending = "loading" | "no" | "unknown" | "yes";

async function readSending(): Promise<MailSending> {
	try {
		const response = await call("/available");
		if (!response.ok) {
			return "unknown";
		}
		const { available } = (await response.json()) as { available?: unknown };
		return available === true ? "yes" : "no";
	} catch {
		return "unknown";
	}
}

export function useMailSending(): MailSending {
	const [sending, setSending] = useState<MailSending>("loading");
	useEffect(() => {
		let isHere = true;
		void readSending().then((answer) => {
			if (isHere) {
				setSending(answer);
			}
		});
		return () => {
			isHere = false;
		};
	}, []);
	return sending;
}
