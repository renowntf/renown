"use client";

// The reward box on a contract's card (contracker-nest.tsx), as the game's
// backpack shows items: each thing the contract pays on a tile of its own,
// its picture over its name (contract-pay.tsx). Data: contract-prizes.ts.
// Styles: styles/rotation/contracker-folders.css.

import { inkStyle, PrizeArt, prizeKey, prizeWords } from "./contract-pay";
import type { ContractPrize } from "./contract-prizes";

function PrizeName({ prize }: { prize: ContractPrize }) {
	const { ink, line, name } = prizeWords(prize);
	return (
		<b style={inkStyle(ink)}>
			{name}
			{prize.kind === "medal" ? <small>{line}</small> : null}
		</b>
	);
}

/** What the contract pays, one tile a thing. */
export function PrizeTiles({ prizes }: { prizes: readonly ContractPrize[] }) {
	return (
		<ul className="ct-prizes" data-count={prizes.length}>
			{prizes.map((prize) => (
				<li className="ct-prize" data-kind={prize.kind} key={prizeKey(prize)}>
					<span aria-hidden="true" className="ct-prize__art">
						<PrizeArt prize={prize} />
					</span>
					<PrizeName prize={prize} />
				</li>
			))}
		</ul>
	);
}