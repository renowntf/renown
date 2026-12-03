import Image from "next/image";

import { CHARGED_TIERS, CURSES } from "./aot-facts-more";
import { AotFlame } from "./aot-flame";

// "Watch out for the charged robots": Overclocked, Australium and Cursed side
// by side, the same Heavy drawn at each one's real size with its outline
// colour, standing in cartoon fire that burns bigger with each charge. Then
// the eight curses. Expeditions only, as the docs say.

export function AotCharged() {
	return (
		<section
			aria-labelledby="charged-title"
			className="aot-section aot-charged"
		>
			<div className="aot-charged__intro">
				<p className="aot-kicker">Watch out for the</p>
				<h2 className="aot-h2" id="charged-title">
					Charged robots
				</h2>
				<p className="aot-charged__tag">Expeditions only</p>
				<p className="aot-charged__lede">
					Most robots on an Expedition are stock. Some roll a charge: about 1 in
					9 at wave 1, rising every wave to about 1 in 3.6 from wave 20. Sentry
					Busters and bosses never do.
				</p>
			</div>

			<ul className="aot-charged__tiers">
				{CHARGED_TIERS.map((tier) => (
					<li data-tier={tier.id} key={tier.id}>
						<div aria-hidden className="aot-charged__art">
							<AotFlame layer="back" tier={tier.id} />
							<Image
								alt=""
								height={887}
								loading="lazy"
								src="/assets/renown/robots/renders/heavy.webp"
								width={605}
							/>
							<AotFlame layer="front" tier={tier.id} />
						</div>
						<h3>{tier.name}</h3>
						<p className="aot-charged__share">{tier.share}</p>
						<ul className="aot-charged__stats">
							{tier.stats.map((stat) => (
								<li key={stat}>{stat}</li>
							))}
						</ul>
						<p className="aot-charged__reward">
							<span>Bounty</span> {tier.reward}
						</p>
					</li>
				))}
			</ul>

			<div className="aot-charged__traits">
				<h3>Curses</h3>
				<p>
					A Cursed robot rolls two different ones. The whole server is told
					which.
				</p>
				<dl>
					{CURSES.map(([name, body]) => (
						<div className="aot-charged__trait" key={name}>
							<dt>{name}</dt>
							<dd>{body}</dd>
						</div>
					))}
				</dl>
			</div>
		</section>
	);
}
