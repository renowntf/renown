// What the Discord link page shows, from its state alone (the panel,
// discord-link-panel.tsx, holds the state and makes the calls). The confirm
// step names the Discord user in full and says what linking hands them, so a
// link page sent by someone else is not confirmed by mistake.

import Link from "next/link";

import SteamSignInButton from "@/components/steam-sign-in-button";
import type { CurrentLink, LinkPreview } from "@/lib/discord-link";

export interface LinkNote {
	good: boolean;
	text: string;
}

export type DiscordLinkState =
	| { kind: "loading" }
	/** Signed out; `hadCode` when the page came from /link. */
	| { hadCode: boolean; kind: "guest" }
	| { kind: "no-steam" }
	/** The link could not be read: nothing is shown as linked or not. */
	| { kind: "failed"; text: string }
	| {
			busy: boolean;
			current: CurrentLink | null;
			kind: "ready";
			note: LinkNote | null;
			/** The /link page's Discord user, waiting for Link. */
			offer: LinkPreview | null;
	  };

export interface DiscordLinkActions {
	onDecline: () => void;
	onLink: () => void;
	onUnlink: () => void;
}

const WHEN: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

function Offer({
	busy,
	offer,
	onDecline,
	onLink,
}: { busy: boolean; offer: LinkPreview } & Pick<DiscordLinkActions, "onDecline" | "onLink">) {
	return (
		<div data-testid="discord-offer">
			<h2>Link this Discord account?</h2>
			<ul className="rn-account__methods">
				<li className="rn-account__method">
					<span>Discord</span>
					<strong data-testid="discord-offer-name">{offer.discordName}</strong>
				</li>
			</ul>
			<p className="rn-account__note" data-good={false} role="alert">
				Only press Link if <b>{offer.discordName}</b> is your own Discord account. That
				account can then show your Renown records and change what you wear, from Discord.
			</p>
			{offer.replaces ? (
				<p data-testid="discord-offer-replaces">
					Your Steam account is linked to <b>{offer.replaces}</b> now. Linking moves it to{" "}
					<b>{offer.discordName}</b>.
				</p>
			) : null}
			<p>This link page ends {offer.expiresAt.toLocaleString(undefined, WHEN)}.</p>
			<div className="rn-form__row">
				<button
					className="rn-btn rn-btn--go"
					data-testid="discord-link"
					disabled={busy}
					onClick={onLink}
					type="button"
				>
					Link
				</button>
				<button className="rn-btn" disabled={busy} onClick={onDecline} type="button">
					This is not me
				</button>
			</div>
		</div>
	);
}

function Current({
	busy,
	current,
	offered,
	onUnlink,
}: {
	busy: boolean;
	current: CurrentLink | null;
	offered: boolean;
	onUnlink: () => void;
}) {
	return (
		<>
			<h2>Linked Discord account</h2>
			<ul className="rn-account__methods">
				<li className="rn-account__method" data-testid="discord-current">
					<span>Discord</span>
					<strong data-missing={!current}>{current ? current.discordName : "Not linked"}</strong>
				</li>
			</ul>
			{current ? (
				<>
					<p>Linked {current.linkedAt.toLocaleString(undefined, WHEN)}.</p>
					<button
						className="rn-btn"
						data-testid="discord-unlink"
						disabled={busy}
						onClick={onUnlink}
						type="button"
					>
						Unlink
					</button>
				</>
			) : offered ? null : (
				<p>Run /link in Renown's Discord app to get a link page for your Discord account.</p>
			)}
		</>
	);
}

function Body({ actions, state }: { actions: DiscordLinkActions; state: DiscordLinkState }) {
	switch (state.kind) {
		case "loading":
			return <p role="status">Reading your account.</p>;
		case "guest":
			return (
				<>
					<p>Sign in with Steam to link your Discord account.</p>
					<SteamSignInButton />
					{state.hadCode ? (
						<p>Then open the link from Discord again. It works for ten minutes after /link.</p>
					) : null}
				</>
			);
		case "no-steam":
			return (
				<>
					<p>
						A Discord account links to a Steam account. Connect Steam to this account first.
					</p>
					<SteamSignInButton label="Connect Steam" link />
				</>
			);
		case "failed":
			return (
				<p className="rn-account__note" data-good={false} role="alert">
					{state.text}
				</p>
			);
		case "ready":
			return (
				<>
					{state.note ? (
						<p
							className="rn-account__note"
							data-good={state.note.good}
							data-testid="discord-note"
							role="status"
						>
							{state.note.text}
						</p>
					) : null}
					{state.offer ? (
						<Offer
							busy={state.busy}
							offer={state.offer}
							onDecline={actions.onDecline}
							onLink={actions.onLink}
						/>
					) : null}
					<Current
						busy={state.busy}
						current={state.current}
						offered={state.offer !== null}
						onUnlink={actions.onUnlink}
					/>
				</>
			);
	}
}

export function DiscordLinkView({
	actions,
	state,
}: {
	actions: DiscordLinkActions;
	state: DiscordLinkState;
}) {
	return (
		<section
			aria-labelledby="renown-discord-title"
			className="rn-paper rn-form rn-login"
			data-testid="discord-link-page"
		>
			<p className="rn-eyebrow">Service record</p>
			<h1 id="renown-discord-title">Discord</h1>
			<Body actions={actions} state={state} />
			<Link className="rn-textlink" href="/account">
				Back to Account
			</Link>
		</section>
	);
}
