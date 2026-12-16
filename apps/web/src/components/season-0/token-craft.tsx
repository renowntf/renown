// Season 0 page: the token ladder. Each of the four Soldier token tiers with
// what it takes to craft: 20 Freelance make a Mercenary, 10 Mercenary a
// Commando, 5 Commando an Elite. The rates are the game's own (TOKEN_TIERS).
// Only the ladder: no example backpack (A-04, audit of 7 Dec 2026).

import { TOKEN_TIERS } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { TokenFire } from "../fx/token-fire-layer";

export function TokenLadder() {
	return (
		<ol className="s0-craft__ladder">
			{TOKEN_TIERS.map((tier, index) => {
				const from = TOKEN_TIERS[index - 1];
				return (
					<li
						className="s0-craft__step"
						key={tier.id}
						style={{ "--tier": tier.color } as CSSProperties}
					>
						<TokenFire
							art=":scope > .s0-craft__coin > img"
							calm
							tier={tier.id}
						/>
						<span className="s0-craft__coin">
							<Image
								alt=""
								height={88}
								src={`/assets/renown/items/token-soldier-${tier.id}.webp`}
								width={88}
							/>
						</span>
						<b>{tier.label}</b>
						<span className="s0-craft__rate">
							{from
								? `${tier.inputCount} ${from.label} make 1`
								: "Where it starts"}
						</span>
					</li>
				);
			})}
		</ol>
	);
}
