"use client";

// The taunt panel: on the lobby's left side, so your merc stays in view
// beside it. Picking a taunt plays it on your merc at once, whether you own
// it or not: this is where taunts are tried on. Where they go on your bar is
// set on the Loadout's Taunts shelf, and taunts for sale are bought in the
// Store (portal/store-taunts.tsx); the panel links to both.
//
// A taunt of one class says so in its tag ("Heavy only"). Every class can buy
// it and give it a slot; it only plays, here and on the bar, while your merc
// is that class, and the shop says which class that is.
//
// Money rule: taunts are TF2's own animations, so they cost Australium bars
// earned in play (or are earned outright), never money.

import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useArrivingCredenza,
} from "@renown/ui/components/credenza";
import { useEffect, useState } from "react";
import { useTauntSources } from "../cosmetics/catalog-store";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { openLoadout, openStore } from "../portal/store-nav";
import { playSound } from "../sound";
import { BarAmount, barsShort } from "../tf-backpack-art";
import { playLobbyTaunt } from "./taunt-bar";
import { tauntBarIds } from "./taunt-bar-slots";
import { tauntClassLine, tauntReachLabel } from "./taunt-classes";
import { type TauntOffer, tauntOffers } from "./taunt-offers";
import { useTauntBar } from "./use-taunt-bar";

/** The short word at the end of a taunt's row. */
function rowNote(offer: TauntOffer, slot: number): string {
	switch (offer.state) {
		case "owned":
			return slot >= 0 ? `Slot ${slot + 1}` : "Owned";
		case "sale":
			return barsShort(offer.bars);
		default:
			return "Earned";
	}
}

// The wide-screen panel keeps the landmark and test id of the old aside.
const PANEL = {
	"aria-label": "Taunts",
	"data-testid": "taunt-shop",
	role: "complementary",
};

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
	const { answer: mine } = useMyCosmetics(authenticated);
	const sources = useTauntSources();
	const save = useTauntBar();
	const me = mine.status === "ready" ? mine.data : null;
	const owned = me?.owned ?? [];
	// Taunts not in the Catalog are not shown at all (tauntOffers).
	const offers = tauntOffers(owned, sources, classId);
	// The saved places, whatever your class: a taunt of another class holds
	// its slot here, and can be moved, though your bar shows that slot empty.
	const ids = tauntBarIds(owned, save);

	// A drawer on a phone, a panel beside your merc on a wide screen. Either
	// closes on Escape, a press outside and its Close, then tells the lobby.
	const sheet = useArrivingCredenza(onClose);
	const [pickedId, setPickedId] = useState<string | null>(null);
	const picked =
		offers.find((offer) => offer.taunt.id === pickedId) ?? offers[0] ?? null;

	useEffect(() => {
		playSound("panel-open");
		return () => playSound("panel-close");
	}, []);

	function pick(offer: TauntOffer) {
		setPickedId(offer.taunt.id);
		// Your merc's class has no such animation: the detail says whose it is.
		if (offer.playable) {
			playLobbyTaunt(mercKey, offer.taunt);
		}
	}

	const pickedSlot = picked ? ids.indexOf(picked.taunt.id) : -1;

	return (
		<Credenza
			desktop="panel"
			onClosed={sheet.onClosed}
			onOpenChange={sheet.onOpenChange}
			open={sheet.open}
		>
			<CredenzaContent
				className="lb-shop"
				footer={
					picked ? (
						<ShopDetail
							mercKey={mercKey}
							picked={picked}
							pickedSlot={pickedSlot}
						/>
					) : undefined
				}
				header={
					<header className="lb-shop__head">
						<div>
							<CredenzaTitle>Taunts</CredenzaTitle>
							<p>Try any taunt on. Buy them in the Store.</p>
						</div>
						<CredenzaClose className="rn-btn rn-btn--sm">Close</CredenzaClose>
					</header>
				}
				panelProps={PANEL}
			>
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
			</CredenzaContent>
		</Credenza>
	);
}

/** What you picked, on paper at the foot of the shop, with its one action. */
function ShopDetail({
	mercKey,
	picked,
	pickedSlot,
}: {
	mercKey: string;
	picked: TauntOffer;
	pickedSlot: number;
}) {
	return (
		<section aria-label={picked.taunt.name} className="lb-shop__detail">
			<h3>{picked.taunt.name}</h3>
			<p>{picked.taunt.line}</p>

			{picked.state === "owned" ? (
				<div className="lb-shop__slots">
					<span>
						{pickedSlot >= 0
							? `On your bar, slot ${pickedSlot + 1}.`
							: "Yours, not on your bar yet."}
					</span>
					<button
						className="rn-btn rn-btn--sm"
						onClick={() => openLoadout("taunts")}
						type="button"
					>
						Set your bar in the Loadout
					</button>
				</div>
			) : null}

			{picked.state === "sale" ? (
				<>
					<button
						className="rn-btn rn-btn--go lb-shop__buy"
						onClick={() => openStore("taunts")}
						type="button"
					>
						Buy in the Store
						<small>
							<BarAmount amount={picked.bars} />
						</small>
					</button>
					<p className="lb-shop__hint">
						{picked.playable
							? "Not yours yet. You can try it on here as often as you like."
							: "Not yours yet."}
					</p>
				</>
			) : null}

			{picked.state === "earned" ? (
				<p className="lb-shop__hint">
					Earned in play, never sold: {picked.how}.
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
		</section>
	);
}
