// One card of the community goal page: a section named by its heading, with
// an optional line under the heading.

import type { ReactNode } from "react";

export function CommunityCard({
	children,
	className,
	id,
	note,
	title,
}: {
	children: ReactNode;
	/** The card's own class, after `cg-card`. */
	className: string;
	/** The heading's id, which names the section. */
	id: string;
	/** Under the heading, inside the card's header. */
	note?: ReactNode;
	title: string;
}) {
	return (
		<section aria-labelledby={id} className={`cg-card ${className}`}>
			<header className="cg-card__head">
				<h3 id={id}>{title}</h3>
				{note}
			</header>
			{children}
		</section>
	);
}

/** A thin bar filled to `share` (0 to 1) of its width. */
export function ShareFill({
	className,
	share,
}: {
	className: string;
	share: number;
}) {
	return (
		<span className={className}>
			<i style={{ width: `${share * 100}%` }} />
		</span>
	);
}
