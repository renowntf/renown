"use client";

// The Loadout's Taunts shelf: the taunts you have, and the eight slots of
// the lobby's taunt bar (G in the lobby, a number plays one). Pick a taunt,
// then a slot for it; pick its own slot again to take it off. One taunt is
// the victory pose, played when a run is won. Taunts earned in play show how
// they are earned; the ones Mann Co. sells are in the Store, and the shelf
// ends with a tile to them. Taunts in your TF2 backpack are yours here too,
// while Steam shows it. Until your taunts are in, the bar cannot be changed,
// and the shelf says why. The taunts you have live on your Steam account:
// an email account sees the link-Steam panel in place of the shelf (R-07).

import { useState } from "react";

import { useTauntSources } from "../cosmetics/catalog-store";
import type { Answer } from "../cosmetics/cosmetics-answer";
import { reloadMyCosmetics, useMyCosmetics } from "../cosmetics/my-cosmetics";
import { tauntsOwned } from "../cosmetics/types";
import { SteamGate } from "../link-steam-panel";
import {
	type TauntBarSave,
	tauntBarIds,
	victoryTaunt,
	withoutTaunt,
	withTauntAt,
	withVictory,
} from "../lobby/taunt-bar-slots";
import { tauntClassNames, tauntReachLabel } from "../lobby/taunt-classes";
import { type TauntOffer, tauntOffers } from "../lobby/taunt-offers";
import { lobbyTaunt } from "../lobby/taunts";
import { saveTauntBar, useTauntBar } from "../lobby/use-taunt-bar";
import SteamSignInButton from "../steam-sign-in-button";
import { RecordWait } from "./record-wait";
import { openStore } from "./store-nav";
import { TauntArt } from "./store-taunts";

import "../../styles/loadout-taunts.css";

/** Why the bar cannot be changed now; null once the merc's taunts are in. */
export function barClosedLine(
	authenticated: boolean,
	status: Answer<unknown>["status"]
): string | null {
	if (!authenticated) {
		return "Sign in with Steam to change your bar.";
	}
	if (status === "ready") {
		return null;
	}
	return status === "loading"
		? "Loading your taunts..."
		: "Your taunts did not load.";
}

