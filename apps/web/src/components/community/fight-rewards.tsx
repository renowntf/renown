// The community fight's rewards: one track of what a merc earns by their own
// damage, then the prizes that hang on how the fight ends. A tick means the
// merc qualifies now; the XP comes when the fight ends.

import { type CSSProperties, useId } from "react";

import { useTimeZone, useTimeZoneKnown } from "@/lib/time-zone/store";
import { bossArt } from "./boss-art";
import { fightOver } from "./fight-facts";
import {
	fightPrizes,
	fightStops,
	prizesHeading,
	stopMarks,
} from "./fight-track";
import type { CommunityGoalEntry } from "./use-community-goals";

export function FightRewards({
	entry,
	festive,
	now,
}: {
	entry: CommunityGoalEntry;
	festive: boolean;
	now: number;
}) {
	const zone = useTimeZone();
	const zoneKnown = useTimeZoneKnown();
	const titleId = useId();
	const { definition, me, state } = entry;
	const stops = fightStops(definition);
	const marks = stopMarks(stops, me?.damage ?? 0, fightOver(state));
	const prizes = fightPrizes(entry, now, zone);
	if (stops.length === 0 && prizes.length === 0) {
		return null;
	}
	const head = bossArt(definition, festive).portrait;
	return (
		<section aria-labelledby={titleId} className="cf-rewards">
			<h2 className="cf-title" id={titleId}>
				Rewards
			</h2>
			{stops.length > 0 ? (
				<ol
					className="cf-track"
					style={{ "--cf-stops": stops.length } as CSSProperties}
				>
					{stops.map((stop, index) => {
						const { fill, mark } = marks[index] ?? { fill: 0, mark: "locked" };
						return (
							<li className={`cf-stop is-${mark}`} key={stop.title}>
								<span className="cf-stop__pic">
									{/* biome-ignore lint/performance/noImgElement: local icon */}
									<img
										alt=""
										className={stop.metal}
										height={132}
										loading="lazy"
										src={stop.icon}
										width={132}
									/>
								</span>
								<span
									className="cf-stop__line"
									style={{ "--cf-fill": `${fill}%` } as CSSProperties}
								>
									<i />
								</span>
								<b>{stop.title}</b>
								<small>
									{stop.lines.map((line) => (
										<span key={line}>{line}</span>
									))}
									{mark === "earned" ? (
										<span className="sr-only">You qualify</span>
									) : null}
								</small>
							</li>
						);
					})}
				</ol>
			) : null}
			{prizes.length > 0 ? (
				<div className="cf-fall">
					<div className="cf-fall__boss">
						{/* biome-ignore lint/performance/noImgElement: local picture */}
						<img
							alt=""
							className="cf-fall__head"
							height={124}
							loading="lazy"
							src={head}
							width={124}
						/>
						<h3>{prizesHeading(entry)}</h3>
					</div>
					<ul
						className="cf-prizes"
						style={{ "--cf-prizes": prizes.length } as CSSProperties}
					>
						{prizes.map((prize) => (
							<li className="cf-prize" key={prize.id}>
								{/* biome-ignore lint/performance/noImgElement: local icon */}
								<img
									alt=""
									height={96}
									loading="lazy"
									src={prize.head ? head : prize.icon}
									width={96}
								/>
								<b>{prize.title}</b>
								{prize.lines.map((line, index) => (
									// The server cannot know the zone: a day keeps its place and
									// shows once it is right.
									<small
										className={prize.met && index === 0 ? "is-done" : undefined}
										key={line}
										style={
											prize.timed && index === 0 && !zoneKnown
												? { visibility: "hidden" }
												: undefined
										}
									>
										{line}
										{prize.met && index === 0 ? (
											<span className="sr-only">, you qualify</span>
										) : null}
									</small>
								))}
							</li>
						))}
					</ul>
				</div>
			) : null}
		</section>
	);
}
