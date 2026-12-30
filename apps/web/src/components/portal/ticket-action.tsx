"use client";

// The Play block while the lobby queue is in charge: a slot held for the
// player, a place in the queue, a ticket on another playlist, or a Play that
// finds a match when no server has an open slot. The words come from
// queue-view.ts. The party's "Find a game" is queue-action.tsx.

import type { QueueMatch, QueueTicket } from "@renown/game-data";
import { useEffect, useRef } from "react";

import { launchGame } from "../launch";
import type { QueueView } from "../queue-view";
import SteamSignInButton from "../steam-sign-in-button";

const OPENED_KEY = "renown:queue-opened";

/** Opens TF2 on the held slot, with the loading screen over the site. */
export function connectToMatch(match: QueueMatch): void {
	launchGame({ connectAddress: match.connectAddress });
}

/**
 * Whether TF2 was opened for this slot before, by this tab or another one.
 * Every tab of the portal shares the storage, so two open tabs open TF2 once.
 */
function openedBefore(key: string): boolean {
	try {
		if (window.localStorage.getItem(OPENED_KEY) === key) {
			return true;
		}
		window.localStorage.setItem(OPENED_KEY, key);
	} catch {
		// Storage can be off; the ref below still guards this page.
	}
	return false;
}

/**
 * Opens TF2 once when a ticket first gets a held slot, on whatever screen of
 * the portal the player is looking at. A reload of the page does not open it
 * again, and neither does the hold getting shorter once the player arrived.
 * A merc who queued from a server is still playing: TF2 never leaves it by
 * itself, they press Join.
 */
export function useAutoConnect(ticket: QueueTicket | null): void {
	const openedRef = useRef<string | null>(null);
	const match = ticket?.stage === "ready" ? ticket.match : null;
	const key = match && ticket ? `${match.serverId}:${ticket.joinedAt}` : null;
	const playing = ticket?.onServer === true;
	useEffect(() => {
		if (!(match && key) || openedRef.current === key) {
			return;
		}
		openedRef.current = key;
		// Noted for a merc on a server too, so leaving it opens nothing later.
		if (!openedBefore(key) && !playing) {
			connectToMatch(match);
		}
	}, [key, match, playing]);
}

function Pulse() {
	return <i aria-hidden="true" className="pl-pulse" />;
}

/** Another playlist with room, offered while the player waits here. */
export interface PlaylistAlternative {
	label: string;
	onSelect: () => void;
}

function AlternativeButton({
	alternative,
}: {
	alternative: PlaylistAlternative | null;
}) {
	if (!alternative) {
		return null;
	}
	return (
		<button
			className="rn-btn rn-btn--sm"
			data-testid="queue-alternative"
			onClick={alternative.onSelect}
			type="button"
		>
			{alternative.label} has open slots
		</button>
	);
}

interface TicketActionProps {
	alternative: PlaylistAlternative | null;
	match: QueueMatch | null;
	onJoin: () => void;
	onLeave: () => void;
	pending: boolean;
	view: QueueView;
}

function QueueBody({
	alternative,
	match,
	onJoin,
	onLeave,
	pending,
	view,
}: TicketActionProps) {
	if (view.state === "ready" && match) {
		return (
			<>
				<button
					className="rn-btn rn-btn--go rn-btn--xl"
					data-testid="play-button"
					onClick={() => connectToMatch(match)}
					type="button"
				>
					{view.buttonLabel}
					<small className="pl-queue__clock" data-testid="queue-status">
						{view.headline}
					</small>
				</button>
				<p>{view.detail}</p>
				<button
					className="rn-btn rn-btn--sm"
					data-testid="queue-leave"
					disabled={pending}
					onClick={onLeave}
					type="button"
				>
					{view.secondaryLabel}
				</button>
			</>
		);
	}
	if (view.state === "searching" || view.state === "starting") {
		return (
			<>
				<button
					className="rn-btn rn-btn--xl pl-queue__wait"
					data-testid="play-button"
					disabled
					type="button"
				>
					<span className="pl-queue__label">
						<Pulse />
						{view.buttonLabel}
					</span>
					<small data-testid="queue-status">{view.headline}</small>
				</button>
				<p>{view.detail}</p>
				<button
					className="rn-btn rn-btn--sm"
					data-testid="queue-leave"
					disabled={pending}
					onClick={onLeave}
					type="button"
				>
					{view.secondaryLabel}
				</button>
				<AlternativeButton alternative={alternative} />
			</>
		);
	}
	if (view.state === "elsewhere") {
		return (
			<>
				<button
					className="rn-btn rn-btn--xl"
					data-testid="play-button"
					disabled
					type="button"
				>
					{view.buttonLabel}
					<small className="pl-queue__label" data-testid="queue-status">
						<Pulse />
						{view.headline}
					</small>
				</button>
				<p>{view.detail}</p>
				<button
					className="rn-btn rn-btn--sm"
					data-testid="queue-switch"
					disabled={pending}
					onClick={onJoin}
					type="button"
				>
					{view.secondaryLabel}
				</button>
			</>
		);
	}
	if (view.signIn) {
		return (
			<>
				<button
					className="rn-btn rn-btn--xl"
					data-testid="play-button"
					disabled
					type="button"
				>
					{view.buttonLabel}
					<small>{view.headline}</small>
				</button>
				<p>{view.detail}</p>
				{view.connectSteam ? (
					<SteamSignInButton
						className="pl-connect"
						label="Connect Steam"
						link
					/>
				) : (
					<SteamSignInButton />
				)}
			</>
		);
	}
	return (
		<>
			<button
				className="rn-btn rn-btn--go rn-btn--xl"
				data-testid="play-button"
				disabled={pending}
				onClick={onJoin}
				type="button"
			>
				{view.buttonLabel}
				<small>{view.headline}</small>
			</button>
			<p>{view.detail}</p>
			<AlternativeButton alternative={alternative} />
		</>
	);
}

export function TicketAction(props: TicketActionProps) {
	const { match, view } = props;
	const ready = view.state === "ready" && match !== null;
	return (
		<div
			className={ready ? "pl-go pl-queue is-ready" : "pl-go pl-queue"}
			data-testid="play-action"
		>
			{/* One live region for every state, outside the buttons. It stays in
			    the page while the block around it changes, so a screen reader
			    hears each change of state once. */}
			<span className="sr-only" data-testid="queue-announce" role="status">
				{view.announce}
			</span>
			<QueueBody {...props} />
		</div>
	);
}
