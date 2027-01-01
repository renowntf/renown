"use client";

// The recruiting office. Before the servers open, an account holds a place on
// the list; once they are open the page sends people to Play. A recruitment
// poster on the left; on the right the recruit's draft
// card, where they say where they want a server and, if they like, where to
// send the notice that the servers are open.

import { PLAY_PATH, serverStatusLine } from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";

import { JoinSteps } from "@/components/enlist-cta";
import {
	ENLIST_REGIONS,
	type EnlistRegion,
	recruitNumber,
	rememberCallUp,
	saveProblem,
	useEnlistment,
} from "@/components/enlistment";
import { LinkSteamPanel } from "@/components/link-steam-panel";
import { useOnline } from "@/components/offline";
import { SoloFrame } from "@/components/portal/solo-frame";
import { RecruitDriveBoard } from "@/components/recruit-drive";
import { SEASON_UPDATE_TITLE } from "@/components/season-0/season-update";
import {
	SessionCheckPage,
	sessionCheckFailed,
} from "@/components/shell/session-check";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { useRecruitDrive } from "@/components/use-recruit-drive";
import { useAccountTimeZone } from "@/lib/time-zone/account";
import { zoneWords } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { useSession } from "@/lib/use-session";

import "../../styles/recruit.css";
import "../../styles/drive.css";

/** A Steam account has no address of its own: it gets this stand-in. */
const STAND_IN_DOMAIN = "@renown.tf";

/** Once play is open, the first game server a merc joins puts them on the list. */
const NUMBER_LATER =
	"You get your recruit number when you first join a server.";

const SIGNED_UP: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "long",
	year: "numeric",
};

/** The tally of recruits, in four or more number wheels: 0127. */
function Tally({ recruits }: { recruits: number | null }) {
	// The API answers 0 when it could not count.
	const digits = recruits ? String(recruits).padStart(4, "0") : "----";
	return (
		<div className="enl-tally">
			<span
				aria-label={
					recruits ? `${recruits} mercs enlisted` : "Counting recruits"
				}
				className="enl-tally__wheels"
				role="img"
			>
				{[...digits].map((digit, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
					<b key={index}>{digit}</b>
				))}
			</span>
			<small>
				mercs enlisted
				<br />
				so far
			</small>
		</div>
	);
}

/** The card of a guest. */
function GuestCard({ open }: { open: boolean }) {
	return (
		<>
			<p className="enl-card__lead">
				{open
					? `The servers are open. Sign in, pick a playlist and play. ${NUMBER_LATER}`
					: `${serverStatusLine(false)}. Sign in now to hold your place on the list and get a recruit number. It takes ten seconds and costs nothing.`}
			</p>
			<SteamSignInButton
				className="enl-steam"
				label={open ? "Sign in with Steam" : "Enlist with Steam"}
			/>
			<p className="enl-card__or">
				No Steam to hand?{" "}
				<Link className="rn-textlink" href="/login#new">
					{open ? "Sign up with an email" : "Enlist with an email"}
				</Link>
			</p>
		</>
	);
}

