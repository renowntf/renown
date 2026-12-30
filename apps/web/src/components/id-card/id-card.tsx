"use client";

// The Renown ID card (#289): a riveted metal plate in a timber frame, the
// merc's number stamped in its middle and a paper label with their name and
// title at its foot. Gold for the first hundred, silver up to a thousand,
// steel after. lib/og-member-card.tsx draws the same card for link previews.

import type { MemberCard } from "@renown/game-data";
import { memberCardFinish, memberNumberText } from "@renown/game-data";
import { useRef } from "react";

import { useIdCardTilt } from "./use-id-card-tilt";

import "../../styles/id-card.css";

export function IdCard({ card }: { card: MemberCard }) {
	const stage = useRef<HTMLDivElement>(null);
	useIdCardTilt(stage);
	const number = memberNumberText(card.number);
	return (
		<div
			className="idc"
			data-finish={memberCardFinish(card.number)}
			data-testid="id-card"
			ref={stage}
		>
			<div className="idc__frame">
				<div className="idc__plate">
					<i aria-hidden="true" className="idc__rivets" />
					<p className="idc__brand">
						{/* biome-ignore lint/performance/noImgElement: a small mark from public/ */}
						<img
							alt=""
							height={128}
							src="/assets/renown/logo/rosette-round-128.png"
							width={128}
						/>
						<span>
							Renown<em>.tf</em>
						</span>
					</p>
					<p className="idc__number" data-length={Math.min(number.length, 7)}>
						{number}
					</p>
					<p className="idc__label">
						<b data-long={card.name.length > 16 ? "" : undefined}>
							{card.name}
						</b>
						<span>{card.role}</span>
					</p>
					<i aria-hidden="true" className="idc__light" />
				</div>
			</div>
		</div>
	);
}
