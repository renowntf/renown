"use client";

// The Locker's left side: the live profile card, which changes as you hover
// or pick an item, and the equipped slots under it.

import { ProfileCard } from "../cosmetics/profile-card";
import { COSMETIC_SLOTS, QUALITY_INK } from "../cosmetics/types";
import { KIND_ONE } from "./locker-view-items";
import type { LockerState } from "./locker-view-state";

/**
 * Australium weapons have no slot: every one owned is gold in the server, so
 * the row counts them instead of naming one.
 */
function AustraliumRow({
	count,
	onPick,
	open,
	showCount,
}: {
	count: { have: number; total: number } | undefined;
	onPick: () => void;
	open: boolean;
	showCount: boolean;
}) {
	const have = showCount ? (count?.have ?? 0) : 0;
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
					data-empty={have === 0}
					style={have > 0 ? { color: QUALITY_INK.strange } : undefined}
				>
					{have > 0 ? `${have} of ${count?.total ?? have} gold` : "None"}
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
		me,
		kind,
		pickKind,
		previewing,
		previewItem,
		previewLook,
	} = locker;
	return (
		<aside aria-label="Card preview" className="lk-preview">
			<div className="lk-preview__stage">
				<ProfileCard
					look={previewLook}
					playEffect={previewItem?.kind === "profileEffect"}
					size="hero"
				/>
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
				{COSMETIC_SLOTS.map((slot) => {
					const on = equipped[slot]
						? catalog?.find((item) => item.id === equipped[slot])
						: undefined;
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
									{on ? on.name : "Empty"}
								</b>
							</button>
						</li>
					);
				})}
				<AustraliumRow
					count={counts.get("australium")}
					onPick={() => pickKind("australium")}
					open={kind === "australium"}
					showCount={me !== null}
				/>
			</ul>
		</aside>
	);
}
