// One place of the podium: the plinth with its milled coin, the name plate
// and, on a staged podium, the figure box the 3D merc stands in (the class
// emblem or an avatar until the merc is drawn).

import type { TfClassId } from "@renown/game-data";
import { ROBOT_CLASS_LABELS } from "@renown/game-data";
import type { CSSProperties, ReactNode } from "react";
import { useWayIn } from "../board-gate";
import {
	type PodiumLink,
	type PodiumPlace,
	podiumInitials,
} from "./podium-places";
import { CLASS_ICON_URLS } from "./shared";

import "../../styles/podium.css";

/** A plain anchor, for a podium outside the portal's router; plain text
 *  while the page it leads to is closed (board-gate.tsx). */
export function PlainLink({
	children,
	className,
	href,
	label,
}: {
	children: ReactNode;
	className?: string;
	href: string;
	label?: string;
}) {
	if (!useWayIn(href)) {
		return <div className={className}>{children}</div>;
	}
	return (
		<a aria-label={label} className={className} href={href}>
			{children}
		</a>
	);
}

const ORDINALS = ["1st", "2nd", "3rd"] as const;

/** Rise order: third, then second, then first last and highest. */
const RISE_ORDER = [2, 1, 0] as const;

function Face({
	place,
	stand = false,
}: {
	place: PodiumPlace;
	stand?: boolean;
}) {
	const extra = stand ? " pd__face--stand" : "";
	if (place.avatarUrl) {
		return (
			<span className={`pd__face${extra}`}>
				{/* biome-ignore lint/performance/noImgElement: Steam avatar, small */}
				<img
					alt=""
					height={88}
					loading="lazy"
					src={place.avatarUrl}
					width={88}
				/>
			</span>
		);
	}
	return (
		<span aria-hidden="true" className={`pd__face pd__face--plate${extra}`}>
			{podiumInitials(place.plainName)}
		</span>
	);
}

/** What stands on the plinth on the stage: the merc's spot for the 3D model
 * (the class emblem until it is drawn), or their avatar. */
function Figure({
	classId,
	drawn,
	place,
	zoneRef,
}: {
	classId: TfClassId | null;
	drawn: boolean;
	place: PodiumPlace;
	zoneRef: (element: HTMLSpanElement | null) => void;
}) {
	let body: ReactNode = <Face place={place} stand />;
	let kind = "face";
	if (classId) {
		kind = "merc";
		body = (
			// biome-ignore lint/performance/noImgElement: painted class emblem, small
			<img
				alt=""
				className="pd__art"
				height={96}
				loading="lazy"
				src={CLASS_ICON_URLS[classId]}
				width={128}
			/>
		);
	}
	return (
		<span
			aria-hidden="true"
			className="pd__figure"
			data-drawn={drawn || undefined}
			data-kind={kind}
			ref={zoneRef}
		>
			{body}
		</span>
	);
}

/** What the plate of a place says: the merc and their number. */
function PlateBody({
	className,
	index,
	place,
}: {
	className: string | null;
	index: 0 | 1 | 2;
	place: PodiumPlace;
}) {
	return (
		<>
			<Face place={place} />
			<span className="pd__who">
				<span className="pd-sr">{ORDINALS[index]} place: </span>
				<span className="pd__name">{place.name}</span>
				{className ? <span className="pd__class">{className}</span> : null}
				{place.detail ? (
					<span className="pd__detail">{place.detail}</span>
				) : null}
			</span>
			<span className="pd__value">
				{place.value}
				{place.unit ? <small>{place.unit}</small> : null}
			</span>
			{place.you ? <span className="pd__you">You</span> : null}
		</>
	);
}

export function Spot({
	classId,
	drawn,
	index,
	link: Link,
	place,
	staged,
	zoneRef,
}: {
	classId: TfClassId | null;
	drawn: boolean;
	index: 0 | 1 | 2;
	link: PodiumLink;
	place: PodiumPlace;
	staged: boolean;
	zoneRef: (element: HTMLSpanElement | null) => void;
}) {
	const rank = index + 1;
	const style = { "--pd-rise": RISE_ORDER[index] } as CSSProperties;
	// TF2's class names (the robot list only adds the Tank).
	const className = classId ? ROBOT_CLASS_LABELS[classId] : null;
	const body = <PlateBody className={className} index={index} place={place} />;
	const card = place.href ? (
		<Link
			className="pd__card is-link"
			href={place.href}
			label={`${ORDINALS[index]} place, ${place.plainName}${className ? `, ${className}` : ""}. Open their records.`}
		>
			{body}
		</Link>
	) : (
		<div className="pd__card">{body}</div>
	);
	const plinth = (
		<span aria-hidden="true" className="pd__plinth">
			<span className="pd__coin">{rank}</span>
		</span>
	);
	return (
		<li
			className="pd__spot"
			data-class={classId ?? undefined}
			data-place={rank}
			data-state="taken"
			data-you={place.you ? "true" : undefined}
			style={style}
		>
			{staged ? (
				<>
					<div className="pd__base">
						<Figure
							classId={classId}
							drawn={drawn}
							place={place}
							zoneRef={zoneRef}
						/>
						{plinth}
					</div>
					{card}
				</>
			) : (
				<>
					{card}
					{plinth}
				</>
			)}
		</li>
	);
}
