"use client";

// The Maps and missions shelf on the profile of a merc who made some of what
// Renown runs: their maps as stamps, and the way to their creator page.

import { type CreatorView, creatorHref } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import {
	CreatorItems,
	creatorCounts,
	MapStamp,
	mapsOf,
	missionsOf,
} from "../creators/creator-parts";
import { Rule } from "./shared";

import "../../styles/creators.css";

export function CreatorShelf({
	creator,
}: Readonly<{ creator: CreatorView | null }>) {
	if (!creator) {
		return null;
	}
	const maps = mapsOf(creator);
	return (
		<section
			aria-label="Maps and missions"
			className="cr-shelf"
			data-testid="creator-shelf"
		>
			<Rule
				note={creatorCounts({
					items: creator.items.length,
					maps: maps.length,
					missions: missionsOf(creator).length,
				})}
			>
				Maps and missions
			</Rule>
			{maps.length > 0 ? (
				<ul className="cr-maps">
					{maps.map((map) => (
						<li key={map.id}>
							<MapStamp map={map} />
							<strong>{map.label}</strong>
						</li>
					))}
				</ul>
			) : (
				<CreatorItems items={creator.items} />
			)}
			<Link
				className="rn-textlink"
				href={creatorHref(creator.steamId) as Route}
			>
				Everything they made
			</Link>
		</section>
	);
}
