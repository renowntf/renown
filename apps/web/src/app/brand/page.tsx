import type { Metadata } from "next";
import Image from "next/image";

import {
	BADGES,
	BRAND_KIT_ZIP,
	BRAND_KIT_ZIP_SIZE,
	COLOURS,
	DONTS,
	LOCKUPS,
	MARKS,
} from "@/components/brand/brand-facts";
import {
	BrandChapter,
	DontCard,
	LogoCard,
} from "@/components/brand/brand-parts";
import { CopyHex } from "@/components/brand/copy-hex";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { pageMeta } from "@/lib/site";

import "../../styles/brand.css";

// The brand kit: every Renown logo to download one by one or all at once,
// the colours, and how to use them. The files are in public/brand.

export const metadata: Metadata = pageMeta({
	description:
		"The Renown brand kit: the Rosette mark, badges and RENOWN.TF lockups as SVG and PNG, the colours, and how to use them in videos, streams and articles.",
	path: "/brand",
	siteCard: false,
	title: "Brand kit",
});

const CHAPTERS = [
	{ href: "#mark", label: "The mark" },
	{ href: "#badges", label: "Badges" },
	{ href: "#lockups", label: "Lockups" },
	{ href: "#colours", label: "Colours" },
	{ href: "#rules", label: "Using it" },
] as const;

export default function BrandPage() {
	return (
		<main className="bk">
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Brand kit", path: "/brand" },
				]}
			/>

			<header className="bk-hero">
				<Image
					alt=""
					className="bk-hero__art"
					fill
					priority
					sizes="100vw"
					src="/assets/tf2/art/coal-town-night.webp"
				/>
				<a className="bk-hero__back" href="/">
					Back to Play
				</a>
				<div className="bk-hero__body">
					<Image
						alt="RENOWN.TF"
						className="bk-hero__logo"
						height={117}
						priority
						src="/brand/renown-tf-lockup-game.svg"
						unoptimized
						width={622}
					/>
					<p className="bk-hero__kicker">
						Press, creators and community servers
					</p>
					<h1>Brand kit</h1>
					<p className="bk-hero__lead">
						Every Renown logo, free to use in videos, streams, thumbnails,
						community server banners and articles about Renown.
					</p>
					<div className="bk-hero__actions">
						<a
							className="rn-btn rn-btn--go rn-btn--xl"
							download
							href={BRAND_KIT_ZIP}
						>
							Download the kit
							<small>ZIP · {BRAND_KIT_ZIP_SIZE} · SVG and PNG</small>
						</a>
					</div>
				</div>
				<nav aria-label="Brand kit chapters" className="bk-hero__nav">
					{CHAPTERS.map((chapter, index) => (
						<a href={chapter.href} key={chapter.href}>
							<b>{index + 1}</b>
							{chapter.label}
						</a>
					))}
				</nav>
			</header>

			<div className="bk-page">
				<BrandChapter
					id="mark"
					kicker="Part 1"
					lead="The Rosette: an award rosette that reads as an R. Use it on its own where RENOWN is already written nearby, or where space is tight."
					title="The mark"
				>
					<ul className="bk-grid bk-grid--marks">
						{MARKS.map((logo) => (
							<LogoCard key={logo.file} logo={logo} />
						))}
					</ul>
				</BrandChapter>

				<BrandChapter
					id="badges"
					kicker="Part 2"
					lead="Ready-made squares for profile pictures, Discord servers and app icons, in light, dark and black, and a black header for social profiles."
					title="Badges"
				>
					<ul className="bk-grid bk-grid--badges">
						{BADGES.map((logo) => (
							<LogoCard key={logo.file} logo={logo} wide={logo.wide} />
						))}
					</ul>
				</BrandChapter>

				<BrandChapter
					id="lockups"
					kicker="Part 3"
					lead="The mark and the name together. The game versions carry the dark edge and drop from the site, so they hold up on screenshots and busy art."
					title="Lockups"
				>
					<ul className="bk-grid bk-grid--lockups">
						{LOCKUPS.map((logo, index) => (
							<LogoCard key={logo.file} logo={logo} wide={index === 0} />
						))}
					</ul>
				</BrandChapter>

				<BrandChapter
					id="colours"
					kicker="Part 4"
					lead="Press a colour to copy its code. The type is TF2 Build; in the logo files it is already turned into outlines, so no font is needed."
					title="Colours"
				>
					<div className="bk-swatches">
						{COLOURS.map((colour) => (
							<CopyHex colour={colour} key={colour.hex} />
						))}
					</div>
				</BrandChapter>

				<BrandChapter
					id="rules"
					kicker="Part 5"
					lead="A few house rules so the logo always looks like itself."
					title="Using it"
				>
					<div className="bk-rules">
						<figure className="bk-space">
							<div className="bk-space__stage">
								<div className="bk-space__zone">
									<Image
										alt="The Renown mark with its clear space marked around it"
										className="bk-space__art"
										height={508}
										src="/brand/renown-rosette-red.svg"
										unoptimized
										width={406}
									/>
								</div>
							</div>
							<figcaption>
								<h3>Give it room</h3>
								<p>
									Keep clear space around the logo of at least the height of the
									star at its top. Nothing else goes in the shaded area.
								</p>
							</figcaption>
						</figure>

						<div className="bk-do">
							<h3>Please do</h3>
							<ul className="bk-do__list">
								<li>Use the files as they come, at any size.</li>
								<li>Pick the version made for your background.</li>
								<li>Link to renown.tf when you write about us.</li>
							</ul>
							<h3>Please don't</h3>
							<ul className="bk-donts">
								{DONTS.map((dont) => (
									<DontCard id={dont.id} key={dont.id} label={dont.label} />
								))}
							</ul>
						</div>
					</div>
				</BrandChapter>

				<footer className="bk-fine">
					<p>
						The Renown logos are free to use when you talk about Renown. Please
						don't use them for your own products or sell anything with them on
						it.
					</p>
					<p>
						Renown is a fan project and is not affiliated with Valve
						Corporation. Team Fortress, the Team Fortress logo and all related
						art are trademarks of Valve Corporation.
					</p>
				</footer>
			</div>
		</main>
	);
}
