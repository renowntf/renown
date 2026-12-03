import Link from "next/link";

import { RenownLogo } from "@/components/renown-logo";
import {
	MAIN_SITE_LINKS,
	MAIN_SITE_URL,
	type SiteLink,
} from "@/lib/layout.shared";

/*
 * renown.tf's footer (apps/web renown-portal .rn-foot) for the docs: the
 * Valve notice in small print, links in the TF2 Secondary label face, and the
 * hazard tape from the main masthead on the top edge. Links to the main site
 * go to renown.tf; manual links stay on this site.
 */

const MANUAL_LINKS: readonly SiteLink[] = [
	{ href: "/docs", label: "Start here" },
	{ href: "/docs/game-modes", label: "Game modes" },
	{ href: "/docs/contracts", label: "Contracts" },
	{ href: "/docs/progression", label: "Progression" },
	{ href: "/docs/trading", label: "Trading" },
];

const SERVER_LINKS: readonly SiteLink[] = [
	{ href: "/docs/deployment", label: "Deployment" },
	{ href: "/docs/telemetry-and-sync", label: "Telemetry and sync" },
	{ href: "/docs/portal-and-auth", label: "Portal and sign-in" },
	{ href: "/llms.txt", label: "llms.txt" },
];

function Column({
	external,
	links,
	title,
}: {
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
						<Column external links={MAIN_SITE_LINKS} title="Renown.tf" />
						<Column links={MANUAL_LINKS} title="Field manual" />
						<Column links={SERVER_LINKS} title="Behind the servers" />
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
