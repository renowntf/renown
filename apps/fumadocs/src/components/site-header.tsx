import {
	FullSearchTrigger,
	SearchTrigger,
} from "fumadocs-ui/layouts/shared/slots/search-trigger";
import Link from "next/link";

import { RenownLogo } from "@/components/renown-logo";
import { MAIN_SITE_LINKS, MAIN_SITE_URL } from "@/lib/layout.shared";

/*
 * The renown.tf masthead for the docs, so moving between the main site and
 * the manual never changes the chrome: the striped timber bar, the tilted
 * RENOWN.TF wordmark, and the main site's tabs standing on the tan bar. The
 * main site's tabs go back to renown.tf; Docs is this site and is always the
 * tab you are on. Search and the one green button sit on the right.
 *
 * On a phone the tabs drop to a second row and the header scrolls away, so
 * Fumadocs' own bar (section title and menu) is the one that sticks.
 */
export function SiteHeader() {
	return (
		<header className="rn-head" data-site-header="">
			<div className="rn-head__bar">
				<div className="rn-head__logo">
					<RenownLogo />
				</div>

				<nav aria-label="Renown" className="rn-head__tabs">
					{MAIN_SITE_LINKS.map((link) => (
						<a href={link.href} key={link.href}>
							{link.label}
						</a>
					))}
					<Link aria-current="page" href="/docs">
						Docs
					</Link>
				</nav>

				<div className="rn-head__tools">
					<FullSearchTrigger className="rn-search" hideIfDisabled />
					<SearchTrigger className="rn-search-coin" hideIfDisabled />
					<a
						className="rn-btn rn-btn--go rn-btn--sm"
						href={`${MAIN_SITE_URL}/play`}
					>
						Play<span className="rn-hide-phone"> now</span>
					</a>
				</div>
			</div>
		</header>
	);
}
