"use client";

// renown.tf/creators/<Steam ID>: one paper with everything a Workshop
// creator made that Renown uses.

import { CREATORS_HREF, type CreatorView } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import { RecordsLink } from "../portal/records-parts";
import {
	CreatorFace,
	CreatorItems,
	CreatorMaps,
	CreatorMissions,
	creatorCounts,
	mapsOf,
	missionsOf,
} from "./creator-parts";

import "../../styles/creators.css";

export function CreatorPaper({
	creator,
	openMaps,
	openProfile,
}: Readonly<{
	creator: CreatorView;
	openMaps: readonly string[];
	/** They have a page on Renown's records too. */
	openProfile: boolean;
}>) {
	const maps = mapsOf(creator);
	const missions = missionsOf(creator);
	const { items, name, steamId } = creator;
	return (
		<section
			aria-labelledby="renown-creator-title"
			className="rn-paper rn-form rn-form--wide cr"
		>
			<header className="cr-head">
				<CreatorFace image={creator.avatar} size={72} />
				<div>
					<p className="rn-eyebrow">Workshop creator</p>
					<h1 id="renown-creator-title">{name}</h1>
					<p>
						{creatorCounts({
							items: items.length,
							maps: maps.length,
							missions: missions.length,
						})}
					</p>
				</div>
			</header>
			<p className="cr-links">
				<Link href={CREATORS_HREF as Route}>All creators</Link>
				{openProfile ? (
					<RecordsLink href={`/records/player/${steamId}`}>Profile</RecordsLink>
				) : null}
				<a
					href={`https://steamcommunity.com/profiles/${steamId}/myworkshopfiles/?appid=440`}
					rel="noopener noreferrer"
					target="_blank"
				>
					Their Workshop
				</a>
			</p>
			{maps.length > 0 ? (
				<section aria-labelledby="cr-maps" className="cr-part">
					<h2 id="cr-maps">Maps</h2>
					<CreatorMaps maps={maps} openMaps={openMaps} steamId={steamId} />
				</section>
			) : null}
			{missions.length > 0 ? (
				<section aria-labelledby="cr-missions" className="cr-part">
					<h2 id="cr-missions">Missions</h2>
					<CreatorMissions missions={missions} />
				</section>
			) : null}
			{items.length > 0 ? (
				<section aria-labelledby="cr-items" className="cr-part">
					<h2 id="cr-items">Workshop items</h2>
					<p>Picked by Renown staff. These are not on our servers.</p>
					<CreatorItems items={items} />
				</section>
			) : null}
		</section>
	);
}