export function LoadoutTaunts({ authenticated }: { authenticated: boolean }) {
	const { answer: mine } = useMyCosmetics(authenticated);
	const sources = useTauntSources();
	const save = useTauntBar();
	const me = mine.status === "ready" ? mine.data : null;
	const steam = mine.status === "steam" ? mine.feature : null;
	const owned = tauntsOwned(me);
	const onSteam = new Set(me?.steamTaunts);
	const all = tauntOffers(owned, sources, null);
	// What you have, then what play pays. What is sold is in the Store; what
	// is in neither is not shown.
	const shown = all.filter(
		(offer) => offer.state === "owned" || offer.state === "earned"
	);
	const inStore = all.filter((offer) => offer.state === "sale").length;
	const ids = tauntBarIds(owned, save);
	const victory = victoryTaunt(owned, save);
	const closed = barClosedLine(authenticated, mine.status);
	const failed =
		authenticated && (mine.status === "error" || mine.status === "missing");

	const [pickedId, setPickedId] = useState<string | null>(null);
	const [note, setNote] = useState<string | null>(null);
	const picked =
		shown.find((offer) => offer.taunt.id === pickedId) ??
		shown.find((offer) => offer.state === "owned") ??
		null;

	/** Says what a change did, and then when it did not get to the API. */
	async function keep(next: TauntBarSave, said: string) {
		setNote(said);
		if (!(await saveTauntBar(next))) {
			setNote(
				"That did not save. This device keeps it and sends it again on your next visit."
			);
		}
	}

	function place(tauntId: string, slot: number) {
		const name = lobbyTaunt(tauntId)?.name ?? "Taunt";
		if (ids[slot] === tauntId) {
			void keep(withoutTaunt(ids, save, tauntId), `${name} is off your bar.`);
			return;
		}
		const moved = lobbyTaunt(ids[slot]);
		const from = ids.indexOf(tauntId);
		let said = `${name} is in slot ${slot + 1}.`;
		if (moved && from >= 0) {
			said = `${name} and ${moved.name} swapped slots.`;
		} else if (moved) {
			said = `${name} took slot ${slot + 1}. ${moved.name} is off your bar.`;
		}
		void keep(withTauntAt(ids, save, tauntId, slot), said);
	}

	function pick(offer: TauntOffer) {
		setPickedId(offer.taunt.id);
		setNote(null);
	}

	const pickedSlot = picked ? ids.indexOf(picked.taunt.id) : -1;

	return (
		<div className="lt">
			{authenticated ? null : (
				<div className="lk-cta">
					<p>
						<strong>Your taunt bar</strong>
						<span>Sign in with Steam to see your taunts and set your bar.</span>
					</p>
					<SteamSignInButton label="Sign in with Steam" />
				</div>
			)}

			<SteamGate feature={steam}>
				{/* The bar itself: eight slots, as G shows it in the lobby. */}
				<section aria-label="Your taunt bar" className="lt-bar">
					<h3>Taunt bar</h3>
					<ol>
						{ids.map((id, slot) => {
							const there = lobbyTaunt(id);
							return (
								// biome-ignore lint/suspicious/noArrayIndexKey: slots are places, not items
								<li data-taken={there ? "" : undefined} key={slot}>
									<b>{slot + 1}</b>
									<span>{there ? there.name : "Empty"}</span>
								</li>
							);
						})}
					</ol>
					<p className="lt-bar__victory">
						Victory pose: <b className="lt-bar__pose">{victory.name}</b>
					</p>
					{failed ? (
						<RecordWait
							record={{ retry: reloadMyCosmetics, state: "error" }}
							what="your taunts"
						/>
					) : null}
				</section>

				<div className="lt-body">
					<div className="st-grid st-grid--taunts">
						{shown.map((offer) => {
							const slot = ids.indexOf(offer.taunt.id);
							const face = (
								<>
									<span className="rn-offer__art st-taunt__art">
										<TauntArt taunt={offer.taunt} />
									</span>
									<span className="rn-offer__name">
										{offer.taunt.name}
										<small>
											{tauntReachLabel(offer.taunt)}
											{onSteam.has(offer.taunt.itemId ?? "")
												? ", from your TF2 backpack"
												: null}
										</small>
									</span>
									<span className="rn-offer__stub">
										{offer.state === "owned" && (
											<span>
												{slot >= 0 ? `Slot ${slot + 1}` : "Not on your bar"}
											</span>
										)}
										{offer.state === "earned" && (
											<span className="st-taunt__how">{offer.how}</span>
										)}
									</span>
								</>
							);
							// A taunt you have is picked to place it; one earned in play
							// only says how it is earned.
							return offer.state === "owned" ? (
								<button
									aria-pressed={offer.taunt.id === picked?.taunt.id}
									className="rn-paper rn-offer st-taunt lt-card"
									data-state={offer.state}
									data-testid={`loadout-taunt-${offer.taunt.id}`}
									key={offer.taunt.id}
									onClick={() => pick(offer)}
									type="button"
								>
									{face}
								</button>
							) : (
								<article
									className="rn-paper rn-offer st-taunt lt-card"
									data-state={offer.state}
									data-testid={`loadout-taunt-${offer.taunt.id}`}
									key={offer.taunt.id}
								>
									{face}
								</article>
							);
						})}
						{inStore > 0 ? (
							<button
								className="rn-paper rn-offer lt-card lt-card--store"
								onClick={() => openStore("taunts")}
								type="button"
							>
								<span className="lt-card__more">+{inStore}</span>
								<span className="rn-offer__name">
									{inStore === 1 ? "One more taunt" : "More taunts"} in the
									Store
								</span>
							</button>
						) : null}
					</div>

					{picked && picked.state === "owned" ? (
						<section
							aria-label={picked.taunt.name}
							className="rn-paper lt-detail"
						>
							<h3>{picked.taunt.name}</h3>
							<p>{picked.taunt.line}</p>
							<span className="lt-detail__where">
								{closed ??
									(pickedSlot >= 0
										? `On your bar, slot ${pickedSlot + 1}. Pick another slot to move it, or its own to take it off.`
										: "Not on your bar. Pick a slot for it.")}
							</span>
							<ol className="lt-slots">
								{ids.map((id, slot) => {
									const there = lobbyTaunt(id);
									return (
										// biome-ignore lint/suspicious/noArrayIndexKey: slots are places, not items
										<li key={slot}>
											<button
												aria-label={`Slot ${slot + 1}: ${there ? there.name : "empty"}`}
												aria-pressed={slot === pickedSlot}
												data-taken={there ? "" : undefined}
												disabled={closed !== null}
												onClick={() => place(picked.taunt.id, slot)}
												title={there ? there.name : "Empty"}
												type="button"
											>
												{slot + 1}
											</button>
										</li>
									);
								})}
							</ol>
							<button
								aria-pressed={picked.taunt.id === victory.id}
								className="rn-btn rn-btn--sm"
								disabled={closed !== null || picked.taunt.id === victory.id}
								onClick={() => {
									const who = tauntClassNames(picked.taunt);
									void keep(
										withVictory(save, picked.taunt.id),
										`${picked.taunt.name} is your victory pose: it plays ${who ? `when you win a run as ${who}` : "when you win a run"}.`
									);
								}}
								type="button"
							>
								{picked.taunt.id === victory.id
									? "Your victory pose"
									: "Use as victory pose"}
							</button>
							<p aria-live="polite" className="st-said">
								{note}
							</p>
						</section>
					) : null}
				</div>
			</SteamGate>
		</div>
	);
}
