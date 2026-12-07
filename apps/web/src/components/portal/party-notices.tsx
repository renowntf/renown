"use client";

// Party news that waits on the page: the invite link this visit came with,
// and for the leader the friends who asked to join (when the leader's invite
// mode is "Friends must request to join", matchmaking-settings.tsx). Invites
// to someone's party and the moment the queue has a server are TF2
// notification cards now (see components/notifications), so the site has one
// notification look.

import { steamRequiredLine } from "@renown/game-data";

import { isPartyLeader } from "../party-view";
import { steamSignInUrl } from "../steam-sign-in-button";
import type { PartyState } from "../use-party";

import "../../styles/party.css";

function goToSteamSignIn(): void {
	window.location.assign(steamSignInUrl());
}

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
				</div>
				<div className="pt-notice__actions">
					<button
						className="rn-btn rn-btn--sm rn-btn--blu"
						onClick={goToSteamSignIn}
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
					<b>{steamRequiredLine("party")}</b>
				</div>
				<div className="pt-notice__actions">
					<button
						className="rn-btn rn-btn--sm rn-btn--blu"
						onClick={goToSteamSignIn}
						type="button"
					>
						Sign in with Steam
					</button>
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

/** Friends who asked to join, for the leader to let in or not. */
function JoinRequests({ party }: { party: PartyState }) {
	const status = party.status;
	if (!(status && isPartyLeader(status))) {
		return null;
	}
	return (status.party?.requests ?? []).map((request) => {
		const key = `request:${request.steamId}`;
		const busy = party.busy(key);
		return (
			<li className="pt-notice" key={request.steamId}>
				<div className="pt-notice__text">
					<b>{request.displayName} asks to join your party</b>
				</div>
				<div className="pt-notice__actions">
					<button
						className="rn-btn rn-btn--sm rn-btn--go"
						disabled={busy}
						onClick={() => void party.answerRequest(request.steamId, true)}
						type="button"
					>
						Accept
					</button>
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy}
						onClick={() => void party.answerRequest(request.steamId, false)}
						type="button"
					>
						Decline
					</button>
				</div>
			</li>
		);
	});
}

export function PartyNotices({ party }: { party: PartyState }) {
	const requests = party.status?.party?.requests?.length ?? 0;
	if (!(party.linkCode || requests > 0)) {
		return null;
	}
	return (
		<section aria-label="Party invites" className="pt-notices">
			<ul aria-live="polite">
				<LinkPrompt party={party} />
				<JoinRequests party={party} />
			</ul>
		</section>
	);
}
