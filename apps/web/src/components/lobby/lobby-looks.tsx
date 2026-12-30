"use client";

// The Loadout's Lobby backgrounds shelf: every lobby background and loading
// screen, the one picked large beside the grid. A click on a tile picks it;
// the standard-issue ones, the map views the merc's clears unlocked and the
// ones bought in the Store can be equipped, the rest are shown locked with
// how they are got. Equipping changes the home lobby's backdrop or the
// loading screen and is kept on the merc's account, or on the device without
// one (use-lobby-look.ts). Of each map's pool it lists the unlocked views and
// the next one; the rest stay hidden until the clear before them. Other art
// is listed only while the Mann Co. Catalog lists it (lobby-art.ts).

import { Check, Lock } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { useCatalogSources } from "../cosmetics/catalog-store";
import { useMyCosmetics } from "../cosmetics/use-cosmetics";
import { launchGame } from "../launch";
import { cosmeticThing } from "../portal/new-things";
import { openStore } from "../portal/store-nav";
import { NewMark } from "../shell/new-mark";
import { useMarks } from "../shell/new-marks";
import { newMarkProps } from "../shell/new-marks-touch";
import { playSound } from "../sound";
import SteamSignInButton from "../steam-sign-in-button";
import {
	type ArtSlot,
	artCredit,
	artImage,
	artOfSlot,
	artSourceLabel,
	type BackgroundArt,
	canKeepArt,
	DEFAULT_ART,
	findArt,
	isArtListed,
} from "./lobby-art";
import { equipArt, useEquippedArt, useMapClears } from "./use-lobby-look";

import "../../styles/lobby-looks.css";

const SLOTS: readonly { id: ArtSlot; label: string }[] = [
	{ id: "lobby", label: "Lobby" },
	{ id: "loading", label: "Loading screen" },
];

const NONE_OWNED: readonly string[] = [];

/** /loadout?item=<id> opens with that one picked (a link from the Store). */
function linkedPick(slot: ArtSlot): Partial<Record<ArtSlot, string>> {
	const id =
		typeof window === "undefined"
			? null
			: new URLSearchParams(window.location.search).get("item");
	return id && findArt(slot, id).key === id ? { [slot]: id } : {};
}

/** The line under a tile's name: how it is had, or that the merc has it. */
function tileWords(art: BackgroundArt, kept: boolean, source: string): string {
	if (!kept || art.source === "free") {
		return source;
	}
	return art.source === "map" ? "Unlocked" : "Yours";
}

export function LobbyLooks({
	authenticated,
	initialSlot,
	missionPhoto,
}: {
	authenticated: boolean;
	/** The slot the page's address names. */
	initialSlot: ArtSlot;
	/** The photograph of the mission on the order sheet. */
	missionPhoto: string;
}) {
	const mapClears = useMapClears();
	const sources = useCatalogSources();
	const [slot, setSlot] = useState<ArtSlot>(initialSlot);
	const { answer, equip } = useMyCosmetics(authenticated);
	const owned = new Set(
		answer.status === "ready" ? answer.data.owned : NONE_OWNED
	);
	// A visitor, and a merc with no Steam linked, keeps the choice on the
	// device; everyone else on the account.
	const onAccount = answer.status !== "missing" && answer.status !== "steam";
	const { fresh } = useMarks();
	const [note, setNote] = useState<string | null>(null);
	const equippedLobby = useEquippedArt("lobby");
	const equippedLoading = useEquippedArt("loading");
	const equipped = slot === "lobby" ? equippedLobby : equippedLoading;
	// The tile picked in each slot; until one is, the equipped one shows.
	const [picked, setPicked] = useState<Partial<Record<ArtSlot, string>>>(() =>
		linkedPick(initialSlot)
	);
	const shown = findArt(slot, picked[slot] ?? equipped);
	const isEquipped = shown.key === equipped;
	const shownKept = canKeepArt(shown, mapClears, owned);
	const tiles = artOfSlot(slot).filter((art) =>
		isArtListed(art, mapClears, sources)
	);

	async function equipShown(art: BackgroundArt) {
		playSound("panel-open");
		setNote(null);
		const isDefault = art.key === DEFAULT_ART[art.slot];
		const ok = onAccount
			? await equip(art.slot, isDefault ? null : art.key)
			: equipArt(art);
		if (!ok) {
			setNote("That did not save. Try again in a moment.");
		}
	}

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
							onClick={() => {
								setSlot(entry.id);
								setNote(null);
							}}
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
								onClick={() => equipShown(shown)}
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
						{!shownKept && shown.source === "catalog" ? (
							<button
								className="rn-btn rn-btn--sm rn-btn--go"
								onClick={() => openStore(slot)}
								type="button"
							>
								Buy in the Store
							</button>
						) : null}
						{slot === "loading" ? (
							<button
								className="rn-btn rn-btn--sm"
								onClick={() =>
									launchGame({
										artKey: shown.key,
										connectAddress: "",
										entryTitle: "Your mission here",
										preview: true,
									})
								}
								type="button"
							>
								Play it
							</button>
						) : null}
					</div>
					{note ? (
						<p aria-live="polite" className="lbg__note" role="status">
							{note}
						</p>
					) : null}
				</figure>

				<ul aria-label="Backgrounds" className="lk-tiles">
					{tiles.map((art) => {
						const kept = canKeepArt(art, mapClears, owned);
						const isNew = fresh.has(cosmeticThing(art.key));
						const on = art.key === equipped;
						return (
							<li key={art.key}>
								<button
									aria-pressed={art.key === shown.key}
									className="lk-tile"
									data-equipped={on || undefined}
									data-locked={!kept || undefined}
									data-testid={`lobby-background-${art.key}`}
									onClick={() => {
										setPicked((current) => ({ ...current, [slot]: art.key }));
										setNote(null);
									}}
									type="button"
									{...newMarkProps(isNew, cosmeticThing(art.key))}
								>
									{isNew ? <NewMark thing /> : null}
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
										{tileWords(art, kept, artSourceLabel(art, sources))}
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
