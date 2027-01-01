"use client";

// The gift-wrapped birthday crate: closed until your birthday week, then
// untied into the unbox reveal.

import type { BirthdayGift, BirthdayStatus } from "@renown/game-data";
import {
	birthdayGifts,
	birthdayWeek,
	daysToBirthday,
	giftState,
} from "@renown/game-data";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { reloadMyCosmetics } from "../cosmetics/my-cosmetics";
import { playSound } from "../sound";
import { type UnboxItem, UnboxReveal } from "../unbox/unbox-reveal";
import type { BirthdayState } from "../use-birthday";
import { BoostStamp, GiftArt, GiftSlot } from "./birthday-view-art";
import { HOUR, shortDate } from "./birthday-view-dates";

type CratePhase = "closed" | "opening" | "open";

/** A gift as a card in the unbox. */
function giftItem(gift: BirthdayGift): UnboxItem {
	return {
		art: <GiftArt gift={gift} />,
		key: gift.id,
		name: gift.label,
		note: gift.what,
		quality: gift.quality,
	};
}

/** The gift-wrapped crate, as the unbox draws it. */
const GIFT_CRATE = {
	label: "Birthday crate",
	look: "gift",
	series: "Fragile",
} as const;

export function GiftCrate({
	birthday,
	busy,
	name,
	now,
	onOpen,
	status,
}: {
	birthday: BirthdayState;
	busy: boolean;
	name: string;
	now: Date;
	onOpen: () => void;
	status: BirthdayStatus;
}) {
	const state = giftState(status, now);
	const [phase, setPhase] = useState<CratePhase>(
		state === "opened" ? "open" : "closed"
	);
	// The unbox over the page: it rattles until the server has opened it.
	const [unboxing, setUnboxing] = useState<{
		holding: boolean;
		items: readonly UnboxItem[];
	} | null>(null);
	useEffect(() => {
		if (state === "opened") {
			setPhase("open");
		}
	}, [state]);

	// The crate opened this time holds the next birthday's gifts; once open,
	// the count already includes it.
	const nth = state === "opened" ? status.celebrated : status.celebrated + 1;
	const gifts = birthdayGifts(nth);
	const week = status.birthday ? birthdayWeek(status.birthday, now) : null;
	const days = status.birthday ? daysToBirthday(status.birthday, now) : 0;

	async function untie() {
		if (busy || phase !== "closed" || state !== "ready") {
			return;
		}
		setPhase("opening");
		setUnboxing({ holding: true, items: gifts.map(giftItem) });
		const ok = await birthday.open();
		if (ok) {
			// The gifts are in the backpack now, and the bars in the purse.
			reloadMyCosmetics();
			setUnboxing((current) =>
				current ? { ...current, holding: false } : current
			);
			setPhase("open");
		} else {
			setUnboxing(null);
			playSound("error");
			setPhase("closed");
			toast.error("The crate would not open. Try again in a minute.");
		}
	}

	let tagLine = "";
	if (state === "waiting" && week) {
		tagLine = `Do not open before ${shortDate(week.opensAt)}`;
	} else if (state === "ready") {
		tagLine = "Open me!";
	} else {
		tagLine = `Opened · birthday no. ${status.celebrated}`;
	}

	return (
		<section
			aria-labelledby="bd-crate-title"
			className="bd-crate"
			data-phase={phase}
			data-state={state}
		>
			<div className="bd-crate__stage">
				<div className="bd-box">
					<div className="bd-box__lid">
						<span aria-hidden="true" className="bd-ribbon bd-ribbon--lid" />
					</div>
					<div className="bd-box__front">
						{["tl", "tr", "bl", "br"].map((corner) => (
							<span
								aria-hidden="true"
								className="bd-box__corner"
								data-corner={corner}
								key={corner}
							/>
						))}
						<span aria-hidden="true" className="bd-box__stencil">
							Mann Co.
							<small>Fragile · Birthday</small>
						</span>
						<span aria-hidden="true" className="bd-ribbon bd-ribbon--down" />
						<span aria-hidden="true" className="bd-ribbon bd-ribbon--across" />
					</div>
					<svg aria-hidden="true" className="bd-bow" viewBox="0 0 120 70">
						<path d="M60 38C40 6 6 4 8 30s38 16 52 8Z" fill="#b8383b" />
						<path d="M60 38c20-32 54-34 52-8s-38 16-52 8Z" fill="#b8383b" />
						<path
							d="M60 38C44 18 22 14 18 28c10 6 28 10 42 10Z"
							fill="#7a2427"
						/>
						<path
							d="M60 38c16-20 38-24 42-10-10 6-28 10-42 10Z"
							fill="#7a2427"
						/>
						<path
							d="M52 40 34 68l10-2 6 4 10-28ZM68 40l18 28-10-2-6 4-10-28Z"
							fill="#9e2f32"
						/>
						<rect fill="#d24b4e" height="16" rx="5" width="18" x="51" y="30" />
					</svg>
					{/* The paper tag tied to the bow. */}
					<div className="bd-gifttag">
						<i aria-hidden="true" />
						<span>To: {name}</span>
						<span>From: Mann Co.</span>
						<b>{tagLine}</b>
					</div>
				</div>
			</div>

			<div className="bd-crate__side">
				<p className="rn-eyebrow">Birthday crate</p>
				<h3 id="bd-crate-title">
					{state === "waiting"
						? days === 1
							? "Your crate arrives tomorrow"
							: `Your crate arrives in ${days} days`
						: state === "ready"
							? `Happy birthday, ${name}!`
							: "Many happy returns"}
				</h3>
				{state === "waiting" ? (
					<p>
						You can untie it from{" "}
						{week ? shortDate(week.opensAt) : "the day before"} until{" "}
						{week
							? shortDate(new Date(Date.parse(week.closesAt) - 1).toISOString())
							: "a week after"}
						.
					</p>
				) : null}
				{state === "ready" ? (
					<>
						<button
							className="rn-btn rn-btn--go bd-untie"
							disabled={busy || phase !== "closed"}
							onClick={() => void untie()}
							type="button"
						>
							{phase === "opening" ? "Untying" : "Untie the ribbon"}
						</button>
					</>
				) : null}
				{state === "opened" && status.boostUntil ? (
					<BoostLeft now={now} until={status.boostUntil} />
				) : null}
				{phase === "open" || state === "opened" ? (
					<ul aria-label="In your crate" className="bd-slots">
						{gifts.map((gift, index) => (
							<GiftSlot delay={0.15 * index} gift={gift} key={gift.id} />
						))}
					</ul>
				) : null}
			</div>
			{unboxing ? (
				<UnboxReveal
					crate={GIFT_CRATE}
					eyebrow={`Happy birthday, ${name}`}
					holding={unboxing.holding}
					items={unboxing.items}
					onKeep={() => {
						setUnboxing(null);
						onOpen();
					}}
				/>
			) : null}
		</section>
	);
}

function BoostLeft({ now, until }: { now: Date; until: string }) {
	const hours = Math.ceil((Date.parse(until) - now.getTime()) / HOUR);
	if (hours <= 0) {
		return null;
	}
	return (
		<p className="bd-boostline">
			<BoostStamp />
			<span>
				Double XP is on for {hours} more {hours === 1 ? "hour" : "hours"}.
			</span>
		</p>
	);
}
