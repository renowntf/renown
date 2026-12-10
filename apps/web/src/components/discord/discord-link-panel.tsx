"use client";

// The Discord link page's state. The code from /link rides in the address's
// hash (never sent to a server log); the page reads it once, previews whose
// Discord account it would link, and uses it only when Link is pressed. A used,
// declined or ended code leaves the address, so a reload does not offer it
// again. While the bot is off the API answers 404 and so does this page.

import { notFound } from "next/navigation";
import { useEffect, useState } from "react";

import { linkCodeFromHash } from "@/lib/discord-link";

import {
	confirmLink,
	previewLink,
	readCurrentLink,
	removeLink,
} from "./discord-link-api";
import {
	confirmOffer,
	type DiscordLinkCalls,
	type DiscordLinkState,
	declineOffer,
	openLinkPage,
	type ReadyState,
	unlinkCurrent,
} from "./discord-link-flow";
import { DiscordLinkView } from "./discord-link-view";

const CALLS: DiscordLinkCalls = {
	confirmLink,
	previewLink,
	readCurrentLink,
	removeLink,
};
const PAGE_PATH = "/account/discord";

function dropCodeFromAddress(): void {
	window.history.replaceState(null, "", PAGE_PATH);
}

export function DiscordLinkPanel() {
	const [state, setState] = useState<DiscordLinkState>({ kind: "loading" });
	const [code, setCode] = useState<string | null>(null);

	useEffect(() => {
		let live = true;
		const found = linkCodeFromHash(window.location.hash);
		setCode(found);
		openLinkPage(CALLS, found).then((opened) => {
			if (!live) {
				return;
			}
			if (found && !(opened.kind === "ready" && opened.offer)) {
				dropCodeFromAddress();
			}
			setState(opened);
		});
		return () => {
			live = false;
		};
	}, []);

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
							const next = await confirmOffer(CALLS, code, ready);
							dropCodeFromAddress();
							setCode(null);
							return next;
						});
					}
				},
				onUnlink: () => {
					step((ready) => unlinkCurrent(CALLS, ready));
				},
			}}
			state={state}
		/>
	);
}
