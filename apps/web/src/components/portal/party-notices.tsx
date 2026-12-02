"use client";

// Party news that reaches a merc on any screen: an invite to someone's party,
// an invite link this visit came with, and the moment the queue has a server.

import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import { steamSignInUrl } from "../steam-sign-in-button";
import type { PartyState } from "../use-party";
import { Face } from "./party-parts";

import "../../styles/party.css";

/** Invites shown at once. More wait until these are answered. */
const SHOWN_INVITES = 3;
/** One id, so a new ready notice replaces the last and Cancel can remove it. */
const READY_TOAST = "party-queue-ready";

function LinkPrompt({ party }: { party: PartyState }) {
	const code = party.linkCode;
	if (!code) {
		return null;
	}
	if (party.availability === "guest") {
		return (
			<li className="pt-notice">
				<div className="pt-notice__text">
					<b>A friend invited you to their party</b>
					<small>Sign in with Steam, then you can join them.</small>
				</div>
				<div className="pt-notice__actions">
					<button
						className="rn-btn rn-btn--sm rn-btn--blu"
						onClick={() => window.location.assign(steamSignInUrl())}
						type="button"
					>
						Sign in with Steam
					</button>
				</div>
			</li>
		);
	}
	if (party.availability === "no-steam") {
		return (
			<li className="pt-notice">
				<div className="pt-notice__text">
					<b>Parties need Steam</b>
					<small>
						This account has no Steam yet. Sign in with Steam to join.
					</small>
				</div>
				<div className="pt-notice__actions">
					<button
						className="rn-btn rn-btn--sm"
						onClick={() => void party.answerLink(false)}
						type="button"
					>
						Dismiss
					</button>
				</div>
			</li>
		);
	}
	if (party.availability !== "ready") {
		return null;
	}
	const joining = party.busy("join-link");
	return (
		<li className="pt-notice">
			<div className="pt-notice__text">
				<b>Join {code}'s party?</b>
				<small>You came here with an invite link.</small>
			</div>
			<div className="pt-notice__actions">
				<button
					className="rn-btn rn-btn--sm rn-btn--go"
					disabled={joining}
					onClick={() => void party.answerLink(true)}
					type="button"
				>
					{joining ? "Joining" : "Join"}
				</button>
				<button
					className="rn-btn rn-btn--sm"
					disabled={joining}
					onClick={() => void party.answerLink(false)}
					type="button"
				>
					No thanks
				</button>
			</div>
		</li>
	);
}

export function PartyNotices({ party }: { party: PartyState }) {
	const status = party.status;
	const invites = status?.invites ?? [];
	const queue = status?.queue ?? null;

	// A new invite makes the same sound as a trade invite.
	const newest = invites[0]?.partyId ?? null;
	const announced = useRef<string | null>(null);
	useEffect(() => {
		if (newest && announced.current !== newest) {
			playSound("notify");
		}
		announced.current = newest;
	}, [newest]);

	// The queue found a server: say it from any screen.
	const readyAddress =
		queue?.stage === "ready" ? (queue.match?.connectAddress ?? null) : null;
	const readyLabel = queue?.match?.label ?? "";
	const readyFor = useRef<string | null>(null);
	useEffect(() => {
		if (!readyAddress) {
			// Cancelled, joined or timed out: the old Join button must go.
			readyFor.current = null;
			toast.dismiss(READY_TOAST);
			return;
		}
		if (readyFor.current === readyAddress) {
			return;
		}
		readyFor.current = readyAddress;
		playSound("queue");
		toast.success("Your game is ready", {
			action: {
				label: "Join",
				onClick: () => {
					playSound("join");
					window.location.href = `steam://connect/${readyAddress}`;
				},
			},
			description: readyLabel || undefined,
			duration: 30_000,
			id: READY_TOAST,
		});
	}, [readyAddress, readyLabel]);

	const shown = invites.slice(0, SHOWN_INVITES);
	if (shown.length === 0 && !party.linkCode) {
		return null;
	}
	return (
		<section aria-label="Party invites" className="pt-notices">
			<ul aria-live="polite">
				<LinkPrompt party={party} />
				{shown.map((invite) => {
					const joining = party.busy(`join:${invite.partyId}`);
					const declining = party.busy(`decline:${invite.partyId}`);
					return (
						<li className="pt-notice" key={invite.partyId}>
							<Face
								image={invite.from.image}
								name={invite.from.displayName}
								size={44}
							/>
							<div className="pt-notice__text">
								<b>{invite.from.displayName} invited you to their party</b>
								<small>
									{invite.members} merc{invite.members === 1 ? "" : "s"} in it
									now
								</small>
							</div>
							<div className="pt-notice__actions">
								<button
									className="rn-btn rn-btn--sm rn-btn--go"
									disabled={joining || declining}
									onClick={() => void party.join({ partyId: invite.partyId })}
									type="button"
								>
									{joining ? "Joining" : "Accept"}
								</button>
								<button
									className="rn-btn rn-btn--sm"
									disabled={joining || declining}
									onClick={() => void party.decline(invite.partyId)}
									type="button"
								>
									Decline
								</button>
							</div>
						</li>
					);
				})}
			</ul>
			{invites.length > SHOWN_INVITES ? (
				<p className="pt-quiet">
					{invites.length - SHOWN_INVITES} more invite
					{invites.length - SHOWN_INVITES === 1 ? "" : "s"} after these
				</p>
			) : null}
		</section>
	);
}
