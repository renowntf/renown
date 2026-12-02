"use client";

// Season 0 page: the token ladder, to climb by hand. An example backpack of
// Soldier tokens; craft 20 Freelance into a Mercenary, 10 Mercenary into a
// Commando, 5 Commando into an Elite. The rates are the game's own.

import { TOKEN_TIERS } from "@renown/game-data";
import Image from "next/image";
import { useState } from "react";

import { playSound } from "../sound";

const START: readonly number[] = [46, 9, 4, 0];

export function TokenCraft() {
	const [counts, setCounts] = useState<readonly number[]>(START);
	const [flash, setFlash] = useState<number | null>(null);

	function craft(into: number) {
		const tier = TOKEN_TIERS[into];
		const cost = tier?.inputCount ?? 0;
		const from = into - 1;
		if (!tier || from < 0 || (counts[from] ?? 0) < cost) {
			playSound("locked");
			return;
		}
		const next = [...counts];
		next[from] = (next[from] ?? 0) - cost;
		next[into] = (next[into] ?? 0) + 1;
		setCounts(next);
		setFlash(into);
		playSound(into === TOKEN_TIERS.length - 1 ? "item-medal" : "item-token");
	}

	return (
		<div className="s0-craft">
			<ol className="s0-craft__ladder">
				{TOKEN_TIERS.map((tier, index) => {
					const have = counts[index] ?? 0;
					const next = TOKEN_TIERS[index + 1];
					const canCraft = next ? have >= next.inputCount : false;
					return (
						<li
							className="s0-craft__step"
							data-flash={flash === index}
							key={tier.id}
							onAnimationEnd={() => setFlash(null)}
							style={{ "--tier": tier.color } as React.CSSProperties}
						>
							<span className="s0-craft__coin">
								<Image
									alt=""
									height={88}
									src={`/assets/renown/items/token-soldier-${tier.id}.webp`}
									width={88}
								/>
								<i>x{have}</i>
							</span>
							<b>{tier.label}</b>
							{next ? (
								<button
									className="s0-craft__btn"
									disabled={!canCraft}
									onClick={() => craft(index + 1)}
									type="button"
								>
									{next.inputCount} make 1 {next.label}
									<span aria-hidden="true">→</span>
								</button>
							) : (
								<span className="s0-craft__top">The top of the ladder</span>
							)}
						</li>
					);
				})}
			</ol>
			<p className="s0-craft__foot">
				An example backpack.{" "}
				<button
					className="s0-craft__reset"
					onClick={() => {
						setCounts(START);
						playSound("collapse");
					}}
					type="button"
				>
					Start again
				</button>
			</p>
		</div>
	);
}
