import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JoinRedirect } from "@/components/join-redirect";
import { SoloFrame } from "@/components/portal/solo-frame";
import { NO_SUCH_CALL_UP } from "@/lib/call-up";
import { loadCallUp } from "@/lib/share-data";
import { pageMeta } from "@/lib/site";

// A friend's call-up: renown.tf/join/NAME (or an older random code). The
// short address is what gets pasted into Discord or Steam chat, so it
// carries its own link preview, named after the friend who sent it. A
// visitor is sent straight on to the recruiting office and the friend's name
// is kept for the enlistment; a crawler, which runs no script, reads the
// preview from this page. A link nobody has says so, instead of sending the
// visitor on with a name that will credit no one.

const CALL_UP_CODE = /^[A-Za-z0-9-]{3,32}$/;

type Params = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { code } = await params;
	const answer = CALL_UP_CODE.test(code) ? await loadCallUp(code) : null;
	if (answer === NO_SUCH_CALL_UP) {
		return pageMeta({
			description:
				"Nobody on Renown has this call-up link. You can still enlist without it.",
			noIndex: true,
			path: `/join/${encodeURIComponent(code)}`,
			siteCard: false,
			title: "Call-up not found",
		});
	}
	const sender = answer;
	return pageMeta({
		siteCard: false,
		description: sender
			? `${sender.name} called you up for Renown, co-op Mann vs. Machine for TF2. Enlist with Steam to join their squad, bank XP before day one and get them their recruiter credit.`
			: "A friend called you up for Renown, co-op Mann vs. Machine for TF2. Enlist with Steam to hold your place, bank XP before day one and get them their recruiter credit.",
		noIndex: true,
		path: `/join/${encodeURIComponent(code)}`,
		title: sender ? `${sender.name} called you up` : "You've been called up",
	});
}

export default async function JoinPage({ params }: Params) {
	const { code } = await params;
	if (!CALL_UP_CODE.test(code)) {
		notFound();
	}
	const sender = await loadCallUp(code);
	if (sender === NO_SUCH_CALL_UP) {
		return <NoSuchCallUp code={code} />;
	}
	// Without script the name rides along in the address.
	const target = `/enlist?by=${encodeURIComponent(code)}` as Route;
	return (
		<main
			style={{
				alignItems: "center",
				display: "grid",
				minHeight: "100dvh",
				padding: 24,
				placeItems: "center",
				textAlign: "center",
			}}
		>
			<div>
				<p className="rn-eyebrow">Mann Co. recruitment drive</p>
				<h1 style={{ margin: "8px 0 16px" }}>
					{sender ? `${sender.name} called you up` : "You've been called up"}
				</h1>
				<Link className="rn-btn" href={target}>
					Open the recruiting office
				</Link>
			</div>
			<JoinRedirect code={code} />
		</main>
	);
}

function NoSuchCallUp({ code }: { code: string }) {
	return (
		<SoloFrame kicker="Mann Co. recruitment drive" testId="call-up-missing">
			<section
				aria-labelledby="renown-call-up-title"
				className="rn-paper rn-form rn-lost"
			>
				<p className="rn-eyebrow">Call-up notice</p>
				<h1 id="renown-call-up-title">
					No such <span>call-up</span>
				</h1>
				<span className="rn-stamp">Void</span>
				<p>
					Nobody has the link <b>renown.tf/join/{code}</b>. Check it against
					what your friend sent you: one wrong letter is enough.
				</p>
				<p>
					You can enlist without it. Your friend gets recruiter credit only
					through their own link, so ask for it again first if that matters.
				</p>
				<Link className="rn-btn rn-btn--go" href="/enlist">
					Enlist without it
				</Link>
				<div className="rn-form__row">
					<Link className="rn-textlink" href="/">
						Back to Play
					</Link>
				</div>
			</section>
		</SoloFrame>
	);
}
