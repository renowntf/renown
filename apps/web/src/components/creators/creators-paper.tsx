"use client";

// renown.tf/creators: everybody who made a map or a mission Renown runs, or
// sent an item staff accepted.

import {
	CREATORS_HREF,
	type CreatorCount,
	creatorHref,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import { CreatorFace, creatorCounts } from "./creator-parts";

import "../../styles/creators.css";

export function CreatorsPaper({
	creators,
}: Readonly<{ creators: readonly CreatorCount[] }>) {
	return (
		<section
			aria-labelledby="renown-creators-title"
			className="rn-paper rn-form rn-form--wide cr"
		>
			<p className="rn-eyebrow">Steam Workshop</p>
			<h1 id="renown-creators-title">Creators</h1>
			<p>The people whose maps and missions you play on Renown.</p>
			<Link
				className="rn-btn rn-btn--go"
				href={`${CREATORS_HREF}/submit` as Route}
			>
				Submit your item
			</Link>
			<ul className="cr-list" data-testid="creators-list">
				{creators.map((creator) => (
					<li key={creator.steamId}>
						<Link
							href={creatorHref(creator.steamId) as Route}
							// No prefetch: the page shows 50 creators, and each one
							// in view asked the site and the API for a whole page.
							prefetch={false}
						>
							<CreatorFace image={creator.avatar} size={44} />
							<strong>{creator.name}</strong>
							<span>{creatorCounts(creator)}</span>
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}
