"use client";

// The Loadout's Lobby backgrounds shelf: every lobby background and loading
// screen, the one picked large beside the grid. A click on a tile picks it;
// the standard-issue ones and the map views the merc's clears unlocked can
// be equipped, the rest are shown locked with how they are got. Equipping
// changes the home lobby's backdrop and is kept on the device
// (use-lobby-look.ts). Of each map's pool it lists the unlocked views and the
// next one; the rest stay hidden until the clear before them. Other art is
// listed only while the Mann Co. Catalog lists it (lobby-art.ts).

import { Check, Lock } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { useCatalogSources } from "../cosmetics/catalog-store";
import { launchGame } from "../launch";
import { playSound } from "../sound";
import SteamSignInButton from "../steam-sign-in-button";
import {
	type ArtSlot,
	artCredit,
	artImage,
	artOfSlot,
	artSourceLabel,
	canKeepArt,
	findArt,
	isArtListed,
} from "./lobby-art";
import { equipArt, useEquippedArt, useMapClears } from "./use-lobby-look";

import "../../styles/lobby-looks.css";

const SLOTS: readonly { id: ArtSlot; label: string }[] = [
	{ id: "lobby", label: "Lobby" },
	{ id: "loading", label: "Loading screen" },
];

export function LobbyLooks({
	authenticated,
	missionPhoto,
}: {
	authenticated: boolean;
	/** The photograph of the mission on the order sheet. */
	missionPhoto: string;
}) {
	const mapClears = useMapClears();
	const sources = useCatalogSources();
	const [slot, setSlot] = useState<ArtSlot>("lobby");
	const equippedLobby = useEquippedArt("lobby");
	const equippedLoading = useEquippedArt("loading");
	const equipped = slot === "lobby" ? equippedLobby : equippedLoading;
	// The tile picked in each slot; until one is, the equipped one shows.
	const [picked, setPicked] = useState<Partial<Record<ArtSlot, string>>>({});
	const shown = findArt(slot, picked[slot] ?? equipped);
	const isEquipped = shown.key === equipped;
	const shownKept = canKeepArt(shown, mapClears);
	const tiles = artOfSlot(slot).filter((art) =>
		isArtListed(art, mapClears, sources)
	);

	return (
		<div className="lbg" data-testid="lobby-backgrounds">
			{authenticated ? null : (
				<div className="lk-cta">
					<p>
						<strong>Your lobby background</strong>
						<span>
							Sign in with Steam: every mission you clear on a map unlocks its
							next view.
						</span>
					</p>
					<SteamSignInButton label="Sign in with Steam" />
				</div>
			)}

			<div className="lbg__top">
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
				<p className="lbg__now">
					Equipped: <b>{findArt(slot, equipped).name}</b>
				</p>
			</div>

			<div className="lk__body">
				<figure className="lk-show">
					<div className="lk-show__art" data-locked={!shownKept || undefined}>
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
							<span className="rn-tag rn-tag--paper">
								{artSourceLabel(shown, sources)}
							</span>
							<span className="rn-tag">{artCredit(shown)}</span>
						</span>
					</figcaption>
					<div className="lk-show__actions">
						{shownKept ? (
							<button
								className={`rn-btn ${isEquipped ? "" : "rn-btn--go"}`}
								data-testid="lobby-background-equip"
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
							<p className="lbg__how">
								<Lock aria-hidden="true" />
								{artSourceLabel(shown, sources)}
							</p>
						)}
						{slot === "loading" ? (
							<button
								className="rn-btn rn-btn--sm"
								onClick={() =>
									launchGame({
										artKey: shown.key,
										connectAddress: "",
										entryTitle: "Your mission here",
										label: "Example server",
										preview: true,
									})
								}
								type="button"
							>
								Play it
							</button>
						) : null}
					</div>
				</figure>

				<ul aria-label="Backgrounds" className="lk-tiles">
					{tiles.map((art) => {
						const kept = canKeepArt(art, mapClears);
						const on = art.key === equipped;
						return (
							<li key={art.key}>
								<button
									aria-pressed={art.key === shown.key}
									className="lk-tile"
									data-equipped={on || undefined}
									data-locked={!kept || undefined}
									data-testid={`lobby-background-${art.key}`}
									onClick={() =>
										setPicked((current) => ({ ...current, [slot]: art.key }))
									}
									type="button"
								>
									<span className="lk-tile__art">
										<Image
											alt=""
											fill
											sizes="(max-width: 760px) 50vw, 240px"
											src={artImage(art, missionPhoto)}
											style={{ objectPosition: art.focus }}
										/>
										{on ? (
											<span className="lk-tile__mark is-on">
												<Check aria-hidden="true" />
												Equipped
											</span>
										) : null}
										{kept ? null : (
											<span className="lk-tile__mark is-locked">
												<Lock aria-hidden="true" />
												Locked
											</span>
										)}
									</span>
									<b>{art.name}</b>
									<small>
										{kept && art.source === "map"
											? "Unlocked"
											: artSourceLabel(art, sources)}
									</small>
								</button>
							</li>
						);
					})}
				</ul>
			</div>
		</div>
	);
}
