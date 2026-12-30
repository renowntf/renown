"use client";

// The Reroll button of an open contract, on a daily order and on a weekly
// operation: off with the reason under it, or a second press to throw out a
// contract that has progress.

import { useEffect, useId, useState } from "react";

import type { RotationContract } from "../contract-rotation";
import { orderRerollBlock, type RerollBlock } from "./contract-rotation-rules";
import { formatNumber } from "./shared";

const SWAP = {
	operation: "Swap this operation for a new one with a Contract Reroll.",
	order: "Swap this order for a new one.",
};

export function RerollButton({
	block: boardBlock,
	busy,
	contract,
	onReroll,
	what,
}: {
	/** Why no contract of this board can be rerolled now. */
	block: RerollBlock | null;
	busy: boolean;
	contract: RotationContract;
	onReroll: (contract: RotationContract) => Promise<void>;
	what: "operation" | "order";
}) {
	const whyId = useId();
	const [confirming, setConfirming] = useState(false);
	const block = orderRerollBlock(boardBlock, contract);
	// A started contract loses its progress: ask once more before throwing it
	// out.
	useEffect(() => {
		if (!confirming) {
			return;
		}
		const timer = window.setTimeout(() => setConfirming(false), 5000);
		return () => window.clearTimeout(timer);
	}, [confirming]);
	const press = () => {
		if (contract.progress > 0 && !confirming) {
			setConfirming(true);
			return;
		}
		setConfirming(false);
		onReroll(contract).catch(() => undefined);
	};
	return (
		<span className="rot-reroll">
			<button
				aria-describedby={block ? whyId : undefined}
				className={`rn-btn rn-btn--sm ${confirming ? "rn-btn--red" : ""}`}
				data-sound="none"
				disabled={block !== null || busy}
				onClick={press}
				title={
					block?.long ??
					(contract.progress > 0
						? `${SWAP[what]} Its progress is lost.`
						: SWAP[what])
				}
				type="button"
			>
				{confirming ? "Sure? Reroll" : "Reroll"}
			</button>
			{block ? (
				<small className="rot-reroll__why" id={whyId}>
					{block.short}
				</small>
			) : null}
			{confirming ? (
				<small className="rot-reroll__why">
					Loses {formatNumber(contract.progress)} progress
				</small>
			) : null}
		</span>
	);
}
