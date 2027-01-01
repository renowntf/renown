"use client";

// The account page's Linked accounts: GitHub and Discord on an account with
// Steam. Link starts Better Auth's link round trip, which comes back to
// /account?linked=github (lib/account-links.ts words the answer); Unlink
// asks the API. Discord links through the bot's /link and its one-time code:
// its row offers to add the Renown app to the merc's own Discord account.
// A row shows only when it is linked or a Link can work.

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
	startLink,
	unlinkOutcomeNote,
} from "@/lib/account-links";
import { authClient } from "@/lib/auth-client";
import { whenBackOnTab, whenShownAgain } from "@/lib/when-shown-again";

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
		const now = await readLinks();
		setLinks(now ?? "failed");
		return now;
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	// Back from GitHub without linking: the buttons work again.
	useEffect(() => whenShownAgain(() => setBusy(null)), []);

	// /link is confirmed in Discord, so the row may be old on the way back.
	useEffect(
		() =>
			whenBackOnTab(async () => {
				const now = await readLinks();
				if (now) {
					setLinks(now);
				}
			}),
		[]
	);

	if (links === null) {
		return null;
	}
	if (links === "failed") {
		return (
			<>
				<h2>Linked accounts</h2>
				<p>{OFFLINE}</p>
				<button className="rn-btn" onClick={load} type="button">
					Try again
				</button>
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
		const problem = await startLink(provider, () =>
			authClient.linkSocial({
				callbackURL: back,
				errorCallbackURL: back,
				provider,
			})
		);
		if (problem) {
			setBusy(null);
			onNote(problem);
		}
	}

	async function drop(provider: LinkProvider) {
		setBusy(provider);
		const isDone = await unlink(provider);
		onNote(unlinkOutcomeNote(provider, isDone, await load()));
		setBusy(null);
	}

	const discordByBot =
		rows.includes("discord") &&
		links.discord === null &&
		!links.linkable.discord;

	return (
		<>
			<h2>Linked accounts</h2>
			{rows.includes("github") ? (
				<p>
					Your GitHub name shows on your profile. A merged pull request in
					renowntf/renown earns the Contributor badge and title.
				</p>
			) : null}
			{rows.includes("discord") ? (
				<p>
					Your Discord name stays private. Boosting Renown&apos;s Discord server
					with a linked account earns the Server Booster title.
				</p>
			) : null}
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
							{provider === "discord" &&
							discordByBot &&
							links.discordInstallUrl ? (
								<a
									className="rn-btn rn-btn--sm rn-btn--blu"
									data-testid="account-link-discord-app"
									href={links.discordInstallUrl}
									rel="noopener noreferrer"
									target="_blank"
								>
									Add Renown app
								</a>
							) : null}
						</li>
					);
				})}
			</ul>
			{discordByBot ? (
				<p className="rn-account__hint">
					{links.discordInstallUrl
						? "To link Discord, add the Renown app to your Discord account, then run /link in any Discord chat and confirm it there."
						: "To link Discord, run /link in Renown's Discord server and confirm it there."}
				</p>
			) : null}
		</>
	);
}
