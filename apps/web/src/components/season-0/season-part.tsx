// The frame of the Season 0 page: a numbered part with its marked title,
// and the intercepted robot broadcasts that tell the story between parts.

import type { ReactNode } from "react";

/** Highlights one word of a title, like a marker stroke. */
function Marked({ mark, text }: { mark?: string; text: string }) {
	if (!(mark && text.includes(mark))) {
		return <>{text}</>;
	}
	const at = text.indexOf(mark);
	return (
		<>
			{text.slice(0, at)}
			<mark className="s0-mark">{mark}</mark>
			{text.slice(at + mark.length)}
		</>
	);
}

/** An intercepted robot broadcast: the story between the parts. */
export function Broadcast({
	lines,
	stamp,
}: {
	lines: readonly string[];
	stamp: string;
}) {
	return (
		<aside aria-label="Intercepted robot broadcast" className="s0-cast">
			<p className="s0-cast__head">
				<i aria-hidden="true" className="s0-cast__light" />
				<span>
					Intercepted · Foundry broadcast ·{" "}
					<span className="s0-cast__when">{stamp}</span>
				</span>
			</p>
			<div className="s0-cast__body">
				{lines.map((line) => (
					<p key={line}>{line}</p>
				))}
			</div>
			<span aria-hidden="true" className="s0-cast__stamp">
				Decoded
			</span>
		</aside>
	);
}

export function Part({
	children,
	id,
	kicker,
	mark,
	number,
	title,
	world,
}: {
	children: ReactNode;
	id: string;
	kicker: string;
	/** One word of the title to highlight. */
	mark?: string;
	number: number;
	title: string;
	/** The colour of the band behind the part. */
	world?: string;
}) {
	return (
		<section
			aria-labelledby={`${id}-title`}
			className="s0-part"
			data-world={world}
			id={id}
		>
			<header className="s0-part__head">
				<span className="s0-part__number">Part {number}</span>
				<h2 id={`${id}-title`}>
					<Marked mark={mark} text={title} />
				</h2>
				<p>{kicker}</p>
			</header>
			{children}
		</section>
	);
}
