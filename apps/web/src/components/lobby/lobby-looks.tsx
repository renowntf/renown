"use client";

// The backgrounds sheet: every lobby background and loading screen, with the
// one on show large. A click tries one on (the lobby behind the sheet
// changes with it); the standard-issue ones and the map views the merc's
// clears unlocked can be kept, the rest say how they are got and go back
// when the sheet closes. Of each map's pool it lists the unlocked views and
// the next one; the rest stay hidden until the clear before them.

import Image from "next/image";
import { useEffect, useState } from "react";

import { launchGame } from "../launch";
import { PartySheet, SheetHead } from "../portal/party-parts";
import { playSound } from "../sound";
import {
	type ArtSlot,
	artCredit,
	artImage,
	artOfSlot,
	type BackgroundArt,
	canKeepArt,
	findArt,
	isArtListed,
} from "./lobby-art";
import {
	equipArt,
	tryOnArt,
	useEquippedArt,
	useLobbyLook,
	useMapClears,
} from "./use-lobby-look";

const SLOTS: readonly { id: ArtSlot; label: string }[] = [
	{ id: "lobby", label: "Lobby" },
	{ id: "loading", label: "Loading screen" },
];

/** What the button says for art that cannot be kept yet. */
function lockedLabel(art: BackgroundArt): string {
	if (art.source === "season") {
		return "A season pass reward";
	}
	if (art.source === "earned" || art.source === "map") {
		return art.sourceLabel;
	}
	return "Coming to the Mann Co. Catalog";
}

/** The small line under a tile's name. */
function tileNote(
	art: BackgroundArt,
	equipped: boolean,
	kept: boolean
): string {
	if (equipped) {
		return "Equipped";
	}
	if (art.source === "map") {
		return kept ? "Unlocked" : art.sourceLabel;
	}
	return art.sourceLabel;
}

export function LobbyLooks({
	missionPhoto,
	onClose,
}: {
	/** The photograph of the mission on the order sheet. */
	missionPhoto: string;
	onClose: () => void;
}) {
	const look = useLobbyLook();
	const mapClears = useMapClears();
	const [slot, setSlot] = useState<ArtSlot>("lobby");
	// Whatever was tried on goes back when the sheet closes.
	useEffect(
		() => () => {
			tryOnArt("lobby", null);
			tryOnArt("loading", null);
		},
		[]
	);
	const shown = findArt(slot, look[slot]);
	const equipped = useEquippedArt(slot);
	const isEquipped = shown.key === equipped;

	return (
		<PartySheet className="lk" label="Backgrounds" onClose={onClose}>
			<SheetHead label="Your locker" onClose={onClose}>
				Backgrounds
			</SheetHead>
			<div aria-label="Which background" className="rn-picks" role="tablist">
				{SLOTS.map((entry) => (
					<button
						aria-selected={entry.id === slot}
						className={entry.id === slot ? "is-on" : undefined}
						key={entry.id}
						onClick={() => setSlot(entry.id)}
						role="tab"
						type="button"
					>
						{entry.label}
					</button>
				))}
			</div>

			<div className="lk__body">
				<figure className="lk-show">
					<div className="lk-show__art">
						<Image
							alt=""
							fill
							sizes="(max-width: 900px) 100vw, 560px"
							src={artImage(shown, missionPhoto)}
							style={{ objectPosition: shown.focus }}
						/>
					</div>
					<figcaption>
						<b>{shown.name}</b>
						<span>{shown.line}</span>
						<span className="lk-show__tags">
							<span className="rn-tag rn-tag--paper">{shown.sourceLabel}</span>
							<span className="rn-tag">{artCredit(shown)}</span>
						</span>
					</figcaption>
					<div className="lk-show__actions">
						{canKeepArt(shown, mapClears) ? (
							<button
								className={`rn-btn ${isEquipped ? "" : "rn-btn--go"}`}
								disabled={isEquipped}
								onClick={() => {
									equipArt(shown);
									playSound("panel-open");
								}}
								type="button"
							>
								{isEquipped ? "Equipped" : "Equip"}
							</button>
						) : (
							<button className="rn-btn" disabled type="button">
								{lockedLabel(shown)}
							</button>
						)}
						{slot === "loading" ? (
							<button
								className="rn-btn rn-btn--sm"
								onClick={() => {
									onClose();
									launchGame({
										artKey: shown.key,
										connectAddress: "",
										entryTitle: "Your mission here",
										label: "Example server",
										preview: true,
									});
								}}
								type="button"
							>
								Play it
							</button>
						) : null}
					</div>
				</figure>

				<ul className="lk-tiles">
					{artOfSlot(slot)
						.filter((art) => isArtListed(art, mapClears))
						.map((art) => (
							<li key={art.key}>
								<button
									aria-pressed={art.key === shown.key}
									className="lk-tile"
									onClick={() => tryOnArt(slot, art.key)}
									type="button"
								>
									<span className="lk-tile__art">
										<Image
											alt=""
											fill
											sizes="200px"
											src={artImage(art, missionPhoto)}
											style={{ objectPosition: art.focus }}
										/>
									</span>
									<b>{art.name}</b>
									<small>
										{tileNote(
											art,
											art.key === equipped,
											canKeepArt(art, mapClears)
										)}
									</small>
								</button>
							</li>
						))}
				</ul>
			</div>
		</PartySheet>
	);
}
