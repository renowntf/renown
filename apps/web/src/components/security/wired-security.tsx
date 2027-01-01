"use client";

// The security page with its data: the sections of this folder on the auth
// API (lib/second-step-api.ts). The session is read in the browser, as
// /account does. What was loaded stays on show while it is read again, so the
// recovery codes of a new authenticator are not lost on the way.
//
// It also stands in place of an admin page until a staff account has set one
// up (admin/admin-step-page.tsx): `onSetUp` then says when that is done.

import { hasSecondStep, type SecondStepStatus } from "@renown/game-data";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import {
	changeAndRead,
	type FirstCodeMemory,
	isLost,
	isSignedOut,
	sendFirstCode,
} from "@/lib/change-answer";
import { keepReturnPath } from "@/lib/return-path";
import {
	addPasskey,
	authCall,
	canUsePasskeys,
	readSecondStep,
	steppedAuthCall,
} from "@/lib/second-step-api";
import { useAccountTimeZone } from "@/lib/time-zone/account";
import { useSession } from "@/lib/use-session";

import Loader from "../loader";
import { SignInAgain } from "../second-step/step-notes";
import { SessionCheckPage, sessionCheckFailed } from "../shell/session-check";
import { ReadFailed, SIGNED_OUT } from "./read-failed";
import { SecuritySettings } from "./security-settings";
import { SessionsSection } from "./sessions-section";
import type { PasskeyRow, TotpSetup } from "./types";
import { useAction } from "./use-action";

interface Loaded {
	passkeys: PasskeyRow[];
	status: SecondStepStatus;
}

type ListedPasskey = Omit<PasskeyRow, "name"> & { name?: string | null };

const LOST_CODES =
	"The answer got lost on the way. Your old recovery codes may not work any more, so make new ones again.";

async function readAll(): Promise<Loaded> {
	const [status, listed] = await Promise.all([
		readSecondStep(),
		authCall<ListedPasskey[]>("/passkey/list-user-passkeys"),
	]).catch((error: unknown) => {
		throw isSignedOut(error) ? new Error(SIGNED_OUT) : error;
	});
	return {
		passkeys: listed.map((row) => ({ ...row, name: row.name || "Passkey" })),
		status,
	};
}

/** Whether the authenticator is on, asked after an answer got lost. Turning
 * it on ends the session it was done in, and the new one got lost with the
 * answer: signed out means that it is on. */
async function isAppOn(): Promise<boolean> {
	try {
		return (await readSecondStep()).methods.app;
	} catch (error) {
		return isSignedOut(error);
	}
}

/** Ends every other session of the account. Safe to send again. */
async function signOutOthers(): Promise<void> {
	try {
		await authCall("/revoke-other-sessions", { body: {}, method: "POST" });
	} catch (error) {
		throw isSignedOut(error) ? new Error(SIGNED_OUT) : error;
	}
}

/** The body of a two-factor call: the password only where there is one. */
const withPassword = (password: string) => ({
	body: password ? { password } : {},
	method: "POST" as const,
});

