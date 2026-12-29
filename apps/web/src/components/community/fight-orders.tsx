// What to do now on the community page: this week's open orders, the one Play
// button, and what boosts the fight today. Orders that are done, missed or
// past are in the details (fight-more.tsx).

import type { CommunityObjectiveState } from "@renown/game-data";
import { useId } from "react";

import { useTimeZone, useTimeZoneKnown } from "@/lib/time-zone/store";
import { ClassMark } from "../class-mark";
import { classPicture } from "../class-mark-rules";
import { PlayOrEnlistLink } from "../enlist-cta";
import { FactGlyph } from "../fact-glyph";
import { fmt, formatCountdown, times } from "./community-words";
import { fightBoosts } from "./fight-boosts";
import {
	medal,
	openOrders,
	orderPhoto,
	orderTitle,
	STAT_ART,
} from "./fight-facts";
import type { CommunityGoalEntry } from "./use-community-goals";

function Order({
	main,
	now,
	order,
}: {
	/** The big one, with the Play button. */
	main: boolean;
	now: number;
	order: CommunityObjectiveState;
}) {
	const photo = orderPhoto(order);
	const sabotage = order.kind === "sabotage";
	const progress = Math.min(order.progress, order.goal);
	const title = orderTitle(order);
	const look = [
		"cf-order",
		main && "is-main",
		photo && "has-photo",
		sabotage && "is-sabotage",
	].filter(Boolean);
	const facts = (
		<div className="cf-order__facts">
			<span>
				{fmt(progress)} / {fmt(order.goal)}
			</span>
			{order.damageOnDone > 0 ? (
				<span className="is-hit">
					<FactGlyph name="damage" />
					{fmt(order.damageOnDone)} damage
				</span>
			) : null}
			<span className="is-due">
				<FactGlyph name="length" />
				{formatCountdown(Date.parse(order.dueAt) - now)}
				<span className="sr-only"> left</span>
			</span>
		</div>
	);
	return (
		<li className={look.join(" ")}>
			{/* biome-ignore lint/performance/noImgElement: local picture */}
			<img
				alt=""
				className={photo ? "cf-order__photo" : "cf-order__medal"}
				decoding="async"
				height={photo ? 540 : 150}
				loading="lazy"
				src={photo ?? medal(STAT_ART[order.stat].medal)}
				width={photo ? 960 : 150}
			/>
			<h3>{title}</h3>
			{sabotage && order.regenMultiplier ? (
				<p className="cf-order__why">
					Until then it repairs {times(order.regenMultiplier)}
				</p>
			) : null}
			{/* biome-ignore lint/a11y/useSemanticElements: a drawn bar; a native meter element cannot be drawn like it */}
			<div
				aria-label={`${title}: ${fmt(progress)} of ${fmt(order.goal)}`}
				aria-valuemax={order.goal}
				aria-valuemin={0}
				aria-valuenow={progress}
				className={`cf-order__bar ${progress > 0 ? "" : "is-empty"}`}
				role="meter"
			>
				<i
					style={{ width: `${(progress / Math.max(1, order.goal)) * 100}%` }}
				/>
			</div>
			{main ? (
				<div className="cf-order__go">
					{facts}
					<PlayOrEnlistLink
						className="rn-btn rn-btn--go rn-btn--xl cf-play"
						enlistLabel="Enlist"
						playLabel="Play"
					/>
				</div>
			) : (
				facts
			)}
		</li>
	);
}

export function FightOrders({
	entry,
	now,
}: {
	entry: CommunityGoalEntry;
	now: number;
}) {
	const zone = useTimeZone();
	const zoneKnown = useTimeZoneKnown();
	const titleId = useId();
	const orders = openOrders(entry, now);
	const boosts = fightBoosts(entry, now, zone);
	if (orders.length === 0 && boosts.length === 0) {
		return null;
	}
	const named = orders.length > 0;
	return (
		<section
			aria-label={named ? undefined : "Boosts"}
			aria-labelledby={named ? titleId : undefined}
			className="cf-orders"
		>
			{named ? (
				<>
					<h2 className="cf-title" id={titleId}>
						This week's orders
					</h2>
					<ul className="cf-orders__grid">
						{orders.map((order, index) => (
							<Order
								key={order.key}
								main={index === 0}
								now={now}
								order={order}
							/>
						))}
					</ul>
				</>
			) : null}
			{boosts.length > 0 ? (
				<ul aria-label="Boosts" className="cf-boosts">
					{boosts.map((boost) => (
						<li key={boost.id}>
							{boost.classId && classPicture(boost.classId, 76) ? (
								<ClassMark classId={boost.classId} named size={76} />
							) : (
								// biome-ignore lint/performance/noImgElement: local icon
								<img
									alt=""
									height={76}
									loading="lazy"
									src={boost.icon}
									width={76}
								/>
							)}
							<b className="cf-num">{boost.value}</b>
							{/* The server cannot know the zone: a time keeps its place
							    and shows once it is right. */}
							<small
								style={
									boost.timed && !zoneKnown
										? { visibility: "hidden" }
										: undefined
								}
							>
								{boost.label}
							</small>
						</li>
					))}
				</ul>
			) : null}
		</section>
	);
}
