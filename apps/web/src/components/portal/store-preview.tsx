"use client";

// The Mann Co. Store's look at one good before it goes in the cart: a large
// picture of it, then your own profile card wearing it when the card draws it;
// a sheen on its TF2 weapon in 3D (store-sheen-stage.tsx) and a pose on a merc;
// a lobby background or loading screen as the wide picture it is; with its
// quality, who it is for, what it costs and Add to cart.

import {
	animatedPoseId,
	CUSTOM_TITLE_ID,
	CUSTOM_TITLE_PLACEHOLDER,
	type SeasonConfig,
	seasonKeyLabel,
} from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { itemActionsShown, type MeState } from "../cosmetics/me-words";
import { ProfileCard } from "../cosmetics/profile-card";
import {
	type CosmeticItem,
	type CosmeticSlot,
	type CosmeticsMe,
} from "../cosmetics/types";
import { lookOf } from "../cosmetics/use-cosmetics";
import { findArt } from "../lobby/lobby-art";
import { tauntReachLabel } from "../lobby/taunt-classes";
import { isSoundId, playSound } from "../sound";
import {
	alsoEarnedLine,
	hasClassFilter,
	qualityKind,
	VISITOR_BASE,
	wornBy,
} from "./locker-view-items";
import type { LockerYou } from "./locker-view-state";
import { PoseStage } from "./pose-stage";
import { PoseUpgrade } from "./pose-upgrade";
import { AddToCart } from "./store-add";
import { StoreActs, StoreClose, StoreDialog } from "./store-dialog";
import type { StoreGood } from "./store-goods";
import { goTo, openLoadout } from "./store-nav";
import { StorePrice } from "./store-price";
import { StoreSheenStage } from "./store-sheen-stage";
import { GoodArt, goodInk } from "./store-tile";

/** One line under the name: "Unique Hat · Soldier · Smissmas". */
function kindLine(
	good: StoreGood,
	season: Pick<SeasonConfig, "id" | "label">
): string {
	if (good.taunt) {
		return `Taunt · ${tauntReachLabel(good.taunt)}`;
	}
	const { item } = good;
	if (!item) {
		return "";
	}
	const seasonWords = item.season ? seasonKeyLabel(item.season, season) : null;
	return [
		qualityKind(item),
		item.kind === "title" ? "Over your head in game" : null,
		hasClassFilter(item.kind) ? wornBy(item) : null,
		seasonWords,
	]
		.filter(Boolean)
		.join(" · ");
}

/** What the preview says about a good the merc already has. */
function ownedLine(good: StoreGood): string {
	if (good.taunt) {
		return "Yours. It is on your taunt bar, or waiting for a slot in your Loadout.";
	}
	if (good.item?.kind === "australium") {
		return "Yours. It is on until you take it off in your Loadout.";
	}
	if (good.item?.kind === "lobby" || good.item?.kind === "loading") {
		return "Yours. Equip it in your Loadout.";
	}
	if (good.item?.kind === "sheen") {
		return "Yours. Wear it on every weapon, or put it on one weapon in your Loadout.";
	}
	if (good.item?.id === CUSTOM_TITLE_ID) {
		return "Yours. Write your words in your Loadout.";
	}
	return "Yours. Wear it in your Loadout.";
}

/**
 * The kinds the profile card itself draws, so the card is their preview:
 * everything worn on the card, plus the hat on the avatar, its paint in the
 * name and its unusual effect. A pose, a noisemaker or a weapon look leaves
 * the card as it was, so those show their own picture instead.
 */
const ON_CARD: ReadonlySet<string> = new Set<CosmeticSlot>([
	"title",
	"frame",
	"nameplate",
	"banner",
	"backdrop",
	"profileEffect",
	"hat",
	"paint",
	"unusual",
]);

/**
 * Of those, the ones that are a thing of their own: shown large first, then on
 * the card. A plate or a banner is only ever seen on the card, a title there
 * and over the merc's head in game.
 */
const OWN_PICTURE: ReadonlySet<string> = new Set<CosmeticSlot>([
	"hat",
	"paint",
	"unusual",
	"frame",
]);

