"use client";

// The account page's Linked accounts: GitHub and Discord on an account with
// Steam. Link starts Better Auth's link round trip, which comes back to
// /account?linked=<provider> (lib/account-links.ts words the answer); Unlink
// asks the API. A row shows only when it is linked or a Link can work.

import { env } from "@renown/env/web";
import { useCallback, useEffect, useState } from "react";

import {
	ACCOUNT_LINKS_PATH,
	type LinkedAccounts,
	type LinkNote,
	type LinkProvider,
	PROVIDER_NAMES,
	parseLinkedAccounts,
	shownProviders,
} from "@/lib/account-links";
import { authClient } from "@/lib/auth-client";

const OFFLINE = "Linked accounts are not available right now. Try again soon.";

async function readLinks(): Promise<LinkedAccounts | null> {
	try {
		const response = await fetch(
			new URL(ACCOUNT_LINKS_PATH, env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", credentials: "include" }
		);
		return response.ok ? parseLinkedAccounts(await response.json()) : null;
	} catch {
		return null;
	}
}

async function unlink(provider: LinkProvider): Promise<boolean> {
	try {
		const response = await fetch(
			new URL(`${ACCOUNT_LINKS_PATH}/${provider}`, env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", credentials: "include", method: "DELETE" }
		);
		return response.ok;
	} catch {
		return false;
	}
}

export function LinkedAccountsBlock({
	onNote,
}: {
	onNote: (note: LinkNote) => void;
}) {
	const [links, setLinks] = useState<LinkedAccounts | null | "failed">(null);
	const [busy, setBusy] = useState<LinkProvider | null>(null);

	const load = useCallback(async () => {
		setLinks((await readLinks()) ?? "failed");
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	if (links === null) {
		return null;
	}
	if (links === "failed") {
		return (
			<>
				<h2>Linked accounts</h2>
				<p>{OFFLINE}</p>
			</>
		);
	}
	const rows = shownProviders(links);
	if (!links.steam || rows.length === 0) {
		return null;
	}

	async function link(provider: LinkProvider) {
		setBusy(provider);
		const back = `${window.location.origin}/account?linked=${provider}`;
		const { error } = await authClient.linkSocial({
			callbackURL: back,
			errorCallbackURL: back,
			provider,
		});
		if (error) {
			setBusy(null);
			onNote({
				good: false,
				text: error.message ?? `${PROVIDER_NAMES[provider]} did not link.`,
			});
		}
	}

	async function drop(provider: LinkProvider) {
		setBusy(provider);
		const done = await unlink(provider);
		onNote(
			done
				? { good: true, text: `${PROVIDER_NAMES[provider]} is unlinked.` }
				: { good: false, text: OFFLINE }
		);
		await load();
		setBusy(null);
	}

	const discordByBot =
		rows.includes("discord") &&
		links.discord === null &&
		!links.linkable.discord;

	return (
		<>
			<h2>Linked accounts</h2>
			<p>
				Your linked names show on your profile.
				{rows.includes("github")
					? " A GitHub account with a commit in Renown earns the Contributor title."
					: null}
			</p>
			<ul className="rn-account__methods" data-testid="account-links">
				{rows.map((provider) => {
					const name =
						provider === "github"
							? (links.github?.login ?? null)
							: (links.discord?.name ?? null);
					const canLink = name === null && links.linkable[provider];
					return (
						<li
							className="rn-account__method rn-account__link"
							data-testid={`account-link-${provider}`}
							key={provider}
						>
							<span>{PROVIDER_NAMES[provider]}</span>
							<strong data-missing={name === null}>
								{name ?? "Not linked"}
							</strong>
							{provider === "github" && links.github?.contributor ? (
								<em className="rn-account__tag">Contributor</em>
							) : null}
							{name !== null ? (
								<button
									className="rn-btn rn-btn--sm"
									disabled={busy !== null}
									onClick={() => drop(provider)}
									type="button"
								>
									Unlink
								</button>
							) : null}
							{canLink ? (
								<button
									className="rn-btn rn-btn--sm rn-btn--blu"
									disabled={busy !== null}
									onClick={() => link(provider)}
									type="button"
								>
									Link
								</button>
							) : null}
						</li>
					);
				})}
			</ul>
			{discordByBot ? (
				<p className="rn-account__hint">
					To link Discord, run /link in Renown&apos;s Discord server.
				</p>
			) : null}
		</>
	);
}
