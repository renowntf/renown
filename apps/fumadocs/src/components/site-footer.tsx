import Link from "next/link";
import type { ReactNode } from "react";

import { BoardLinks } from "@/components/board-links";
import { RenownLogo } from "@/components/renown-logo";
import {
	MAIN_SITE_LINKS,
	MAIN_SITE_URL,
	type SiteLink,
	UPDATE_PAGE,
} from "@/lib/layout.shared";

/*
 * renown.tf's footer (apps/web renown-portal .rn-foot) for the docs: the
 * Valve notice in small print and links in the TF2 Secondary label face.
 * Links to the main site go to renown.tf, the major update page among them;
 * manual links stay on this site.
 */

const MANUAL_LINKS: readonly SiteLink[] = [
	{ href: "/docs", label: "Start here" },
	{ href: "/docs/game-modes", label: "Game modes" },
	{ href: "/docs/contracts", label: "Contracts" },
	{ href: "/docs/progression", label: "Progression" },
	{ href: "/docs/seasons", label: "Seasons" },
];

const MORE_LINKS: readonly SiteLink[] = [
	{ href: "/docs/season-pass", label: "Season pass" },
	{ href: "/docs/cosmetics", label: "Cosmetics" },
	{ href: "/docs/stats", label: "Records" },
	{ href: "/llms.txt", label: "llms.txt" },
];

/** renown.tf's major update page, after its tabs. */
const UPDATE_LINK: SiteLink = {
	href: UPDATE_PAGE.href,
	label: UPDATE_PAGE.name,
};

function Column({
	children,
	external,
	links,
	title,
}: {
	/** More list items after the links. */
	children?: ReactNode;
	external?: boolean;
	links: readonly SiteLink[];
	title: string;
}) {
	return (
		<div className="rn-foot__col">
			<h2>{title}</h2>
			<ul>
				{links.map((link) => (
					<li key={link.href}>
						{external ? (
							<a href={link.href}>{link.label}</a>
						) : (
							<Link href={link.href}>{link.label}</Link>
						)}
					</li>
				))}
				{children}
			</ul>
		</div>
	);
}

export function SiteFooter() {
	return (
		<footer className="rn-foot">
			<div className="rn-foot__inner">
				<div className="rn-foot__top">
					<div className="rn-foot__brand">
						<RenownLogo size="sm" />
						<p>
							Co-op Mann vs. Machine for Team Fortress 2, with seasons,
							contracts, medals and leaderboards.
						</p>
						<a className="rn-btn rn-btn--sm" href={MAIN_SITE_URL}>
							Back to renown.tf
						</a>
					</div>
					<nav aria-label="Footer" className="rn-foot__cols">
						<Column external links={MAIN_SITE_LINKS} title="Renown.tf">
							<BoardLinks listItems />
							<li>
								<a href={UPDATE_LINK.href}>{UPDATE_LINK.label}</a>
							</li>
						</Column>
						<Column links={MANUAL_LINKS} title="Field manual" />
						<Column links={MORE_LINKS} title="Your merc" />
					</nav>
				</div>
				<div className="rn-foot__legal">
					<p>
						Renown is a fan project and is not affiliated with Valve
						Corporation. Team Fortress, the Team Fortress logo and all related
						art are trademarks of Valve Corporation.
					</p>
				</div>
			</div>
		</footer>
	);
}