function Stage({
	authenticated,
	catalog,
	good,
	me,
	you,
}: {
	authenticated: boolean;
	catalog: readonly CosmeticItem[];
	good: StoreGood;
	me: CosmeticsMe | null;
	you?: LockerYou;
}) {
	const { item } = good;
	if (item?.kind === "sheen") {
		// A sheen is seen on a weapon, not on the card.
		return <StoreSheenStage item={item} />;
	}
	if (item?.kind === "pose") {
		const moves = me?.owned.includes(animatedPoseId(item.id) ?? "");
		return (
			<div className="mc-stage-art" data-type={good.type}>
				<PoseStage
					animated={moves ?? false}
					name={item.name}
					poseId={item.id}
					steamId={authenticated ? you?.steamId : null}
				/>
			</div>
		);
	}
	if (item?.image && (item.kind === "lobby" || item.kind === "loading")) {
		// A background is seen on the site, not on the card: the whole picture,
		// cropped as the screen crops it.
		return (
			<div className="mc-stage-site">
				<div className="mc-stage-site__view">
					<Image
						alt=""
						fill
						sizes="(max-width: 760px) 100vw, 420px"
						src={item.image}
						style={{ objectPosition: findArt(item.kind, item.id).focus }}
					/>
				</div>
				<p>
					{item.kind === "lobby"
						? "Behind your squad in the lobby"
						: "While TF2 opens for your match"}
				</p>
			</div>
		);
	}
	if (!(item && ON_CARD.has(item.kind))) {
		return (
			<div className="mc-stage-art" data-type={good.type}>
				<GoodArt good={good} />
			</div>
		);
	}
	const base = authenticated
		? {
				avatarUrl: you?.image ?? null,
				displayName: you?.name || "Mercenary",
				...(you?.steamId ? { steamId: you.steamId } : {}),
			}
		: VISITOR_BASE;
	const look = lookOf(
		base,
		{
			...(me?.equipped ?? {}),
			[item.kind]: item.id,
			...(item.id === CUSTOM_TITLE_ID
				? { titleText: me?.titleText ?? CUSTOM_TITLE_PLACEHOLDER }
				: {}),
		},
		catalog
	);
	const card = (
		<div className="mc-stage-card">
			<ProfileCard
				look={look}
				playEffect={item.kind === "profileEffect"}
				size="hero"
			/>
			<p>{authenticated ? "On your card" : "On a new recruit's card"}</p>
		</div>
	);
	if (!OWN_PICTURE.has(item.kind)) {
		return card;
	}
	return (
		<div className="mc-stage-pair">
			<div className="mc-stage-art" data-type={good.type}>
				<GoodArt good={good} />
			</div>
			{card}
		</div>
	);
}

export function StorePreview({
	authenticated,
	catalog,
	good,
	inCart,
	me,
	meState,
	onAdd,
	onCheckout,
	onClose,
	onRemove,
	onRetry,
	owned,
	refusal,
	season,
	you,
}: {
	authenticated: boolean;
	catalog: readonly CosmeticItem[];
	good: StoreGood;
	inCart: boolean;
	me: CosmeticsMe | null;
	meState: MeState;
	onAdd: (good: StoreGood) => void;
	onCheckout: () => void;
	onClose: () => void;
	onRemove: (good: StoreGood) => void;
	/** Opens the cart again after it did not open; null when that is no help. */
	onRetry: (() => void) | null;
	owned: boolean;
	/** Why nothing more can go in the cart, or null. */
	refusal: string | null;
	season: Pick<SeasonConfig, "id" | "label">;
	you?: LockerYou;
}) {
	const { item } = good;
	const sound = item?.kind === "noisemaker" ? item.sound : undefined;
	const earned = item ? alsoEarnedLine(item) : null;
	const canBuy = !owned && itemActionsShown(meState);
	const acts = (
		<div className="mc-preview__acts">
			{owned && (item || good.taunt) ? (
				<button
					className="mc-btn mc-btn--go"
					onClick={() =>
						item ? openLoadout(item.kind, item.id) : openLoadout("taunts")
					}
					type="button"
				>
					{item?.kind === "sheen" ? "On every weapon" : "Open your Loadout"}
				</button>
			) : null}
			{owned && item?.kind === "sheen" ? (
				<button
					className="mc-btn"
					onClick={() => goTo("/loadout")}
					type="button"
				>
					Pick one weapon
				</button>
			) : null}
			{canBuy && inCart ? (
				<>
					<button
						className="mc-btn mc-btn--go"
						onClick={onCheckout}
						type="button"
					>
						Checkout
					</button>
					<button
						className="mc-btn"
						data-sound="item-drop"
						onClick={() => onRemove(good)}
						type="button"
					>
						Remove from cart
					</button>
				</>
			) : null}
			{canBuy && !inCart ? (
				<AddToCart
					onAdd={() => onAdd(good)}
					onRetry={onRetry}
					refusal={refusal}
				/>
			) : null}
			{sound && isSoundId(sound) ? (
				<button
					className="mc-btn"
					data-sound="none"
					onClick={() => playSound(sound)}
					type="button"
				>
					Play it
				</button>
			) : null}
			{good.taunt && !owned ? (
				<button
					className="mc-btn"
					onClick={() => goTo("/?taunts")}
					type="button"
				>
					Try it on
				</button>
			) : null}
			<StoreClose className="mc-btn mc-btn--quiet">
				Back to the shelf
			</StoreClose>
		</div>
	);
	return (
		<StoreDialog
			acts={acts}
			label={`${good.name} preview`}
			onClose={onClose}
			wide
		>
			<div
				className="mc-preview"
				style={{ "--quality": goodInk(good) } as CSSProperties}
			>
				<Stage
					authenticated={authenticated}
					catalog={catalog}
					good={good}
					me={me}
					you={you}
				/>
				<div className="mc-preview__text">
					<h2>{good.name}</h2>
					<p className="mc-preview__kind">{kindLine(good, season)}</p>
					<p className="mc-preview__blurb">{good.blurb}</p>
					{good.item?.limit ? (
						<p className="mc-preview__limit">{good.item.limit}</p>
					) : null}
					{earned ? <p className="mc-preview__earn">{earned}</p> : null}

					{owned ? (
						<p className="mc-preview__owned">{ownedLine(good)}</p>
					) : (
						<p className="mc-preview__price">
							<span>Price</span>
							<StorePrice bars={good.bars} size="lg" />
						</p>
					)}

					{item?.kind === "pose" ? (
						<PoseUpgrade authenticated={authenticated} item={item} />
					) : null}

					<StoreActs>{acts}</StoreActs>
				</div>
			</div>
		</StoreDialog>
	);
}
