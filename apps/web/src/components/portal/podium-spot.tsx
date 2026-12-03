// One place of the podium: the plinth with its milled coin, the name plate
// and, on a staged podium, the figure box the 3D merc stands in (the class
// emblem, an avatar or an empty merc shape until the merc is drawn).

import type { TfClassId } from "@renown/game-data";
import { ROBOT_CLASS_LABELS } from "@renown/game-data";
import type { CSSProperties, ReactNode } from "react";

import {
	type PodiumLink,
	type PodiumPlace,
	podiumInitials,
} from "./podium-places";
import { CLASS_ICON_URLS } from "./shared";

/** A plain anchor, for a podium outside the portal's router. */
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

/** A plain merc shape, for a place nobody holds yet. */
function Silhouette() {
	return (
		<svg aria-hidden="true" className="pd__shape" viewBox="0 0 100 160">
			<path d="M50 8c11 0 19 8.5 19 20s-8 21-19 21-19-9.5-19-21S39 8 50 8Zm-24 46h48c9 0 15 6 16 14l6 46c1 5-3 9-8 9h-6l-4 35H30l-4-35h-6c-5 0-9-4-8-9l6-46c1-8 7-14 16-14Z" />
		</svg>
	);
}

/** What stands on the plinth on the stage: the merc's spot for the 3D model
 * (the class emblem until it is drawn), an avatar, or an empty shape. */
function Figure({
	classId,
	drawn,
	place,
	zoneRef,
}: {
	classId: TfClassId | null;
	drawn: boolean;
	place: PodiumPlace | null;
	zoneRef: (element: HTMLSpanElement | null) => void;
}) {
	let body: ReactNode = <Silhouette />;
	let kind = "open";
	if (place && classId) {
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
	} else if (place) {
		kind = "face";
		body = <Face place={place} stand />;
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

/** Whether a place waits for the board, is open, or is held by a merc. */
export type SpotState = "loading" | "open" | "taken";

/** What the plate of a place says: the merc and their number, or an open
 * place (grey bars while the board loads). */
function PlateBody({
	className,
	index,
	openLabel,
	place,
	state,
}: {
	className: string | null;
	index: 0 | 1 | 2;
	openLabel: string;
	place: PodiumPlace | null;
	state: SpotState;
}) {
	if (state === "taken" && place) {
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
	const waiting = state === "loading";
	return (
		<>
			<span aria-hidden="true" className="pd__face pd__face--open">
				{waiting ? "" : "?"}
			</span>
			<span className="pd__who">
				<span className="pd-sr">{ORDINALS[index]} place: </span>
				<span className="pd__name">
					{waiting ? <span className="pd__bar" /> : "Up for grabs"}
				</span>
				<span className="pd__detail">
					{waiting ? <span className="pd__bar pd__bar--short" /> : openLabel}
				</span>
			</span>
		</>
	);
}

export function Spot({
	classId,
	drawn,
	index,
	link: Link,
	openLabel,
	place,
	staged,
	state,
	zoneRef,
}: {
	classId: TfClassId | null;
	drawn: boolean;
	index: 0 | 1 | 2;
	link: PodiumLink;
	openLabel: string;
	place: PodiumPlace | null;
	staged: boolean;
	state: SpotState;
	zoneRef: (element: HTMLSpanElement | null) => void;
}) {
	const rank = index + 1;
	const style = { "--pd-rise": RISE_ORDER[index] } as CSSProperties;
	// TF2's class names (the robot list only adds the Tank).
	const className = classId ? ROBOT_CLASS_LABELS[classId] : null;
	const body = (
		<PlateBody
			className={className}
			index={index}
			openLabel={openLabel}
			place={place}
			state={state}
		/>
	);
	const card =
		state === "taken" && place?.href ? (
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
			data-state={state}
			data-you={place?.you ? "true" : undefined}
			style={style}
		>
			{staged ? (
				<>
					<div className="pd__base">
						<Figure
							classId={classId}
							drawn={drawn}
							place={state === "taken" ? place : null}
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
