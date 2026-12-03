"use client";

// The taunt shop: a panel on the lobby's left side, so your merc stays in
// view beside it. Picking a taunt plays it on your merc at once, whether you
// own it or not. A taunt of the Mann Co. Catalog is bought here with metal;
// one you own is put in any of the bar's eight slots, or taken off.
//
// A taunt of one class says so in its tag ("Heavy only"). Every class can buy
// it and give it a slot; it only plays, here and on the bar, while your merc
// is that class, and the shop says which class that is.
//
// Money rule: taunts are TF2's own animations, so they cost metal earned in
// play (or are earned outright), never money.

import { useEffect, useState } from "react";
import { useTauntSources } from "../cosmetics/catalog-store";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { formatMetal } from "../cosmetics/types";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { playSound } from "../sound";
import { playLobbyTaunt } from "./taunt-bar";
import {
	tauntBarIds,
	victoryTaunt,
	withoutTaunt,
	withTauntAt,
	withVictory,
} from "./taunt-bar-slots";
import {
	tauntClassLine,
	tauntClassNames,
	tauntReachLabel,
} from "./taunt-classes";
import { type TauntOffer, tauntOffers } from "./taunt-offers";
import { lobbyTaunt } from "./taunts";
import { saveTauntBar, useTauntBar } from "./use-taunt-bar";

/** The short word at the end of a taunt's row. */
function rowNote(offer: TauntOffer, slot: number): string {
	switch (offer.state) {
		case "owned":
			return slot >= 0 ? `Slot ${slot + 1}` : "Owned";
		case "sale":
			return formatMetal(offer.scrap);
		case "earned":
			return "Earned";
		default:
			return "Soon";
	}
}

/** What the shop says once a taunt is bought. */
function boughtNote(offer: TauntOffer, barFull: boolean): string {
	const name = offer.taunt.name;
	if (barFull) {
		return `${name} is yours. Your bar is full: pick a slot for it.`;
	}
	// A taunt of another class has its slot too; the bar shows it later.
	return offer.playable
		? `${name} is yours and on your taunt bar.`
		: `${name} is yours. It is on your taunt bar when you play ${tauntClassNames(offer.taunt)}.`;
}

/** What the shop says once a taunt is the victory pose. */
function victoryNote(offer: TauntOffer): string {
	const who = tauntClassNames(offer.taunt);
	const when = who ? `when you win a run as ${who}` : "when you win a run";
	return `${offer.taunt.name} is your victory pose: it plays ${when}.`;
}

