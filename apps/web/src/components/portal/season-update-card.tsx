// The way from the event's board to the major update page (app/season-0): one
// slim row under the event's contracts (smissmas-board.tsx). The event's own
// banner is the page's one big picture, with the one gold button.

import Image from "next/image";
import Link from "next/link";

import { SEASON_UPDATE } from "../season-0/season-update";

export function SeasonUpdateRow() {
	return (
		<Link
			className="xm-update"
			data-testid="season-update-link"
			href={SEASON_UPDATE.href}
		>
			<Image
				alt=""
				className="xm-update__art"
				fill
				sizes="(max-width: 760px) 100vw, 1400px"
				src={SEASON_UPDATE.art}
			/>
			<span className="xm-update__words">
				<small>{SEASON_UPDATE.kicker}</small>
				<b>{SEASON_UPDATE.name}</b>
			</span>
			<span className="xm-update__line">{SEASON_UPDATE.lead}</span>
			<span className="rn-btn rn-btn--sm">Read more</span>
		</Link>
	);
}
