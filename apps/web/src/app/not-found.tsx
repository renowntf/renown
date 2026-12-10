import type { Metadata } from "next";
import Link from "next/link";

import { SoloFrame } from "@/components/portal/solo-frame";
import { RecordsGateLinks } from "@/components/records-gate-links";
import { DOCS_URL } from "@/lib/site";

// Every address that has no page: a mistyped link, a map or a playlist that
// does not exist, a page that moved. It keeps the Renown look and always
// offers a way back. Records and Stats are offered only while the boards
// hold a real game record (records-gate-links.tsx).

export const metadata: Metadata = {
	description: "Nothing lives at this address on Renown.",
	robots: { follow: false, index: false },
	title: "Page not found",
};

export default function NotFound() {
	return (
		<SoloFrame kicker="Mann Co. dead letters" testId="not-found">
			<section
				aria-labelledby="renown-lost-title"
				className="rn-paper rn-form rn-lost"
			>
				<p className="rn-eyebrow">Return to sender</p>
				<h1 id="renown-lost-title">No such address</h1>
				<span className="rn-stamp">404</span>
				<p>
					Nothing lives here. The link was mistyped, the page moved, or a robot
					ate it. The front is this way.
				</p>
				<Link className="rn-btn rn-btn--go" href="/">
					Back to Play
				</Link>
				<div className="rn-form__row">
					<RecordsGateLinks className="rn-textlink" />
					<a className="rn-textlink" href={DOCS_URL}>
						Docs
					</a>
				</div>
			</section>
		</SoloFrame>
	);
}
