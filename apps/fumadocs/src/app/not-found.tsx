import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { MAIN_SITE_URL } from "@/lib/layout.shared";

export const metadata: Metadata = {
	robots: { index: false },
	title: "Page not found",
};

/*
 * A missing page still wears the renown.tf header and footer, so a dead link
 * lands somewhere with a way on: the manual, its home, or the main site.
 */
export default function NotFound() {
	return (
		<>
			<SiteHeader />
			<main className="flex flex-1 flex-col">
				<section className="rn-lost">
					<p className="rn-eyebrow">Error 404</p>
					<h1>Off the map</h1>
					<p className="rn-lost__lede">
						This page is not in the field manual. It may have moved or been
						renamed.
					</p>
					<div className="rn-lost__actions">
						<Link className="rn-btn rn-btn--red" href="/docs">
							Open the manual
						</Link>
						<Link className="rn-btn" href="/">
							Manual home
						</Link>
						<a className="rn-btn" href={MAIN_SITE_URL}>
							Back to renown.tf
						</a>
					</div>
				</section>
			</main>
			<SiteFooter />
		</>
	);
}
