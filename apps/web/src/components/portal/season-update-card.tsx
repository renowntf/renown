// The way from the event's tab to the major update page (app/season-0): a
// poster at the top of the event's tab, over its board, in the update
// page's own paint. The event is one part of that page, so the second
// button goes straight to it.

import type { SeasonConfig } from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";

import { SEASON_UPDATE, seasonUpdateName } from "../season-0/season-update";

export function SeasonUpdateCard({ season }: { season: SeasonConfig }) {
	const title = seasonUpdateName(season);
	return (
		<aside aria-labelledby="xm-update-title" className="xm-update">
			<Image
				alt=""
				className="xm-update__art"
				fill
				sizes="(max-width: 760px) 100vw, 1400px"
				src={SEASON_UPDATE.art}
			/>
			<div className="xm-update__words">
				<p className="xm-update__kicker">{SEASON_UPDATE.kicker}</p>
				<h2 id="xm-update-title">
					<span>{title.season}</span>
					<b>{title.name}</b>
				</h2>
				<p className="xm-update__line">
					{SEASON_UPDATE.lead} {SEASON_UPDATE.more}
				</p>
				<div className="xm-update__actions">
					<Link
						className="rn-btn rn-btn--gold"
						data-testid="season-update-link"
						href={SEASON_UPDATE.href}
					>
						{SEASON_UPDATE.cta}
					</Link>
					<Link className="rn-btn rn-btn--sm" href={SEASON_UPDATE.smissmasHref}>
						{SEASON_UPDATE.smissmasCta}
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
