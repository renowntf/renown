// What the Discord link page shows, from its state alone (the panel,
// discord-link-panel.tsx, holds the state; discord-link-flow.ts makes each
// step). The offer names the Discord account in full (its name and @ name)
// and says what linking hands it, so a link page sent by someone else is not
// used by mistake. Link here links nothing: the page then says to finish in
// Discord, where the owner of that Discord account has the last word.

import Link from "next/link";

import { SkelLines } from "@/components/skeleton-bars";
import SteamSignInButton from "@/components/steam-sign-in-button";
import {
	type CurrentLink,
	discordLabel,
	type LinkPreview,
} from "@/lib/discord-link";
import { zoneWords } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";

import type { DiscordLinkState } from "./discord-link-flow";

export interface DiscordLinkActions {
	onDecline: () => void;
	onLink: () => void;
	/** Opens the page again after a call that failed. */
	onRetry: () => void;
	onUnlink: () => void;
}

const WHEN: Intl.DateTimeFormatOptions = {
	dateStyle: "medium",
	timeStyle: "short",
};

function Offer({
	busy,
	offer,
	onDecline,
	onLink,
}: { busy: boolean; offer: LinkPreview } & Pick<
	DiscordLinkActions,
	"onDecline" | "onLink"
>) {
	const zone = useTimeZone();
	return (
		<div data-testid="discord-offer">
			<h2>Link this Discord account?</h2>
			<ul className="rn-account__methods">
				<li className="rn-account__method">
					<span>Discord</span>
					<strong data-testid="discord-offer-name">
						{discordLabel(offer)}
					</strong>
				</li>
			</ul>
			<p className="rn-account__note" data-good={false} role="alert">
				Only press Link if <b>{discordLabel(offer)}</b> is your own Discord
				account. That account can then show your Renown records and change what
				you wear, from Discord.
			</p>
			{offer.replaces ? (
				<p data-testid="discord-offer-replaces">
					Your Steam account is linked to <b>{offer.replaces}</b> now. Linking
					moves it to <b>{offer.discordName}</b>.
				</p>
			) : null}
			<p>
				Link does not finish it: {offer.discordName} then confirms your Steam
				account in Discord. This link page ends{" "}
				{zoneWords(offer.expiresAt, WHEN, zone)}.
			</p>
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
				<button
					className="rn-btn"
					disabled={busy}
					onClick={onDecline}
					type="button"
				>
					This is not me
				</button>
			</div>
		</div>
	);
}

/** Link was pressed: the last step is the Discord user's, in Discord. */
function Waiting({ waiting }: { waiting: LinkPreview }) {
	const zone = useTimeZone();
	return (
		<div data-testid="discord-waiting">
			<h2>Finish in Discord</h2>
			<ul className="rn-account__methods">
				<li className="rn-account__method">
					<span>Discord</span>
					<strong data-testid="discord-waiting-name">
						{discordLabel(waiting)}
					</strong>
				</li>
			</ul>
			<ol>
				<li>
					Go back to the /link message in Discord and press{" "}
					<b>Finish linking</b>.
				</li>
				<li>
					Discord shows the Steam account that pressed Link here. If it is
					yours, press <b>Yes, link it</b>.
				</li>
			</ol>
			<p className="rn-account__note" data-good={false} role="status">
				Nothing is linked yet. Only {waiting.discordName} can finish it, in
				Discord, before {zoneWords(waiting.expiresAt, WHEN, zone)}. This page
				shows the link as it is made.
			</p>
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
	const zone = useTimeZone();
	return (
		<>
			<h2>Linked Discord account</h2>
			<ul className="rn-account__methods">
				<li className="rn-account__method" data-testid="discord-current">
					<span>Discord</span>
					<strong data-missing={!current}>
						{current ? discordLabel(current) : "Not linked"}
					</strong>
				</li>
			</ul>
			{current ? (
				<>
					<p>Linked {zoneWords(current.linkedAt, WHEN, zone)}.</p>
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
			) : null}
			{current || offered ? null : (
				<p>
					Run /link in Renown's Discord app to get a link page for your Discord
					account.
				</p>
			)}
		</>
	);
}

function Body({
	actions,
	state,
}: {
	actions: DiscordLinkActions;
	state: DiscordLinkState;
}) {
	switch (state.kind) {
		case "loading":
		case "off":
			// "off" never draws: the panel answers the site's 404 first.
			return (
				<SkelLines
					height={40}
					label="Reading your Discord link"
					widths={["100%", "100%", "45%"]}
				/>
			);
		case "guest":
			return (
				<>
					<p>Sign in with Steam to link your Discord account.</p>
					<SteamSignInButton />
					{state.hadCode ? (
						<p>
							Then open the link from Discord again. It works for ten minutes
							after /link.
						</p>
					) : null}
				</>
			);
		case "no-steam":
			return (
				<>
					<p>
						A Discord account links to a Steam account. Connect Steam to this
						account first.
					</p>
					<SteamSignInButton label="Connect Steam" link />
				</>
			);
		case "failed":
			return (
				<>
					<p className="rn-account__note" data-good={false} role="alert">
						{state.text}
					</p>
					<button className="rn-btn" onClick={actions.onRetry} type="button">
						Try again
					</button>
				</>
			);
		default:
			// Ready: the code's offer, if any, then the current link.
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
					{state.waiting ? <Waiting waiting={state.waiting} /> : null}
					<Current
						busy={state.busy}
						current={state.current}
						offered={state.offer !== null || state.waiting !== null}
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
				Back to your account
			</Link>
		</section>
	);
}
