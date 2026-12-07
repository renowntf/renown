// The way from the event's tab to the major update page (app/season-0): a
// poster at the top of the event's tab, over its board, in the update
// page's own paint. The event is one part of that page, so the second
// button goes straight to it.

import Image from "next/image";
import Link from "next/link";

export function SeasonUpdateCard() {
	return (
		<aside aria-labelledby="xm-update-title" className="xm-update">
			<Image
				alt=""
				className="xm-update__art"
				fill
				sizes="(max-width: 760px) 100vw, 1400px"
				src="/assets/tf2/art/coal-town-night.webp"
			/>
			<div className="xm-update__words">
				<p className="xm-update__kicker">The Renown major update</p>
				<h2 id="xm-update-title">
					<span>Season 0</span>
					<b>The Foundry</b>
				</h2>
				<p className="xm-update__line">
					The robots are back, and this time it counts. See everything the
					update brings, part by part.
				</p>
				<div className="xm-update__actions">
					<Link
						className="rn-btn rn-btn--gold"
						data-testid="season-update-link"
						href="/season-0"
					>
						See the update
					</Link>
					<Link className="rn-btn rn-btn--sm" href="/season-0#smissmas">
						The Smissmas part
					</Link>
				</div>
			</div>
			<Image
				alt=""
				className="xm-update__mark"
				height={214}
				src="/assets/renown/logo/rosette-round-hero.png"
				width={240}
			/>
		</aside>
	);
}
