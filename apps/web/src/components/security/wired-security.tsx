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
import { ReadFailed } from "./read-failed";
import { SecuritySettings } from "./security-settings";
import type { PasskeyRow, TotpSetup } from "./types";
import { useAction } from "./use-action";

interface Loaded {
	passkeys: PasskeyRow[];
	status: SecondStepStatus;
}

type ListedPasskey = Omit<PasskeyRow, "name"> & { name?: string | null };

async function readAll(): Promise<Loaded> {
	const [status, listed] = await Promise.all([
		readSecondStep(),
		authCall<ListedPasskey[]>("/passkey/list-user-passkeys"),
	]);
	return {
		passkeys: listed.map((row) => ({ ...row, name: row.name || "Passkey" })),
		status,
	};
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
			return;
		}
		setLoaded(next);
		if (isFirstRead.current) {
			isFirstRead.current = false;
			if (hasSecondStep(next.status.methods)) {
				onSetUp?.();
			}
		}
	}, [onSetUp, run]);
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
			</>
		);
	}
	return (
		<>
			{lead}
			<SecuritySettings
				passkeys={{
					onAdd: async (name) => {
						await addPasskey(name);
						await load();
						// With an authenticator its recovery codes come first.
						if (!status.methods.app) {
							onSetUp?.();
						}
					},
					onDelete: async (id) => {
						await steppedAuthCall("/passkey/delete-passkey", {
							body: { id },
							method: "POST",
						});
						await load();
					},
					onRename: async (id, name) => {
						await authCall("/passkey/update-passkey", {
							body: { id, name },
							method: "POST",
						});
						await load();
					},
					passkeys,
					supported: canUsePasskeys(),
				}}
				twoFactor={{
					codesLeft: status.codesLeft,
					enabled: status.methods.app,
					needsPassword: status.hasPassword,
					onCodesSaved: onSetUp,
					onDisable: async (password) => {
						await steppedAuthCall(
							"/two-factor/disable",
							withPassword(password)
						);
						await load();
					},
					onRegenerateBackupCodes: async (password) => {
						const made = await steppedAuthCall<{ backupCodes: string[] }>(
							"/two-factor/generate-backup-codes",
							withPassword(password)
						);
						await load();
						return made.backupCodes;
					},
					onStart: async (password) => {
						const made = await steppedAuthCall<{
							backupCodes: string[];
							totpURI: string;
						}>("/two-factor/enable", withPassword(password));
						const setup: TotpSetup = {
							backupCodes: made.backupCodes,
							totpUri: made.totpURI,
						};
						return setup;
					},
					onVerify: async (code) => {
						await authCall("/two-factor/verify-totp", {
							body: { code },
							method: "POST",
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
