"use client";

// The birthday cake your friends fill one slice each. A slice arrives as a
// gift-wrapped parcel in the paper its sender picked; unwrapping it puts the
// slice on the cake. The XP of a slice is owed when it is sent, so a parcel
// left closed costs nothing.

import type { BirthdayStatus, CakeSlice } from "@renown/game-data";
import {
	CAKE_SLICE_XP,
	CAKE_SLICES,
	CAKE_WHOLE_NAMEPLATE,
	CAKE_WHOLE_XP,
	CAKE_WRAP_PAPERS,
	isBirthdayWeek,
	isWrapped,
} from "@renown/game-data";
import { useState } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import type { BirthdayState } from "../use-birthday";
import { Parcel } from "./birthday-view-parcel";
import { formatNumber, Rule } from "./shared";

/** A round cake from above, eight slices. A slice from a friend is iced with
 *  a cherry on; a slice still to come is an empty spot on the plate. */
function Cake({ candles, slices }: { candles: number; slices: number }) {
	const wedge = (index: number) => {
		const a0 = (index / CAKE_SLICES) * Math.PI * 2 - Math.PI / 2;
		const a1 = ((index + 1) / CAKE_SLICES) * Math.PI * 2 - Math.PI / 2;
		const r = 92;
		const gap = 0.025;
		const x0 = 100 + r * Math.cos(a0 + gap);
		const y0 = 100 + r * Math.sin(a0 + gap);
		const x1 = 100 + r * Math.cos(a1 - gap);
		const y1 = 100 + r * Math.sin(a1 - gap);
		const mid = (a0 + a1) / 2;
		return {
			cherry: { x: 100 + 68 * Math.cos(mid), y: 100 + 68 * Math.sin(mid) },
			d: `M100 100 L${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`,
		};
	};
	const lit = Math.min(Math.max(candles, 1), 12);
	return (
		<svg
			aria-label={`${slices} of ${CAKE_SLICES} slices on the cake`}
			className="bd-cake"
			role="img"
			viewBox="0 0 200 200"
		>
			<circle cx="100" cy="100" fill="var(--bd-plate)" r="99" />
			<circle
				cx="100"
				cy="100"
				fill="none"
				r="96"
				stroke="var(--bd-plate-rim)"
				strokeWidth="2"
			/>
			{Array.from({ length: CAKE_SLICES }, (_, index) => {
				const { cherry, d } = wedge(index);
				const got = index < slices;
				return (
					<g data-got={got} key={d}>
						<path
							className="bd-cake__slice"
							d={d}
							fill={got ? "#f6d9a8" : "none"}
							stroke={got ? "#e9a3b9" : "var(--bd-plate-rim)"}
							strokeDasharray={got ? undefined : "5 5"}
							strokeWidth={got ? 5 : 2}
						/>
						{got ? (
							<>
								<circle cx={cherry.x} cy={cherry.y} fill="#b8383b" r="7" />
								<circle
									cx={cherry.x - 2}
									cy={cherry.y - 2}
									fill="#fff"
									opacity=".5"
									r="2"
								/>
							</>
						) : null}
					</g>
				);
			})}
			{/* A candle for every birthday with Renown, round the middle. */}
			{Array.from({ length: lit }, (_, index) => {
				const angle = (index / lit) * Math.PI * 2 - Math.PI / 2;
				const ring = lit === 1 ? 0 : 20;
				const x = 100 + ring * Math.cos(angle);
				const y = 100 + ring * Math.sin(angle);
				return (
					<g className="bd-cake__candle" key={`c${index}`}>
						<rect
							fill="#5885a2"
							height="14"
							rx="2"
							width="6"
							x={x - 3}
							y={y - 10}
						/>
						<path
							className="bd-cake__flame"
							d={`M${x} ${y - 22} q5 6 0 9 q-5 -3 0 -9Z`}
							fill="#f2c14e"
						/>
					</g>
				);
			})}
		</svg>
	);
}

/** The parcels still closed, each a key that unwraps it. */
function Parcels({
	birthday,
	parcels,
}: {
	birthday: BirthdayState;
	parcels: readonly CakeSlice[];
}) {
	// Only a parcel being opened waits; the others stay ready to unwrap.
	const [opening, setOpening] = useState<readonly string[]>([]);

	async function unwrap(slice: CakeSlice) {
		const from = slice.fromSteamId;
		if (!from) {
			return;
		}
		setOpening((ids) => [...ids, from]);
		playSound("item-paper");
		const ok = await birthday.unwrap(from);
		setOpening((ids) => ids.filter((id) => id !== from));
		if (ok) {
			playSound("item-drop");
			toast.success(`A slice from ${slice.fromName} is on your cake.`);
		} else {
			playSound("error");
			toast.error("Could not unwrap it. Try again in a minute.");
		}
	}

	return (
		<div className="bd-parcels">
			<h3 className="bd-parcels__title">
				{parcels.length === 1
					? "1 parcel to unwrap"
					: `${parcels.length} parcels to unwrap`}
			</h3>
			<ul>
				{parcels.map((slice) => {
					const open = opening.includes(slice.fromSteamId ?? "");
					return slice.wrap ? (
						<li key={slice.fromSteamId}>
							<button
								className="bd-gift"
								data-opening={open}
								data-sound="none"
								disabled={open}
								onClick={() => void unwrap(slice)}
								title={CAKE_WRAP_PAPERS[slice.wrap].label}
								type="button"
							>
								<Parcel wrap={slice.wrap} />
								<span className="bd-gift__from">
									<small>From</small>
									{slice.fromName}
								</span>
								<span className="rn-btn rn-btn--go rn-btn--sm">Unwrap</span>
							</button>
						</li>
					) : null;
				})}
			</ul>
		</div>
	);
}

export function CakePanel({
	birthday,
	status,
	now,
}: {
	birthday: BirthdayState;
	now: Date;
	status: BirthdayStatus;
}) {
	const slices = status.cake.length;
	const parcels = status.cake.filter(isWrapped);
	const onCake = status.cake.filter((slice) => !isWrapped(slice));
	const week = status.birthday ? isBirthdayWeek(status.birthday, now) : false;
	return (
		<section aria-labelledby="bd-cake-title" className="rn-panel bd-cakebox">
			<Rule note={`${slices} of ${CAKE_SLICES}`}>
				<span id="bd-cake-title">Your cake</span>
			</Rule>
			<div className="bd-cakebox__body">
				<Cake candles={Math.max(1, status.celebrated)} slices={onCake.length} />
				<div className="bd-cakebox__text">
					<p>
						Each slice +{CAKE_SLICE_XP} XP. A whole cake +
						{formatNumber(CAKE_WHOLE_XP)} XP and, the first time,{" "}
						{CAKE_WHOLE_NAMEPLATE.label.replace("Nameplate: ", "the ")}{" "}
						nameplate.
					</p>
					{onCake.length > 0 ? (
						<ul className="bd-givers">
							{onCake.map((slice) => (
								<li key={`${slice.fromName}-${slice.at}`}>
									<i aria-hidden="true" />
									{slice.fromName}
								</li>
							))}
						</ul>
					) : null}
					{slices === 0 ? (
						<p className="bd-muted">
							{week ? "No slices yet." : "Slices arrive on your birthday week."}
						</p>
					) : null}
				</div>
			</div>
			{parcels.length > 0 ? (
				<Parcels birthday={birthday} parcels={parcels} />
			) : null}
		</section>
	);
}
