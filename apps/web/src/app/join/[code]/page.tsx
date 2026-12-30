import { PLAY_PATH } from "@renown/game-data";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JoinRedirect } from "@/components/join-redirect";
import { SoloFrame } from "@/components/portal/solo-frame";
import { NO_SUCH_CALL_UP } from "@/lib/call-up";
import { callUpWords, noCallUpWords } from "@/lib/call-up-words";
import { loadCallUp, loadPlayOpen } from "@/lib/share-data";
import { pageMeta } from "@/lib/site";

// A friend's call-up: renown.tf/join/NAME (or an older random code). The
// short address is what gets pasted into Discord or Steam chat, so it
// carries its own link preview, named after the friend who sent it. A
// visitor is sent straight on to the recruiting office and the friend's name
// is kept for the enlistment, or to Play once the servers are open; a crawler,
// which runs no script, reads the preview from this page. A link nobody has
// says so, instead of sending the visitor on with a name that will credit no
// one.

const CALL_UP_CODE = /^[A-Za-z0-9-]{3,32}$/;

type Params = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { code } = await params;
	const [answer, open] = await Promise.all([
		CALL_UP_CODE.test(code) ? loadCallUp(code) : null,
		loadPlayOpen(),
	]);
	if (answer === NO_SUCH_CALL_UP) {
		return pageMeta({
			description: noCallUpWords(open).description,
			noIndex: true,
			path: `/join/${encodeURIComponent(code)}`,
			siteCard: false,
			title: "Call-up not found",
		});
	}
	const { description, title } = callUpWords(open, answer?.name ?? null);
	return pageMeta({
		description,
		noIndex: true,
		path: `/join/${encodeURIComponent(code)}`,
		siteCard: false,
		title,
	});
}

export default async function JoinPage({ params }: Params) {
	const { code } = await params;
	if (!CALL_UP_CODE.test(code)) {
		notFound();
	}
	const [sender, open] = await Promise.all([loadCallUp(code), loadPlayOpen()]);
	if (sender === NO_SUCH_CALL_UP) {
		return <NoSuchCallUp code={code} open={open} />;
	}
	const words = callUpWords(open, sender?.name ?? null);
	// Without script the name rides along to the enlistment in the address.
	const target = open
		? PLAY_PATH
		: (`/enlist?by=${encodeURIComponent(code)}` as Route);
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
				<p className="rn-eyebrow">{words.eyebrow}</p>
				<h1 style={{ margin: "8px 0 16px" }}>{words.title}</h1>
				<Link className="rn-btn" href={target}>
					{words.button}
				</Link>
			</div>
			<JoinRedirect code={code} open={open} />
		</main>
	);
}

function NoSuchCallUp({ code, open }: { code: string; open: boolean }) {
	const words = noCallUpWords(open);
	return (
		<SoloFrame kicker={words.kicker} testId="call-up-missing">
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
				<p>{words.line}</p>
				<Link className="rn-btn rn-btn--go" href={words.href}>
					{words.button}
				</Link>
				{open ? null : (
					<div className="rn-form__row">
						<Link className="rn-textlink" href="/">
							Back to Play
						</Link>
					</div>
				)}
			</section>
		</SoloFrame>
	);
}
