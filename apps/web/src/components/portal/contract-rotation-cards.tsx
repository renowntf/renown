"use client";

// The contract cards: a daily order with its Reroll button, a weekly
// operation with its map photo, and the weekly star for finishing them all.
// In the ConTracker's drawer each card is one of TF2's contract sticky notes:
// its colour says whether it is started, not started or complete.

import Image from "next/image";
import { useEffect, useId, useState } from "react";

import type { ContractRotation, RotationContract } from "../contract-rotation";
import { mapHeroImage } from "../playlist-data";
import { NewMark } from "../shell/new-mark";
import { useMarks } from "../shell/new-marks";
import { newMarkProps } from "../shell/new-marks-touch";
import { CardBody, DoneStamp, Pay } from "./contract-rotation-parts";
import {
	orderRerollBlock,
	photoMapId,
	placeOf,
	type RerollBlock,
} from "./contract-rotation-rules";
import { TrackButton } from "./contract-track";
import { orderThing } from "./new-things";
import { FIELD_MAP_IMAGE_URL, formatNumber, Glyph, Meter } from "./shared";

/** The sticky note a card is drawn on, as TF2's contract drawer colours
 * them: green once complete, cream while under way, orange before the first
 * point. Signed out there is no progress to read, so the card stays cream. */
export function noteOf(
	contract: RotationContract,
	authenticated: boolean
): "done" | "active" | "idle" {
	if (contract.done) {
		return "done";
	}
	return authenticated && contract.progress === 0 ? "idle" : "active";
}

export function DailyCard({
	authenticated,
	block: boardBlock,
	busy,
	contract,
	fresh,
	index,
	onReroll,
	onTrack,
	picked = false,
	rerolled,
	tracking,
}: {
	authenticated: boolean;
	/** Why no order can be rerolled now. */
	block: RerollBlock | null;
	busy: boolean;
	contract: RotationContract;
	fresh: boolean;
	index: number;
	onReroll: (contract: RotationContract) => Promise<void>;
	/** Null signed out: there is no game to show it in. */
	onTrack: ((contract: RotationContract) => Promise<void>) | null;
	/** Chosen on the ConTracker's list. */
	picked?: boolean;
	rerolled: boolean;
	/** A Track button waits for its answer. */
	tracking: boolean;
}) {
	const whyId = useId();
	// New in the drawer since the merc last looked: the game's "!".
	const isNew = useMarks().fresh.has(orderThing(contract.id));
	const [confirming, setConfirming] = useState(false);
	const place = placeOf(contract);
	const block = orderRerollBlock(boardBlock, contract);
	// A started order loses its progress: ask once more before throwing it out.
	useEffect(() => {
		if (!confirming) {
			return;
		}
		const timer = window.setTimeout(() => setConfirming(false), 5000);
		return () => window.clearTimeout(timer);
	}, [confirming]);
	const press = () => {
		if (contract.progress > 0 && !confirming) {
			setConfirming(true);
			return;
		}
		setConfirming(false);
		onReroll(contract).catch(() => undefined);
	};
	const classes = [
		"rot-card",
		contract.done ? "is-done" : "",
		fresh ? "is-fresh" : "",
		rerolled ? "is-new" : "",
		picked ? "is-picked" : "",
	]
		.filter(Boolean)
		.join(" ");
	return (
		<li
			className={classes}
			data-note={noteOf(contract, authenticated)}
			id={`contract-${contract.id}`}
			{...newMarkProps(isNew, orderThing(contract.id))}
		>
			{isNew ? <NewMark thing /> : null}
			<p className="rot-card__head">
				<span>Order {index + 1}</span>
				{place ? <span className="rot-card__where">{place}</span> : null}
			</p>
			<CardBody authenticated={authenticated} contract={contract} />
			<div className="rot-card__foot">
				<Pay reward={contract.reward} />
				{contract.done ? null : (
					<span className="rot-card__acts">
						{onTrack ? (
							<TrackButton
								busy={tracking}
								contract={contract}
								onTrack={onTrack}
							/>
						) : null}
						<span className="rot-reroll">
							<button
								aria-describedby={block ? whyId : undefined}
								className={`rn-btn rn-btn--sm ${confirming ? "rn-btn--red" : ""}`}
								data-sound="none"
								disabled={block !== null || busy}
								onClick={press}
								title={
									block?.long ??
									(contract.progress > 0
										? "Swap this order for a new one. Its progress is lost."
										: "Swap this order for a new one.")
								}
								type="button"
							>
								{confirming ? "Sure? Reroll" : "Reroll"}
							</button>
							{block ? (
								<small className="rot-reroll__why" id={whyId}>
									{block.short}
								</small>
							) : null}
							{confirming ? (
								<small className="rot-reroll__why">
									Loses {formatNumber(contract.progress)} progress
								</small>
							) : null}
						</span>
					</span>
				)}
				{contract.done ? <DoneStamp>Complete</DoneStamp> : null}
			</div>
		</li>
	);
}

