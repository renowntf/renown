"use client";

// Friends' birthdays, so you can send a slice of cake back. A slice goes
// gift-wrapped: "Wrap a slice" opens the paper picker (birthday-view-wrap.tsx).

import type { BirthdayFriend, CakeWrap } from "@renown/game-data";
import {
	CAKE_GIVER_XP,
	CAKE_WRAP_PAPERS,
	DEFAULT_CAKE_WRAP,
	daysToBirthday,
	formatBirthday,
	isBirthdayWeek,
} from "@renown/game-data";
import { useState } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import type { BirthdayState } from "../use-birthday";
import { PartyHatMini } from "./birthday-view-art";
import { WrapSheet } from "./birthday-view-wrap";
import { EmptyState, Rule } from "./shared";

function FriendRow({
	busy,
	friend,
	now,
	onSlice,
}: {
	busy: boolean;
	friend: BirthdayFriend;
	now: Date;
	onSlice: (friend: BirthdayFriend) => void;
}) {
	const live = isBirthdayWeek(friend.birthday, now);
	const days = daysToBirthday(friend.birthday, now);
	let when = formatBirthday(friend.birthday);
	if (live) {
		when =
			days === 0
				? "Birthday week"
				: `In ${days} ${days === 1 ? "day" : "days"}`;
	} else if (days <= 14) {
		when = `In ${days} days · ${formatBirthday(friend.birthday)}`;
	}
	return (
		<li className="rn-row bd-friend" data-live={live}>
			<span aria-hidden="true" className="bd-friend__face">
				{friend.avatar ? (
					// biome-ignore lint/performance/noImgElement: Steam avatars, small
					<img alt="" height={36} src={friend.avatar} width={36} />
				) : (
					friend.name.replace("Example ", "").slice(0, 1)
				)}
				{live ? <PartyHatMini /> : null}
			</span>
			<span className="rn-row__name">
				{friend.name}
				<small>{when}</small>
			</span>
			{live ? (
				friend.sliceSent ? (
					<span className="bd-sent">Slice sent</span>
				) : (
					<button
						className="rn-btn rn-btn--go"
						disabled={busy}
						onClick={() => onSlice(friend)}
						type="button"
					>
						Wrap a slice
						<small>+{CAKE_GIVER_XP} XP</small>
					</button>
				)
			) : null}
		</li>
	);
}

export function FriendsPanel({
	birthday,
	name,
	now,
}: {
	birthday: BirthdayState;
	/** The merc's own name, for the tag on the parcel. */
	name: string;
	now: Date;
}) {
	// The friend stays while the sheet closes, so its title does not blank.
	const [picked, setPicked] = useState<BirthdayFriend | null>(null);
	const [wrapping, setWrapping] = useState(false);
	const [wrap, setWrap] = useState<CakeWrap>(DEFAULT_CAKE_WRAP);
	const friends = (birthday.status?.friends ?? []).toSorted((a, b) => {
		const liveA = isBirthdayWeek(a.birthday, now) ? 0 : 1;
		const liveB = isBirthdayWeek(b.birthday, now) ? 0 : 1;
		return (
			liveA - liveB ||
			daysToBirthday(a.birthday, now) - daysToBirthday(b.birthday, now)
		);
	});

	async function slice(friend: BirthdayFriend) {
		const sent = await birthday.giveSlice(friend.steamId, wrap);
		if ("status" in sent) {
			setWrapping(false);
			playSound("item-drop");
			toast.success(
				`Slice sent to ${friend.name} in ${CAKE_WRAP_PAPERS[wrap].label}. +${CAKE_GIVER_XP} XP`
			);
		} else {
			playSound("error");
			toast.error(sent.refusal ?? "Could not send it. Try again in a minute.");
		}
	}

	return (
		<section aria-labelledby="bd-friends-title" className="bd-friends">
			<Rule>
				<span id="bd-friends-title">Friends' birthdays</span>
			</Rule>
			{friends.length > 0 ? (
				<ul className="rn-rows">
					{friends.map((friend) => (
						<FriendRow
							busy={birthday.busy}
							friend={friend}
							key={friend.steamId}
							now={now}
							onSlice={(entry) => {
								setPicked(entry);
								setWrapping(true);
							}}
						/>
					))}
				</ul>
			) : (
				<EmptyState title="No friends' birthdays yet" />
			)}
			<WrapSheet
				busy={birthday.busy}
				friend={picked}
				from={name}
				onOpenChange={setWrapping}
				onPick={setWrap}
				onSend={() => {
					if (picked) {
						void slice(picked);
					}
				}}
				open={wrapping}
				wrap={wrap}
			/>
		</section>
	);
}
