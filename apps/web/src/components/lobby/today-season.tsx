// The season update at the top of the lobby's Today list: the poster of
// the event tab (portal/season-update-card.tsx) in brief, a title, one line
// and the way to the update page. Words and link: season-0/season-update.ts.
// Styles: styles/lobby-today.css.

import type { SeasonConfig } from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";

import { SEASON_UPDATE, seasonUpdateName } from "../season-0/season-update";

export function TodaySeason({ season }: { season: SeasonConfig }) {
	const title = seasonUpdateName(season);
	return (
		<section aria-labelledby="lb-season-title" className="lb-season">
			<Image
				alt=""
				className="lb-season__art"
				fill
				sizes="(max-width: 760px) 100vw, 360px"
				src={SEASON_UPDATE.art}
			/>
			<h3 id="lb-season-title">
				<span>{title.season}</span>
				<b>{title.name}</b>
			</h3>
			<p className="lb-season__line">{SEASON_UPDATE.lead}</p>
			<Link
				className="rn-btn rn-btn--gold rn-btn--sm lb-season__go"
				data-testid="today-season-link"
				href={SEASON_UPDATE.href}
			>
				{SEASON_UPDATE.cta}
			</Link>
		</section>
	);
}
