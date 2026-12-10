// The Renown Major Update: The Foundry, in brief. At the top of the lobby's
// Today list it is the event tab's poster (portal/season-update-card.tsx)
// made small: the same red sticker, the same title, one line and the way to
// the update page. On a phone (strip) it stands on the lobby itself, above
// the squad, as one row: sticker, title and the button. Words and link:
// season-0/season-update.ts. Styles: styles/lobby-today.css.

import Image from "next/image";
import Link from "next/link";

import { SEASON_UPDATE } from "../season-0/season-update";

export function TodaySeason({ strip = false }: { strip?: boolean }) {
	const titleId = strip ? "lb-update-title" : "lb-season-title";
	// On the lobby the strip comes straight under the page's h1; in the Today
	// list it sits under "Today", an h2.
	const Title = strip ? "h2" : "h3";
	return (
		<section
			aria-labelledby={titleId}
			className={strip ? "lb-season lb-season--strip lb__update" : "lb-season"}
		>
			<Image
				alt=""
				className="lb-season__art"
				fill
				sizes={strip ? "100vw" : "(max-width: 760px) 100vw, 360px"}
				src={SEASON_UPDATE.art}
			/>
			<div className="lb-season__words">
				<p className="lb-season__kicker">{SEASON_UPDATE.kicker}</p>
				<Title id={titleId}>{SEASON_UPDATE.name}</Title>
			</div>
			{strip ? null : <p className="lb-season__line">{SEASON_UPDATE.lead}</p>}
			<Link
				className="rn-btn rn-btn--gold rn-btn--sm lb-season__go"
				data-testid={strip ? "lobby-update-link" : "today-season-link"}
				href={SEASON_UPDATE.href}
				// No prefetch: the update page's prefetch made the lobby preload
				// its robot icons, festive art and styles, none of which the
				// lobby shows, ahead of the map art it does show.
				prefetch={false}
			>
				{SEASON_UPDATE.cta}
			</Link>
		</section>
	);
}
