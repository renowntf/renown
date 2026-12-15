"use client";

// Gifts: birthdays. Your birthday on file (month and day, never the year),
// a gift-wrapped Mann Co. crate you untie on your birthday week, a cake your
// friends fill one gift-wrapped slice each (you unwrap them), their
// birthdays so you can wrap a slice back,
// and Team Fortress's own birthday party on 24 August. The rules live in
// game-data birthdays.ts, so the server pays exactly what this page shows.

import {
	CAKE_GIVER_XP,
	CAKE_SLICE_XP,
	giftState,
	isBirthdayWeek,
	wrappedSlices,
} from "@renown/game-data";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { LinkSteamPanel } from "../link-steam-panel";
import { useBirthday } from "../use-birthday";
import { PartyHatMini } from "./birthday-view-art";
import { CakePanel } from "./birthday-view-cake";
import { GiftCrate } from "./birthday-view-crate";
import { BirthdayFile } from "./birthday-view-file";
import { FriendsPanel } from "./birthday-view-friends";
import { Keepsakes, TfBirthday } from "./birthday-view-years";

export const GIFTS_HASH = "#gifts";

// ---------- The page ----------

export function GiftsPage({
	authenticated,
	name,
}: {
	authenticated: boolean;
	name: string;
}) {
	const birthday = useBirthday(authenticated);
	const [now, setNow] = useState(() => new Date());
	// The boost countdown and the week turn over while the page is open.
	useEffect(() => {
		const timer = window.setInterval(() => setNow(new Date()), 60_000);
		return () => window.clearInterval(timer);
	}, []);
	const { phase, status } = birthday;

	return (
		<div className="bd">
			<header className="bd-head">
				<div>
					<p className="rn-eyebrow">Gifts</p>
					<h2>Birthdays</h2>
				</div>
			</header>

			{phase === "ready" && status ? (
				<>
					<div className="bd-top">
						{status.birthday ? (
							<GiftCrate
								birthday={birthday}
								busy={birthday.busy}
								name={name}
								now={now}
								onOpen={() =>
									toast.success("Happy birthday! Double XP is on for a day.")
								}
								status={status}
							/>
						) : (
							<section
								className="bd-crate"
								data-phase="closed"
								data-state="none"
							>
								<div className="bd-crate__side">
									<p className="rn-eyebrow">Birthday crate</p>
									<h3>A crate with your name on it</h3>
									<p>
										File your birthday and every year a gift-wrapped crate waits
										for you on your birthday week: a keepsake, double XP for a
										day and Australium bars.
									</p>
								</div>
							</section>
						)}
						<BirthdayFile
							busy={birthday.busy}
							key={status.birthday ? "set" : "new"}
							onSave={birthday.save}
							status={status}
						/>
					</div>
					<div className="bd-cols">
						<CakePanel birthday={birthday} now={now} status={status} />
						<FriendsPanel birthday={birthday} name={name} now={now} />
					</div>
					<Keepsakes
						celebrated={status.celebrated}
						state={giftState(status, now)}
					/>
				</>
			) : null}

			{phase === "steam" && birthday.steam ? (
				<LinkSteamPanel feature={birthday.steam} />
			) : null}
			{phase === "failed" ? (
				<div className="rn-empty" role="status">
					<strong>Your birthday file did not load</strong>
					<button
						className="rn-btn rn-btn--sm"
						onClick={birthday.retry}
						type="button"
					>
						Try again
					</button>
				</div>
			) : null}

			{phase === "guest" ? <Keepsakes celebrated={0} state="none" /> : null}

			<TfBirthday now={now} />
		</div>
	);
}

/** On Play: a line when your crate is waiting, friends' parcels are still
 *  wrapped, or a friend has a birthday. */
export function BirthdayNotice({
	authenticated,
	name,
	onOpen,
}: {
	authenticated: boolean;
	name: string;
	/** Opens Items; the notice then points the address at Gifts. */
	onOpen: () => void;
}) {
	const { status } = useBirthday(authenticated);
	if (!status) {
		return null;
	}
	const now = new Date();
	const ready = giftState(status, now) === "ready";
	const friend = status.friends.find(
		(entry) => !entry.sliceSent && isBirthdayWeek(entry.birthday, now)
	);
	const parcels = wrappedSlices(status.cake);
	if (!(ready || parcels > 0 || friend)) {
		return null;
	}
	let title = `It is ${friend?.name}'s birthday week`;
	let line = `Wrap them a slice of cake: +${CAKE_GIVER_XP} XP for you, +${CAKE_SLICE_XP} XP for them.`;
	let go = "Wrap a slice";
	if (ready) {
		title = `Happy birthday, ${name}!`;
		line =
			parcels > 0
				? `Your birthday crate is waiting, with ${parcels === 1 ? "a parcel" : `${parcels} parcels`} from your friends.`
				: "Your birthday crate is waiting.";
		go = "Open it";
	} else if (parcels > 0) {
		title =
			parcels === 1
				? "A friend sent you cake"
				: `${parcels} friends sent you cake`;
		line = "Gift-wrapped and waiting on your Gifts page.";
		go = "Unwrap";
	}
	return (
		<button
			className="bd-notice"
			data-sound="item-paper"
			onClick={() => {
				onOpen();
				// Before Items reads the address, so it opens on Gifts.
				window.history.replaceState(null, "", `/items${GIFTS_HASH}`);
			}}
			type="button"
		>
			<span aria-hidden="true" className="bd-notice__hat">
				<PartyHatMini />
			</span>
			<span>
				<b>{title}</b>
				<small>{line}</small>
			</span>
			<span className="bd-notice__go">{go}</span>
		</button>
	);
}
