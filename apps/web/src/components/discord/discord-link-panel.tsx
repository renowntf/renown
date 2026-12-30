"use client";

// The Discord link page's state. The code from /link rides in the address's
// hash (never sent to a server log); the page reads it once and previews
// whose Discord account it belongs to. Link only tells that Discord user
// which Steam account asked: they finish the link in Discord, and the page
// looks every few seconds until they have. A used, declined or ended code
// leaves the address, so a reload does not offer it again. While the bot is
// off the API answers 404 and so does this page.

import { notFound } from "next/navigation";
import { useEffect, useState } from "react";

import { linkCodeFromHash } from "@/lib/discord-link";

import {
	askLink,
	previewLink,
	readCurrentLink,
	removeLink,
} from "./discord-link-api";
import {
	askOffer,
	checkWaiting,
	type DiscordLinkCalls,
	type DiscordLinkState,
	declineOffer,
	keepsCode,
	openLinkPage,
	type ReadyState,
	unlinkCurrent,
} from "./discord-link-flow";
import { DiscordLinkView } from "./discord-link-view";

const CALLS: DiscordLinkCalls = {
	askLink,
	previewLink,
	readCurrentLink,
	removeLink,
};
const PAGE_PATH = "/account/discord";
/** How often the page looks for the Discord user's answer. */
const WAIT_CHECK_MS = 4000;

function dropCodeFromAddress(): void {
	window.history.replaceState(null, "", PAGE_PATH);
}

export function DiscordLinkPanel() {
	const [state, setState] = useState<DiscordLinkState>({ kind: "loading" });
	const [code, setCode] = useState<string | null>(null);
	// Counts the looks that found nothing new, so the next one is set.
	const [looks, setLooks] = useState(0);
	/** Counts the presses of Try again: each opens the page once more. */
	const [tries, setTries] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` opens the page again.
	useEffect(() => {
		let live = true;
		const found = linkCodeFromHash(window.location.hash);
		setCode(found);
		openLinkPage(CALLS, found).then((opened) => {
			if (!live) {
				return;
			}
			if (found && !keepsCode(opened)) {
				dropCodeFromAddress();
			}
			setState(opened);
		});
		return () => {
			live = false;
		};
	}, [tries]);

	// While the Discord user has not answered, look again every few seconds.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `looks` sets the next look after one that changed nothing.
	useEffect(() => {
		if (!(code && state.kind === "ready" && state.waiting) || state.busy) {
			return;
		}
		let live = true;
		const timer = window.setTimeout(async () => {
			const next = await checkWaiting(CALLS, code, state);
			if (!live) {
				return;
			}
			if (next === state) {
				setLooks((count) => count + 1);
				return;
			}
			if (!keepsCode(next)) {
				dropCodeFromAddress();
				setCode(null);
			}
			setState(next);
		}, WAIT_CHECK_MS);
		return () => {
			live = false;
			window.clearTimeout(timer);
		};
	}, [code, looks, state]);

	if (state.kind === "off") {
		notFound();
	}

	async function step(run: (ready: ReadyState) => Promise<DiscordLinkState>) {
		if (state.kind !== "ready" || state.busy) {
			return;
		}
		setState({ ...state, busy: true });
		setState(await run(state));
	}

	return (
		<DiscordLinkView
			actions={{
				onDecline: () => {
					if (state.kind === "ready") {
						dropCodeFromAddress();
						setCode(null);
						setState(declineOffer(state));
					}
				},
				onLink: () => {
					if (code) {
						step(async (ready) => {
							const next = await askOffer(CALLS, code, ready);
							if (!keepsCode(next)) {
								dropCodeFromAddress();
								setCode(null);
							}
							return next;
						});
					}
				},
				onRetry: () => {
					setState({ kind: "loading" });
					setTries((count) => count + 1);
				},
				onUnlink: () => {
					step((ready) => unlinkCurrent(CALLS, ready));
				},
			}}
			state={state}
		/>
	);
}
