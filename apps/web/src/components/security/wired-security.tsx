"use client";

// The security page with its data: the sections of this folder on the auth
// API (lib/second-step-api.ts). The session is read in the browser, as
// /account does. What was loaded stays on show while it is read again, so the
// recovery codes of a new authenticator are not lost on the way.

import type { SecondStepStatus } from "@renown/game-data";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { authClient } from "@/lib/auth-client";
import {
	addPasskey,
	authCall,
	canUsePasskeys,
	readSecondStep,
	steppedAuthCall,
} from "@/lib/second-step-api";
import { useAccountTimeZone } from "@/lib/time-zone/account";

import Loader from "../loader";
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

export function WiredSecurity() {
	const sessionCheck = authClient.useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	useAccountTimeZone(sessionCheck);
	const userId = session?.user.id ?? null;
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const { error, run } = useAction();
	const load = useCallback(async () => {
		const next = await run(readAll);
		if (next) {
			setLoaded(next);
		}
	}, [run]);
	useEffect(() => {
		if (userId) {
			load();
		}
	}, [load, userId]);

	if (!(loaded || isPending || userId)) {
		return (
			<>
				<p>Sign in to see how your account is protected.</p>
				<Link className="rn-btn rn-btn--go" href="/login">
					Sign in
				</Link>
			</>
		);
	}
	if (!loaded) {
		return error ? (
			<>
				<p role="alert">{error}</p>
				<button className="rn-btn" onClick={load} type="button">
					Retry
				</button>
			</>
		) : (
			<Loader />
		);
	}

	const { passkeys, status } = loaded;
	return (
		<>
			<p>
				Add an authenticator app or a passkey, so a stolen password or Steam
				account alone cannot change your sign-in. Staff need one of the two for
				the admin pages.
			</p>
			<SecuritySettings
				passkeys={{
					onAdd: async (name) => {
						await addPasskey(name);
						await load();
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
