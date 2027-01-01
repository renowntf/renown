// Part 6 of the season update page: the charged robots. Overcharged,
// Australium and Cursed side by side, the same Heavy drawn bigger for each
// charge in its tint colour, standing in cartoon fire that burns bigger
// with each one. Then the eight Curses. Every number comes from the
// game's own table (charged-facts.ts). The fire is the token cards' inked
// flame (charged-fire.tsx); the drawn one stands in where it can't burn.

import Image from "next/image";
import type { CSSProperties } from "react";

import { CHAOS_TRAITS, CHARGED_TIERS } from "./charged-facts";
import { ChargedFire } from "./charged-fire";
import { ChargedFlame } from "./charged-flame";
import { NearScreen } from "./near-screen";
import { Part } from "./season-part";

/** Part 6: robots that arrive charged in an Expedition. */
export function ChargedPart() {
	return (
		<Part
			id="charged"
			kicker="In Expeditions, some robots arrive bigger, tougher and better paid."
			mark="charged"
			number={6}
			title="Watch out for the charged robots"
			world="storm"
		>
			<div className="s0-charged">
				<p className="s0-charged__lede">
					<span className="s0-charged__tag">Expeditions only</span>
					Most robots are stock. At wave 1 about 1 in 9 rolls a charge, and more
					do every wave, up to about 1 in 3.6 from wave 20. Sentry Busters and
					bosses never do. Missions are timed and ranked, so every robot there
					is the one the mission sent.
				</p>

				<ul className="s0-charged__tiers">
					{CHARGED_TIERS.map((tier) => (
						<li
							data-tier={tier.id}
							key={tier.id}
							style={
								{ "--scale": tier.scale, "--tone": tier.color } as CSSProperties
							}
						>
							<div aria-hidden="true" className="s0-charged__art">
								<NearScreen />
								<ChargedFire tier={tier.id} />
								<ChargedFlame layer="back" tier={tier.id} />
								<Image
									alt=""
									height={887}
									loading="lazy"
									src="/assets/renown/robots/renders/heavy.webp"
									width={605}
								/>
								<ChargedFlame layer="front" tier={tier.id} />
								<span className="s0-charged__stock">
									<small>Stock</small>
									<Image
										alt=""
										height={887}
										loading="lazy"
										src="/assets/renown/robots/renders/heavy.webp"
										width={605}
									/>
								</span>
							</div>
							<h3>{tier.name}</h3>
							<p className="s0-charged__share">{tier.share}</p>
							<ul
								aria-label={`${tier.name} robots`}
								className="s0-charged__stats"
							>
								{tier.stats.map((stat) => (
									<li key={stat}>{stat}</li>
								))}
								{tier.id === "chaos" ? <li>Two Curses</li> : null}
							</ul>
							<p className="s0-charged__reward">
								<span>Bounty</span> {tier.reward}
							</p>
						</li>
					))}
				</ul>

				<div className="s0-charged__traits">
					<h3>Curses</h3>
					<p>
						A Cursed robot rolls two different ones, and the whole server is
						told which in chat.
					</p>
					<dl>
						{CHAOS_TRAITS.map((trait) => (
							<div className="s0-charged__trait" key={trait.name}>
								<dt>{trait.name}</dt>
								<dd>{trait.text}</dd>
							</div>
						))}
					</dl>
				</div>
			</div>
		</Part>
	);
}
