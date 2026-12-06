import {
	FullSearchTrigger,
	SearchTrigger,
} from "fumadocs-ui/layouts/shared/slots/search-trigger";
import Link from "next/link";

import { RenownLogo } from "@/components/renown-logo";
import {
	MAIN_SITE_LINKS,
	MAIN_SITE_URL,
	SEASON_EVENT_AFTER,
	SEASON_EVENT_LINK,
	UPDATE_PAGE,
} from "@/lib/layout.shared";

/*
 * The renown.tf top bar for the docs (apps/web portal-mast and shell-tabs),
 * so moving between the main site and the manual never changes the chrome:
 * the striped timber bar with a soft shadow under it, the Rosette and the
 * tilted RENOWN.TF, and the main site's tabs standing on the bar's lower
 * edge. The main site's tabs go back to renown.tf; Docs is this site and is
 * always the lit tab. The event's tab (Smissmas) shows only while the site
 * wears its winter dress (components/season-dress.tsx).
 *
 * On the right: search, the gold plate to the major update page, and the one
 * green button.
 *
 * Under 1100px the tabs drop to a second row. On a phone the header scrolls
 * away, so Fumadocs' own bar (section title and menu) is the one that sticks.
 */
export function SiteHeader() {
	return (
		<header className="rn-head" data-site-header="">
			<div className="rn-head__bar">
				<div className="rn-head__logo">
					<RenownLogo />
				</div>

				<nav aria-label="Renown" className="rn-head__tabs">
					<div className="rn-head__row">
						{MAIN_SITE_LINKS.flatMap((link) => {
							const tab = (
								<a href={link.href} key={link.href}>
									{link.label}
								</a>
							);
							return link.label === SEASON_EVENT_AFTER
								? [
										tab,
										<a
											data-season-tab="winter"
											href={SEASON_EVENT_LINK.href}
											key={SEASON_EVENT_LINK.href}
										>
											{SEASON_EVENT_LINK.label}
										</a>,
									]
								: [tab];
						})}
						<Link aria-current="page" href="/docs">
							Docs
						</Link>
					</div>
				</nav>

				<div className="rn-head__tools">
					<FullSearchTrigger className="rn-search" hideIfDisabled />
					<SearchTrigger className="rn-search-coin" hideIfDisabled />
					<a
						className="rn-btn rn-btn--gold rn-btn--sm rn-head__update"
						href={UPDATE_PAGE.href}
						title={`${UPDATE_PAGE.label}: ${UPDATE_PAGE.name}, the major update`}
					>
						{UPDATE_PAGE.label}
						<span className="rn-hide-narrow"> update</span>
					</a>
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