export default function EnlistPage() {
	const zone = useTimeZone();
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	useAccountTimeZone(sessionCheck);
	const online = useOnline();
	const userId = session?.user?.id ?? null;
	const gate = useEnlistment(userId, !isPending && online);
	const me = gate.me;
	const closedLine = serverStatusLine(gate.open);
	// No notice to ask for once play is open; an address on the list can go.
	const asksNotice = !gate.open || me?.email != null;
	const drive = useRecruitDrive(me !== null && !gate.open);
	// Keep a friend's call-up code from the link until the visitor enlists.
	// Then take ?by= off the address, so the page reads /enlist.
	useEffect(() => {
		if (rememberCallUp(window.location.search)) {
			const url = new URL(window.location.href);
			url.searchParams.delete("by");
			window.history.replaceState(window.history.state, "", url);
		}
	}, []);
	const [region, setRegion] = useState<EnlistRegion | "">("");
	const [notify, setNotify] = useState(false);
	const [email, setEmail] = useState("");

	// The form starts from what is saved, and again after each save.
	const savedKey = me ? `${me.number}:${me.region}:${me.email}` : "";
	const [shownKey, setShownKey] = useState("");
	if (shownKey !== savedKey) {
		setShownKey(savedKey);
		if (me) {
			setRegion(me.region ?? "");
			setNotify(me.email !== null);
			setEmail(me.email ?? "");
		}
	}

	const accountEmail = session?.user?.email ?? "";
	function toggleNotify(next: boolean) {
		setNotify(next);
		if (next && !email && !accountEmail.endsWith(STAND_IN_DOMAIN)) {
			setEmail(accountEmail);
		}
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const address = notify && email.trim() ? email.trim() : null;
		const saved = await gate.save({
			email: address,
			region: region || null,
		});
		if (saved) {
			toast.success("Enlistment saved");
		} else {
			toast.error(saveProblem(navigator.onLine, address));
		}
	}

	let body: ReactNode;
	if (isPending || (userId && !me && gate.status === "loading")) {
		body = (
			<p aria-live="polite" className="enl-card__lead">
				Checking the list.
			</p>
		);
	} else if (sessionCheckFailed(sessionCheck)) {
		// The check got no answer: the merc may well be signed in.
		body = <SessionCheckPage label="Enlistment" onRetry={() => refetch()} />;
	} else if (!userId) {
		body = <GuestCard open={gate.open} />;
	} else if (me) {
		body = (
			<>
				<span className="rn-stamp enl-card__stamp">Enlisted</span>
				{closedLine ? <p className="enl-card__lead">{closedLine}.</p> : null}
				<dl className="enl-card__facts">
					<div>
						<dt>Signed up</dt>
						<dd>{zoneWords(me.enlistedAt, SIGNED_UP, zone)}</dd>
					</div>
					<div>
						<dt>Status</dt>
						<dd>{gate.open ? "Cleared for duty" : "Awaiting orders"}</dd>
					</div>
				</dl>
				<form className="enl-form" onSubmit={submit}>
					<fieldset className="enl-regions">
						<legend>Where do you play?</legend>
						<div className="enl-regions__tags">
							{ENLIST_REGIONS.map((entry) => (
								<label
									className="enl-region"
									data-picked={region === entry.id}
									key={entry.id}
								>
									<input
										checked={region === entry.id}
										name="enlist-region"
										onChange={() => setRegion(entry.id)}
										type="radio"
										value={entry.id}
									/>
									<span>{entry.label}</span>
								</label>
							))}
						</div>
					</fieldset>
					{asksNotice ? (
						<label className="enl-check" htmlFor="enlist-notify">
							<input
								checked={notify}
								id="enlist-notify"
								onChange={(event) => toggleNotify(event.target.checked)}
								type="checkbox"
							/>
							<span>Email me the day the servers open</span>
						</label>
					) : null}
					{notify ? (
						<label className="enl-email" htmlFor="enlist-email">
							Email
							<input
								autoComplete="email"
								className="rn-input"
								id="enlist-email"
								maxLength={254}
								onChange={(event) => setEmail(event.target.value)}
								required
								type="email"
								value={email}
							/>
						</label>
					) : null}
					{asksNotice ? (
						<p className="enl-hint">
							The address is used for that one notice and nothing else. Untick
							the box and save to take it off the list.
						</p>
					) : null}
					<button
						className="rn-btn rn-btn--go enl-save"
						disabled={gate.saving}
						type="submit"
					>
						{gate.saving ? "Saving" : "Save my orders"}
					</button>
				</form>
				{me.steam ? null : <LinkSteamPanel feature="queue" />}
			</>
		);
	} else if (gate.open) {
		body = (
			<>
				<p className="enl-card__lead">
					Renown is open. Head to Play and pick a playlist. {NUMBER_LATER}
				</p>
				<Link className="rn-btn rn-btn--go" href={PLAY_PATH}>
					Play
				</Link>
			</>
		);
	} else {
		body = (
			<p aria-live="polite" className="enl-card__lead">
				{online
					? "The list is unreachable right now. Try again in a minute."
					: "You are offline. Enlisting needs a connection."}
			</p>
		);
	}

	return (
		<SoloFrame kicker="Recruiting office" testId="enlist-page">
			<div className="enl">
				<figure className="enl-poster">
					<div className="enl-poster__art">
						<Image
							alt="Gray Mann's robot army stands under its carrier, a giant Heavy robot at the front."
							fill
							priority
							sizes="(max-width: 900px) 100vw, 520px"
							src="/assets/tf2/art/gray-horde.webp"
						/>
					</div>
					<figcaption>
						<span className="enl-poster__kicker">
							Mann Co. needs mercenaries
						</span>
						<strong>The robots are marching</strong>
						<span className="enl-poster__small">
							{gate.open ? "Play" : "Sign up for"} {SEASON_UPDATE_TITLE}
						</span>
					</figcaption>
					<span aria-hidden="true" className="enl-tape enl-tape--left" />
					<span aria-hidden="true" className="enl-tape enl-tape--right" />
				</figure>

				<section
					aria-labelledby="renown-enlist-title"
					className="rn-paper enl-card"
					data-enlisted={me !== null}
				>
					<header className="enl-card__head">
						<p className="rn-eyebrow">Form R-0 · Enlistment</p>
						<h1 id="renown-enlist-title">
							{/* The page's name for search and screen readers; the card
							    shows only the recruit's number. */}
							<span className="sr-only">Enlist for Renown: </span>
							<span className="enl-card__label">Recruit No.</span>
							{me ? (
								<b className="enl-card__number">
									{recruitNumber(me.number).replace("No. ", "")}
								</b>
							) : (
								<span
									aria-label="not given yet"
									className="enl-card__blank"
									role="img"
								/>
							)}
						</h1>
					</header>
					{body}
					<Tally recruits={gate.recruits} />
				</section>

				{drive.drive && me ? (
					<RecruitDriveBoard
						act={drive.act}
						busy={drive.busy}
						drive={drive.drive}
						number={recruitNumber(me.number)}
						steam={me.steam}
					/>
				) : null}
				{me || gate.open ? null : (
					<aside className="dr-teaser">
						<b>Recruitment drive</b>
						<span>
							Enlisted mercs earn XP: report for duty each day, bring friends in
							with your call-up link, and earn the Early Bird badge and the
							Squad Leader title.
						</span>
					</aside>
				)}

				<section aria-labelledby="rc-next" className="enl-next">
					<h2 id="rc-next">What happens next</h2>
					<JoinSteps />
					<p className="enl-next__links">
						<Link className="rn-textlink" href="/season-0">
							Read about the Renown Major Update
						</Link>
						<Link className="rn-textlink" href="/">
							Back to Play
						</Link>
					</p>
				</section>
			</div>
		</SoloFrame>
	);
}