export function WiredSecurity({
	onSetUp,
}: Readonly<{
	/** Called once an authenticator (and its recovery codes) or a passkey is
	 * saved, or was there already. */
	onSetUp?: () => void;
}>) {
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	useAccountTimeZone(sessionCheck);
	const userId = session?.user.id ?? null;
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const { error, run } = useAction();
	// Set up in another tab counts too. Asked on the first read only: later
	// ones run while the new recovery codes are still on show.
	const isFirstRead = useRef(true);
	const load = useCallback(async () => {
		const next = await run(readAll);
		if (!next) {
			return next;
		}
		setLoaded(next);
		if (isFirstRead.current) {
			isFirstRead.current = false;
			if (hasSecondStep(next.status.methods)) {
				onSetUp?.();
			}
		}
		return next;
	}, [onSetUp, run]);
	const firstCode = useRef<FirstCodeMemory>({ isLost: false });
	useEffect(() => {
		if (userId) {
			load();
		}
	}, [load, userId]);

	if (!(loaded || isPending || userId)) {
		// No answer is not a guest: the merc may well be signed in.
		return sessionCheckFailed(sessionCheck) ? (
			<SessionCheckPage label="Security" onRetry={() => refetch()} />
		) : (
			<>
				<p>Sign in to see how your account is protected.</p>
				<Link
					className="rn-btn rn-btn--go"
					href="/login"
					onClick={keepReturnPath}
				>
					Sign in
				</Link>
			</>
		);
	}
	if (!loaded) {
		return error ? <ReadFailed error={error} onRetry={load} /> : <Loader />;
	}

	const { passkeys, status } = loaded;
	const lead = (
		<>
			{onSetUp ? null : (
				<p>
					Add an authenticator app or a passkey, so a stolen password or Steam
					account alone cannot change your sign-in. Staff need one of the two
					for the admin pages.
				</p>
			)}
			{error ? <ReadFailed error={error} isStale onRetry={load} /> : null}
		</>
	);
	if (status.signInAgain) {
		return (
			<>
				{lead}
				<SignInAgain />
				{onSetUp ? null : (
					<div className="rn-sec-stack">
						<SessionsSection onRevokeOthers={signOutOthers} />
					</div>
				)}
			</>
		);
	}
	return (
		<>
			{lead}
			<SecuritySettings
				passkeys={{
					onAdd: async (name) => {
						const before = new Set(passkeys.map((row) => row.id));
						await changeAndRead({
							change: () => addPasskey(name),
							isDone: (now) =>
								now.passkeys.some(
									(row) => row.name === name && !before.has(row.id)
								),
							read: load,
						});
						// With an authenticator its recovery codes come first.
						if (!status.methods.app) {
							onSetUp?.();
						}
					},
					onDelete: async (id) => {
						await changeAndRead({
							change: () =>
								steppedAuthCall("/passkey/delete-passkey", {
									body: { id },
									method: "POST",
								}),
							isDone: (now) => now.passkeys.every((row) => row.id !== id),
							read: load,
						});
					},
					onRename: async (id, name) => {
						await changeAndRead({
							change: () =>
								authCall("/passkey/update-passkey", {
									body: { id, name },
									method: "POST",
								}),
							isDone: (now) =>
								now.passkeys.some((row) => row.id === id && row.name === name),
							read: load,
						});
					},
					passkeys,
					supported: canUsePasskeys(),
				}}
				sessions={onSetUp ? undefined : { onRevokeOthers: signOutOthers }}
				twoFactor={{
					codesLeft: status.codesLeft,
					enabled: status.methods.app,
					needsPassword: status.hasPassword,
					onCodesSaved: onSetUp,
					onDisable: async (password) => {
						await changeAndRead({
							change: () =>
								steppedAuthCall("/two-factor/disable", withPassword(password)),
							isDone: (now) => !now.status.methods.app,
							read: load,
						});
					},
					onRegenerateBackupCodes: async (password) => {
						const made = await steppedAuthCall<{ backupCodes: string[] }>(
							"/two-factor/generate-backup-codes",
							withPassword(password)
						).catch(async (problem: unknown) => {
							await load();
							throw isLost(problem) ? new Error(LOST_CODES) : problem;
						});
						await load();
						return made.backupCodes;
					},
					onStart: async (password) => {
						const made = await steppedAuthCall<{
							backupCodes: string[];
							totpURI: string;
						}>("/two-factor/enable", withPassword(password)).catch(
							async (problem: unknown) => {
								// Another tab may have turned it on.
								await load();
								throw problem;
							}
						);
						firstCode.current = { isLost: false };
						const setup: TotpSetup = {
							backupCodes: made.backupCodes,
							totpUri: made.totpURI,
						};
						return setup;
					},
					onVerify: async (code) => {
						await sendFirstCode({
							isOn: isAppOn,
							memory: firstCode.current,
							send: () =>
								authCall("/two-factor/verify-totp", {
									body: { code },
									method: "POST",
								}),
						});
						// The first code starts a new session in place of the old one.
						refetch();
						await load();
					},
				}}
			/>
		</>
	);
}
