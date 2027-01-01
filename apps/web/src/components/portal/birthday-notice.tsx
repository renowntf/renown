"use client";

// The birthday line on Play (lobby/lobby-orders.tsx), apart from the gifts
// screen (birthday-view.tsx) so the lobby does not load the crate and the cake.

import {
	CAKE_GIVER_XP,
	CAKE_SLICE_XP,
	giftState,
	isBirthdayWeek,
	wrappedSlices,
} from "@renown/game-data";

import { useBirthday } from "../use-birthday";
import { PartyHatMini } from "./birthday-view-art";
import { useNow } from "./use-now";

import "../../styles/birthday/play-notice.css";

/** A birthday week starts and ends with a day: looked at every minute. */
const WEEK_CLOCK_MS = 60_000;

/** Where Items opens on its Gifts page. */
export const GIFTS_HASH = "#gifts";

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
	const now = new Date(useNow(WEEK_CLOCK_MS));
	if (!status) {
		return null;
	}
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
