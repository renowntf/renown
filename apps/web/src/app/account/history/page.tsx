import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { OwnHistory } from "@/components/history/own-history";
import Loader from "@/components/loader";
import { SoloFrame } from "@/components/portal/solo-frame";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Your XP, Australium bars, items and tokens, newest first.",
	noIndex: true,
	path: "/account/history",
	title: "History",
});

export default function HistoryPage() {
	return (
		<SoloFrame kicker="Mann Co. records office">
			<section
				aria-labelledby="renown-history-title"
				className="rn-paper rn-form rn-form--wide"
			>
				<p className="rn-eyebrow">Your account</p>
				<h1 id="renown-history-title">History</h1>
				<Suspense fallback={<Loader />}>
					<OwnHistory />
				</Suspense>
				<Link className="rn-textlink" href="/account">
					Back to your account
				</Link>
			</section>
		</SoloFrame>
	);
}
