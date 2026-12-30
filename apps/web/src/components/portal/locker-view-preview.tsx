"use client";

// The Locker's left side: the live profile card, which changes as you hover
// or pick an item (a pose stands on your merc instead: the card does not draw
// it), and the equipped slots under it.

import { animatedPoseId, CUSTOM_TITLE_ID } from "@renown/game-data";

import { ProfileCard } from "../cosmetics/profile-card";
import { COSMETIC_SLOTS, QUALITY_INK } from "../cosmetics/types";
import { KIND_ONE } from "./locker-view-items";
import type { LockerState } from "./locker-view-state";
import { PoseStage } from "./pose-stage";

/** The slots this card can show. The lobby background and the loading screen
 * are the site's, with a page of their own (lobby/lobby-looks.tsx). */
const CARD_SLOTS = COSMETIC_SLOTS.filter(
	(slot) => slot !== "lobby" && slot !== "loading"
);

/**
 * Australium weapons have no slot: a merc wears as many as they like, so the
 * row counts the ones that are on instead of naming one.
 */
function AustraliumRow({
	on,
	onPick,
	open,
	total,
}: {
	/** How many are worn. */
	on: number;
	onPick: () => void;
	open: boolean;
	total: number;
}) {
	return (
		<li>
			<button
				aria-pressed={open}
				data-sound="tab"
				onClick={onPick}
				type="button"
			>
				<span>{KIND_ONE.australium}</span>
				<b
					data-empty={on === 0}
					style={on > 0 ? { color: QUALITY_INK.strange } : undefined}
				>
					{on > 0 ? `${on} of ${total} gold` : "None"}
				</b>
			</button>
		</li>
	);
}

export function LockerPreview({
	authenticated,
	locker,
}: {
	authenticated: boolean;
	locker: LockerState;
}) {
	const {
		catalog,
		counts,
		equipped,
		kind,
		me,
		pickKind,
		previewing,
		previewItem,
		previewLook,
		wears,
	} = locker;
	const golds = (catalog ?? []).filter(
		(item) => item.kind === "australium" && wears(item)
	).length;
	return (
		<aside aria-label="Card preview" className="lk-preview">
			<div className="lk-preview__stage">
				{previewItem?.kind === "pose" ? (
					<PoseStage
						animated={(me?.owned ?? []).includes(
							animatedPoseId(previewItem.id) ?? ""
						)}
						name={previewItem.name}
						poseId={previewItem.id}
						steamId={previewLook.steamId}
					/>
				) : (
					<ProfileCard
						livePicture
						look={previewLook}
						playEffect={previewItem?.kind === "profileEffect"}
						size="hero"
					/>
				)}
			</div>
			<p aria-live="polite" className="lk-preview__line">
				{previewing && previewItem ? (
					<>
						Previewing{" "}
						<b style={{ color: QUALITY_INK[previewItem.quality] }}>
							{previewItem.name}
						</b>
					</>
				) : authenticated ? null : (
					"Nothing worn yet"
				)}
			</p>
			<ul aria-label="Equipped" className="lk-slots">
				{CARD_SLOTS.map((slot) => {
					const on = equipped[slot]
						? catalog?.find((item) => item.id === equipped[slot])
						: undefined;
					const name =
						on?.id === CUSTOM_TITLE_ID
							? (equipped.titleText ?? on.name)
							: on?.name;
					return (
						<li key={slot}>
							<button
								aria-pressed={slot === kind}
								data-sound="tab"
								onClick={() => pickKind(slot)}
								type="button"
							>
								<span>{KIND_ONE[slot]}</span>
								<b
									data-empty={!on}
									style={on ? { color: QUALITY_INK[on.quality] } : undefined}
								>
									{name ?? "Empty"}
								</b>
							</button>
						</li>
					);
				})}
				<AustraliumRow
					on={golds}
					onPick={() => pickKind("australium")}
					open={kind === "australium"}
					total={counts.get("australium")?.total ?? golds}
				/>
			</ul>
		</aside>
	);
}