export function TauntShop({
	authenticated,
	classId,
	mercKey,
	onClose,
}: {
	authenticated: boolean;
	/** Your merc's class as the lineup has it; null plays every taunt. */
	classId: string | null;
	/** Your merc's key in the squad lineup. */
	mercKey: string;
	onClose: () => void;
}) {
	const { answer: mine, buy } = useMyCosmetics(authenticated);
	const sources = useTauntSources();
	const save = useTauntBar();
	const me = mine.status === "ready" ? mine.data : null;
	const owned = me?.owned ?? [];
	const offers = tauntOffers(owned, sources, classId);
	// The saved places, whatever your class: a taunt of another class holds
	// its slot here, and can be moved, though your bar shows that slot empty.
	const ids = tauntBarIds(owned, save);

	const [pickedId, setPickedId] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState<string | null>(null);
	const picked =
		offers.find((offer) => offer.taunt.id === pickedId) ?? offers[0] ?? null;

	useEffect(() => {
		playSound("panel-open");
		return () => playSound("panel-close");
	}, []);

	// Escape closes the shop, unless a dialog over it wants the key.
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
				event.preventDefault();
				event.stopPropagation();
				onClose();
			}
		}
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [onClose]);

	function pick(offer: TauntOffer) {
		setPickedId(offer.taunt.id);
		setNote(null);
		// Your merc's class has no such animation: the detail says whose it is.
		if (offer.playable) {
			playLobbyTaunt(mercKey, offer.taunt);
		}
	}

	function place(tauntId: string, slot: number) {
		const name = lobbyTaunt(tauntId)?.name ?? "Taunt";
		if (ids[slot] === tauntId) {
			saveTauntBar(withoutTaunt(ids, save, tauntId));
			setNote(`${name} is off your bar.`);
			return;
		}
		const moved = lobbyTaunt(ids[slot]);
		const from = ids.indexOf(tauntId);
		saveTauntBar(withTauntAt(ids, save, tauntId, slot));
		if (moved && from >= 0) {
			setNote(`${name} and ${moved.name} swapped slots.`);
		} else if (moved) {
			setNote(`${name} took slot ${slot + 1}. ${moved.name} is off your bar.`);
		} else {
			setNote(`${name} is in slot ${slot + 1}.`);
		}
	}

	async function doBuy(offer: TauntOffer, button: HTMLButtonElement) {
		const itemId = offer.taunt.itemId;
		if (!me || offer.state !== "sale" || !itemId || busy) {
			return;
		}
		setBusy(true);
		setNote(null);
		const before = me.metalScrap;
		const barFull = !ids.includes(null);
		const ok = await buy(itemId);
		setBusy(false);
		if (!ok) {
			failPurchaseFx(button);
			setNote("Mann Co. could not complete that order. No metal was spent.");
			return;
		}
		playPurchaseFx({
			balance: Math.max(0, before - offer.scrap),
			currency: "metal",
			detail: "Taunt",
			from: button,
			item: offer.taunt.name,
			price: offer.scrap,
			target: "loadout",
		});
		if (offer.playable) {
			playLobbyTaunt(mercKey, offer.taunt);
		}
		setNote(boughtNote(offer, barFull));
	}

	const pickedSlot = picked ? ids.indexOf(picked.taunt.id) : -1;
	// The taunt you chose to play when a run is won, whatever your class now:
	// a pose of one class stays chosen while you play another.
	const isVictory = picked?.taunt.id === victoryTaunt(owned, save).id;
	const short =
		picked?.state === "sale" && me ? picked.scrap - me.metalScrap : 0;

	return (
		<aside aria-label="Taunts" className="lb-shop" data-testid="taunt-shop">
			<header className="lb-shop__head">
				<div>
					<h2>Taunts</h2>
					<p>
						{me
							? `Your metal: ${formatMetal(me.metalScrap)}`
							: authenticated
								? "Counting your metal"
								: "Sign in with Steam to buy"}
					</p>
				</div>
				<button className="rn-btn rn-btn--sm" onClick={onClose} type="button">
					Close
				</button>
			</header>

			<ul className="lb-shop__list">
				{offers.map((offer) => {
					const slot = ids.indexOf(offer.taunt.id);
					return (
						<li key={offer.taunt.id}>
							<button
								aria-pressed={offer.taunt.id === picked?.taunt.id}
								className="lb-shop__item"
								data-state={offer.state}
								data-testid={`taunt-${offer.taunt.id}`}
								onClick={() => pick(offer)}
								type="button"
							>
								<b>{offer.taunt.name}</b>
								<small>{tauntReachLabel(offer.taunt)}</small>
								<span className="lb-shop__note">{rowNote(offer, slot)}</span>
							</button>
						</li>
					);
				})}
			</ul>

			{picked ? (
				<section aria-label={picked.taunt.name} className="lb-shop__detail">
					<h3>{picked.taunt.name}</h3>
					<p>{picked.taunt.line}</p>

					{picked.state === "owned" ? (
						<div className="lb-shop__slots">
							<span>
								{pickedSlot >= 0
									? `On your bar, slot ${pickedSlot + 1}. Pick another slot to move it, or its own to take it off.`
									: "Not on your bar. Pick a slot for it."}
							</span>
							<ol>
								{ids.map((id, slot) => {
									const there = lobbyTaunt(id);
									return (
										// biome-ignore lint/suspicious/noArrayIndexKey: slots are places, not items
										<li key={slot}>
											<button
												aria-label={`Slot ${slot + 1}: ${there ? there.name : "empty"}`}
												aria-pressed={slot === pickedSlot}
												className={there ? "is-taken" : undefined}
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
								aria-pressed={isVictory}
								className="rn-btn rn-btn--sm lb-shop__victory"
								disabled={isVictory}
								onClick={() => {
									saveTauntBar(withVictory(save, picked.taunt.id));
									setNote(victoryNote(picked));
								}}
								type="button"
							>
								{isVictory ? "Your victory pose" : "Use as victory pose"}
							</button>
						</div>
					) : null}

					{picked.state === "sale" ? (
						<>
							<button
								className="rn-btn rn-btn--go lb-shop__buy"
								data-sound="none"
								disabled={!me || busy || short > 0}
								onClick={(event) => doBuy(picked, event.currentTarget)}
								type="button"
							>
								Buy
								<small>{formatMetal(picked.scrap)}</small>
							</button>
							{me && short > 0 ? (
								<p className="lb-shop__hint">
									You need {formatMetal(short)} more. Metal comes from waves,
									contracts and 5 star clears.
								</p>
							) : null}
							{me ? null : (
								<p className="lb-shop__hint">
									{authenticated
										? "Your metal is not counted yet."
										: picked.playable
											? "Sign in with Steam to buy it. You can try it on now."
											: "Sign in with Steam to buy it."}
								</p>
							)}
						</>
					) : null}

					{picked.state === "earned" ? (
						<p className="lb-shop__hint">
							Earned in play, never sold: {picked.how}.
						</p>
					) : null}

					{picked.state === "soon" ? (
						<p className="lb-shop__hint">
							{picked.playable
								? "Coming to the Mann Co. Catalog. You can try it on for now."
								: "Coming to the Mann Co. Catalog."}
						</p>
					) : null}

					{/* Whose taunt it is, when your merc's class cannot play it. */}
					{picked.playable ? (
						<button
							className="rn-btn rn-btn--sm lb-shop__play"
							onClick={() => playLobbyTaunt(mercKey, picked.taunt)}
							type="button"
						>
							Play it again
						</button>
					) : (
						<p className="lb-shop__class">{tauntClassLine(picked.taunt)}</p>
					)}
					<p aria-live="polite" className="lb-shop__said">
						{note}
					</p>
				</section>
			) : null}
		</aside>
	);
}
