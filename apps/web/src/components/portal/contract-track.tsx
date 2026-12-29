"use client";

// Tracking a contract: the Track button on its card, and the drawer's filter
// for the tracked ones. A tracked contract shows in game in the side panel
// (side_panel.inc) with its progress, on any Renown server.

import type { RotationContract } from "../contract-rotation";
import { Chip } from "./contracts-view-controls";
import { EmptyState } from "./shared";

export function TrackButton({
	busy,
	contract,
	onTrack,
}: {
	busy: boolean;
	contract: RotationContract;
	onTrack: (contract: RotationContract) => Promise<void>;
}) {
	const { tracked } = contract;
	return (
		<button
			aria-pressed={tracked}
			className="rn-btn rn-btn--sm rot-track"
			data-sound="none"
			disabled={busy}
			onClick={() => {
				onTrack(contract).catch(() => undefined);
			}}
			title={
				tracked
					? "In the side panel in game. Press to stop tracking."
					: "Show this contract in the side panel in game."
			}
			type="button"
		>
			{tracked ? "Tracked" : "Track"}
		</button>
	);
}

export function TrackedFilter({
	count,
	on,
	onChange,
}: {
	count: number;
	on: boolean;
	onChange: (on: boolean) => void;
}) {
	return (
		<search aria-label="Filter contracts" className="ct-drawer__filter">
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
			<div aria-label="Show contracts" className="rn-picks" role="group">
				<Chip on={!on} onPress={() => onChange(false)}>
					All
				</Chip>
				<Chip count={count} on={on} onPress={() => onChange(true)}>
					Tracked
				</Chip>
			</div>
		</search>
	);
}

export function NothingTracked({ onShowAll }: { onShowAll: () => void }) {
	return (
		<EmptyState title="No tracked contracts">
			<button
				className="rn-btn rn-btn--sm"
				onClick={onShowAll}
				type="button"
			>
				Show all contracts
			</button>
		</EmptyState>
	);
}