export function WeeklyCard({
	authenticated,
	contract,
	fresh,
	onTrack,
	picked = false,
	tracking,
}: {
	authenticated: boolean;
	contract: RotationContract;
	fresh: boolean;
	/** Null signed out: there is no game to show it in. */
	onTrack: ((contract: RotationContract) => Promise<void>) | null;
	/** Chosen on the ConTracker's list. */
	picked?: boolean;
	/** A Track button waits for its answer. */
	tracking: boolean;
}) {
	const place = placeOf(contract);
	const mapId = photoMapId(contract);
	const isNew = useMarks().fresh.has(orderThing(contract.id));
	return (
		<li
			className={`rot-card rot-card--weekly ${contract.done ? "is-done" : ""} ${fresh ? "is-fresh" : ""} ${picked ? "is-picked" : ""}`}
			data-note={noteOf(contract, authenticated)}
			id={`contract-${contract.id}`}
			{...newMarkProps(isNew, orderThing(contract.id))}
		>
			{isNew ? <NewMark thing /> : null}
			<div className="rot-card__photo" data-plain={mapId ? undefined : true}>
				{mapId ? (
					<Image
						alt=""
						fill
						sizes="(max-width: 760px) 100vw, 30vw"
						src={mapHeroImage(mapId)}
					/>
				) : (
					// Any map: the whole front, a different stretch of it per card.
					<Image
						alt=""
						fill
						sizes="(max-width: 760px) 100vw, 30vw"
						src={FIELD_MAP_IMAGE_URL}
					/>
				)}
				<span className="rn-tag">{place || "Any map"}</span>
			</div>
			<CardBody authenticated={authenticated} contract={contract} />
			<div className="rot-card__foot">
				<Pay reward={contract.reward} />
				{onTrack && !contract.done ? (
					<span className="rot-card__acts">
						<TrackButton
							busy={tracking}
							contract={contract}
							onTrack={onTrack}
						/>
					</span>
				) : null}
				{contract.done ? <DoneStamp>Complete</DoneStamp> : null}
			</div>
		</li>
	);
}

/** The weekly star: every operation done pays once more. */
export function WeeklyStar({
	authenticated,
	rotation,
}: {
	authenticated: boolean;
	rotation: ContractRotation;
}) {
	const { bonus, contracts } = rotation.weekly;
	const done = contracts.filter((contract) => contract.done).length;
	const earned = authenticated && bonus.completed;
	return (
		<div className={`rot-star ${earned ? "is-done" : ""}`}>
			<span aria-hidden="true" className="rot-star__coin">
				<Glyph name="star" />
			</span>
			<div className="rot-star__text">
				<small>Weekly star</small>
				<b>Finish all {contracts.length} operations</b>
				{authenticated ? (
					<span className="rot-star__count">
						<Meter max={contracts.length} value={done} />
						<small>
							{done} of {contracts.length} done
						</small>
					</span>
				) : null}
			</div>
			<Pay reward={bonus.reward} />
			{earned ? <DoneStamp>Earned</DoneStamp> : null}
		</div>
	);
}
