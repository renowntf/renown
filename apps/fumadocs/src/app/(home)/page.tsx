import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { RosetteMark } from "@/components/rosette-mark";
import { UPDATE_PAGE } from "@/lib/layout.shared";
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
 * The docs home, laid out as the main site's Play screen is: the painted
 * outpost at dusk under the top bar, the title in TF2 Build on its left and
 * a paper card on its right. The card is the way to the major update page on
 * renown.tf. Under the scene, the manual's sections are striped timber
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
			<section className="rn-stage">
				<div className="rn-stage__art">
					<Image
						alt=""
						fill
						priority
						sizes="100vw"
						src="/art/outpost-dusk.webp"
					/>
				</div>
				<div className="rn-stage__inner">
					<div className="rn-stage__lead">
						<p className="rn-eyebrow">Renown.tf documentation</p>
						<h1>Field manual</h1>
						<p className="rn-stage__lede">
							How Renown works, written down: the playlists and the queue,
							contracts and levels, drops, cosmetics and trading, and the
							servers that keep score.
						</p>
						<div className="rn-stage__actions">
							<Link className="rn-btn rn-btn--red" href="/docs">
								Open the manual
							</Link>
							<Link className="rn-btn" href="/docs/game-modes">
								How to play
							</Link>
						</div>
					</div>

					<a
						aria-label={`${UPDATE_PAGE.label}: ${UPDATE_PAGE.name}. See the major update on renown.tf`}
						className="rn-update"
						href={UPDATE_PAGE.href}
					>
						<div className="rn-update__sheet">
							<div className="rn-update__head">
								<span className="rn-update__coin">
									<RosetteMark />
								</span>
								<p>
									Major update
									<small>On renown.tf</small>
								</p>
							</div>
							<div className="rn-update__photo">
								<Image
									alt="Coal Town at night, the Mann Mining Company office and the bomb hatch behind the fence"
									fill
									sizes="(max-width: 980px) 90vw, 364px"
									src="/art/season-0.jpg"
								/>
								<span className="rn-update__stamp">
									Inside
									<b>10 parts</b>
								</span>
								<span className="rn-update__name">Coal Town</span>
							</div>
							<h2 className="rn-update__title">
								{UPDATE_PAGE.label}
								<b>{UPDATE_PAGE.name}</b>
							</h2>
							<ul className="rn-chip-row">
								<li>8 playlists</li>
								<li>Up to 10 mercs</li>
								<li>Contracts and medals</li>
							</ul>
							<p className="rn-update__line">
								The robots are back, and this time it counts. See everything the
								update brings, part by part.
							</p>
							<div className="rn-update__go">
								See the update
								<small>renown.tf/season-0</small>
							</div>
						</div>
					</a>
				</div>
			</section>

			<div className="rn-home">
				<section aria-labelledby="start-here" className="rn-home__intro">
					<p className="rn-eyebrow">New to Renown?</p>
					<h2 className="rn-rule" id="start-here">
						Start here
					</h2>
					<p>
						Read <Link href="/docs">the overview</Link> first. It covers what
						changes from normal Mann vs. Machine, what stays the same, and where
						each part of the game is explained.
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
