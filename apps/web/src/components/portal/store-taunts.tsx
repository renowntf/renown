"use client";

// The Store's taunts: every taunt of the Mann Co. Catalog, bought with metal
// earned in play. Each card has TF2's own backpack icon for the taunt
// (public/assets/renown/taunt-icons, from tools/taunt-icons.json and
// tools/weapon-icons.py). What you buy goes on your taunt bar; you try a
// taunt on your merc and arrange the bar in the lobby.
//
// Money rule: taunts are TF2's own animations, so they cost metal (or are
// earned outright), never money.

import Image from "next/image";
import { useState } from "react";

import { useTauntSources } from "../cosmetics/catalog-store";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { formatMetal } from "../cosmetics/types";
import { tauntBarIds } from "../lobby/taunt-bar-slots";
import {
	tauntClassNames,
	tauntFitsClass,
	tauntReachLabel,
} from "../lobby/taunt-classes";
import { type TauntOffer, tauntOffers } from "../lobby/taunt-offers";
import { useTauntBar } from "../lobby/use-taunt-bar";
import { failPurchaseFx, playPurchaseFx } from "../purchase/purchase-receipt";
import { sentenceCase } from "@/lib/sentence-case";
import { HAT_CLASSES, type HatFilter } from "./locker-view-items";
import { MetalBars } from "./locker-view-metal";
import { CLASS_ICON_URLS, Rule } from "./shared";
import { goTo } from "./store-nav";

/** Taunts with no backpack icon in TF2's files: they show their class, or
 * the Renown rosette for every class. */
const NO_ICON = new Set(["directors-vision"]);

function TauntArt({ offer }: { offer: TauntOffer }) {
	const { taunt } = offer;
	if (!NO_ICON.has(taunt.id)) {
		return (
			<Image
				alt=""
				height={134}
				src={`/assets/renown/taunt-icons/${taunt.id}.webp`}
				unoptimized
				width={192}
			/>
		);
	}
	const classId = taunt.classes?.[0];
	return (
		<Image
			alt=""
			className="st-taunt__class"
			height={72}
			src={
				(classId && CLASS_ICON_URLS[classId]) ||
				"/assets/renown/logo/rosette.svg"
			}
			unoptimized
			width={72}
		/>
	);
}

const GROUPS: readonly {
	note: string;
	state: TauntOffer["state"];
	title: string;
}[] = [
	{ note: "Paid with metal", state: "sale", title: "For sale" },
	{ note: "On your taunt bar in the lobby", state: "owned", title: "Yours" },
	{ note: "Never sold", state: "earned", title: "Earned in play" },
	{ note: "Not in the Catalog yet", state: "soon", title: "Coming soon" },
];

export function StoreTaunts({ authenticated }: { authenticated: boolean }) {
	const { answer: mine, buy } = useMyCosmetics(authenticated);
	const sources = useTauntSources();
	const save = useTauntBar();
	const me = mine.status === "ready" ? mine.data : null;
	const owned = me?.owned ?? [];
	// The free class taunt is everyone's: it is not on the shelf.
	const offers = tauntOffers(owned, sources, null).filter(
		(offer) => offer.taunt.itemId
	);
	const ids = tauntBarIds(owned, save);

	const [filter, setFilter] = useState<HatFilter>("all");
	const [busyId, setBusyId] = useState<string | null>(null);
	const [note, setNote] = useState<string | null>(null);

	const shown = offers.filter(
		(offer) => filter === "all" || tauntFitsClass(offer.taunt, filter)
	);

	async function doBuy(offer: TauntOffer, button: HTMLButtonElement) {
		const itemId = offer.taunt.itemId;
		if (!me || offer.state !== "sale" || !itemId || busyId) {
			return;
		}
		setBusyId(offer.taunt.id);
		setNote(null);
		const before = me.metalScrap;
		const barFull = !ids.includes(null);
		const ok = await buy(itemId);
		setBusyId(null);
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
			image: `/assets/renown/taunt-icons/${offer.taunt.id}.webp`,
			item: offer.taunt.name,
			price: offer.scrap,
			target: "loadout",
		});
		const who = tauntClassNames(offer.taunt);
		setNote(
			barFull
				? `${offer.taunt.name} is yours. Your taunt bar is full: give it a slot in the lobby.`
				: `${offer.taunt.name} is yours and on your taunt bar${who ? `, for ${who}` : ""}.`
		);
	}

	return (
		<div className="st-taunts">
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
			<div aria-label="Class" className="lk-classes st-classes" role="group">
				<button
					aria-pressed={filter === "all"}
					className="lk-class lk-class--all"
					onClick={() => setFilter("all")}
					type="button"
				>
					All
				</button>
				{HAT_CLASSES.map((entry) => (
					<button
						aria-label={sentenceCase(entry)}
						aria-pressed={filter === entry}
						className="lk-class"
						data-sound={`class-${entry}`}
						key={entry}
						onClick={() => setFilter(entry)}
						title={sentenceCase(entry)}
						type="button"
					>
						<Image
							alt=""
							height={30}
							src={CLASS_ICON_URLS[entry] ?? ""}
							unoptimized
							width={30}
						/>
					</button>
				))}
			</div>

			<p aria-live="polite" className="st-said" role="status">
				{note}
			</p>

			{GROUPS.map((group) => {
				const list = shown.filter((offer) => offer.state === group.state);
				if (list.length === 0) {
					return null;
				}
				return (
					<section aria-label={group.title} key={group.state}>
						<Rule note={group.note}>{group.title}</Rule>
						<div className="st-grid st-grid--taunts">
							{list.map((offer) => {
								const short =
									offer.state === "sale" && me
										? offer.scrap - me.metalScrap
										: 0;
								const slot = ids.indexOf(offer.taunt.id);
								return (
									<article
										className="rn-paper rn-offer st-taunt"
										data-state={offer.state}
										data-testid={`store-taunt-${offer.taunt.id}`}
										key={offer.taunt.id}
									>
										<span className="rn-offer__art st-taunt__art">
											<TauntArt offer={offer} />
										</span>
										<span className="rn-offer__name">
											{offer.taunt.name}
											<small>{tauntReachLabel(offer.taunt)}</small>
										</span>
										<span className="rn-offer__text">{offer.taunt.line}</span>
										<span className="rn-offer__stub">
											{offer.state === "sale" ? (
												<>
													<MetalBars scrap={offer.scrap} />
													<button
														className="rn-btn rn-btn--go rn-btn--sm"
														data-sound="none"
														disabled={!me || busyId !== null || short > 0}
														onClick={(event) =>
															doBuy(offer, event.currentTarget)
														}
														title={
															!authenticated
																? "Sign in with Steam to buy"
																: !me
																	? "Your metal is not counted yet"
																	: short > 0
																		? `You need ${formatMetal(short)} more`
																		: undefined
														}
														type="button"
													>
														Buy
													</button>
												</>
											) : offer.state === "owned" ? (
												<>
													<span>
														{slot >= 0 ? `Slot ${slot + 1}` : "Owned"}
													</span>
													<button
														className="rn-btn rn-btn--sm"
														onClick={() => goTo("/?taunts")}
														type="button"
													>
														Try it on
													</button>
												</>
											) : offer.state === "earned" ? (
												<span className="st-taunt__how">{offer.how}</span>
											) : (
												<span>Soon</span>
											)}
										</span>
									</article>
								);
							})}
						</div>
					</section>
				);
			})}

			{shown.length === 0 ? (
				<p className="lk-empty">No taunts for this class yet.</p>
			) : null}
		</div>
	);
}
