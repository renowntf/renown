import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { appName } from "@/lib/shared";
import { source } from "@/lib/source";

const HOME_TITLE = "Field manual | Renown";
const HOME_DESCRIPTION =
	"The Renown field manual: how co-op Mann vs. Machine on renown.tf works, from playlists and contracts to the servers behind them.";
/** The overview page's card (/og/docs/image.png) stands for the whole manual. */
const HOME_IMAGE = {
	alt: "Renown field manual",
	height: 630,
	url: "/og/docs/image.png",
	width: 1200,
};

export const metadata: Metadata = {
	alternates: { canonical: "/" },
	description: HOME_DESCRIPTION,
	openGraph: {
		description: HOME_DESCRIPTION,
		images: [HOME_IMAGE],
		locale: "en_US",
		siteName: appName,
		title: HOME_TITLE,
		type: "website",
		url: "/",
	},
	title: { absolute: HOME_TITLE },
	twitter: {
		card: "summary_large_image",
		description: HOME_DESCRIPTION,
		images: [HOME_IMAGE],
		title: HOME_TITLE,
	},
};

/*
 * The docs home: the renown.tf scene (the painted outpost at dusk, the title
 * in TF2 Build, the tan bar), then the manual's sections as striped timber
 * panels of tan plates, the way renown.tf lays out its boards. Page titles
 * and descriptions come from the docs themselves, so this page cannot drift
 * from them; a slug that no longer exists is skipped.
 */

interface Shelf {
	blurb: string;
	eyebrow: string;
	slugs: readonly string[];
	title: string;
}

const SHELVES: readonly Shelf[] = [
	{
		blurb: "Playlists and maps, the party and the queue, and what a run pays.",
		eyebrow: "Playing",
		slugs: [
			"game-modes",
			"rotations",
			"lobby-and-queue",
			"mission-debrief",
			"daily-duty",
		],
		title: "In the field",
	},
	{
		blurb: "Contracts, season and career levels, the season pass and drops.",
		eyebrow: "Progress",
		slugs: [
			"contracts",
			"contracts-rotation",
			"progression",
			"season-pass",
			"drops-and-upgrades",
		],
		title: "Contracts and levels",
	},
	{
		blurb: "Cosmetics, the Collector's Book, trading and public profiles.",
		eyebrow: "Items",
		slugs: [
			"cosmetics",
			"collector-book",
			"trading",
			"profiles-and-activity",
			"birthdays",
			"workshop-stamps",
		],
		title: "Items and people",
	},
	{
		blurb: "How the servers keep score, sign mercs in and ship new builds.",
		eyebrow: "Running Renown",
		slugs: [
			"telemetry-and-sync",
			"match-records",
			"portal-and-auth",
			"deployment",
			"nav-and-population",
			"business-model",
		],
		title: "Behind the servers",
	},
];

export default function HomePage() {
	return (
		<>
			<section className="rn-hero">
				<div className="rn-hero__art">
					<Image
						alt=""
						fill
						priority
						sizes="100vw"
						src="/art/outpost-dusk.webp"
					/>
				</div>
				<div className="rn-hero__body">
					<p className="rn-eyebrow">Renown.tf documentation</p>
					<h1>Field manual</h1>
					<p className="rn-hero__lede">
						How Renown works, written down: the playlists and the queue,
						contracts and levels, drops, cosmetics and trading, and the servers
						that keep score.
					</p>
					<div className="rn-hero__actions">
						<Link className="rn-btn rn-btn--red" href="/docs">
							Open the manual
						</Link>
						<Link className="rn-btn" href="/docs/game-modes">
							How to play
						</Link>
					</div>
				</div>
				<aside className="rn-hero__note">
					<span>On every server</span>
					<strong>Up to 10 mercs</strong>
					<small>
						Eight playlists on one schedule: Missions, Expeditions, Blitz,
						Elite Ops, Raid, Escort, Invasion and Gauntlet.
					</small>
				</aside>
			</section>
			<div className="rn-scene-bar" />

			<div className="rn-home">
				<section aria-labelledby="start-here" className="rn-home__intro">
					<h2 className="rn-rule" id="start-here">
						Start here
					</h2>
					<p>
						New to Renown? Read <Link href="/docs">the overview</Link> first. It
						covers what changes from normal Mann vs. Machine, what stays the
						same, and where each part of the game is explained.
					</p>
				</section>

				<div className="rn-shelf">
					{SHELVES.map((shelf) => {
						const pages = shelf.slugs.flatMap((slug) => {
							const page = source.getPage([slug]);
							return page ? [page] : [];
						});
						if (pages.length === 0) {
							return null;
						}
						return (
							<section className="rn-shelf__panel" key={shelf.title}>
								<header>
									<p className="rn-eyebrow">{shelf.eyebrow}</p>
									<h2>{shelf.title}</h2>
									<p>{shelf.blurb}</p>
								</header>
								<ul>
									{pages.map((page) => (
										<li key={page.url}>
											<Link className="rn-plate" href={page.url}>
												<strong>{page.data.title}</strong>
												{page.data.description ? (
													<small>{page.data.description}</small>
												) : null}
											</Link>
										</li>
									))}
								</ul>
							</section>
						);
					})}
				</div>
			</div>
		</>
	);
}
