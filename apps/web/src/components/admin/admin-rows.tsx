// The rows of the admin pages (styles/admin/rows.css): tan plates on the
// dark panel, each with its words on the left and its buttons on the right.
// On a phone the buttons go under the words. Names, lines, notes and reasons
// were typed by somebody: each is put on the page as a text node.

import type { ReactNode } from "react";

import { RosetteMark } from "@/components/shell/rosette-mark";

export function Rows({
	children,
	testId,
}: Readonly<{ children: ReactNode; testId?: string }>) {
	return (
		<ul className="rn-rows" data-testid={testId}>
			{children}
		</ul>
	);
}

export function Row({
	buttons,
	children,
	face,
	stacked = false,
	testId,
}: Readonly<{
	buttons?: ReactNode;
	children: ReactNode;
	/** The picture in front, when the row is a person's. */
	face?: ReactNode;
	/** The buttons stand under the words on every screen. */
	stacked?: boolean;
	testId?: string;
}>) {
	return (
		<li
			className="rn-row rn-staff__row"
			data-stacked={stacked || undefined}
			data-testid={testId}
		>
			{face}
			<div className="rn-staff__words">{children}</div>
			{buttons ? <div className="rn-staff__buttons">{buttons}</div> : null}
		</li>
	);
}

/** The facts of a row on one line, the ones that are known. */
export function Facts({
	children,
	facts,
}: Readonly<{
	/** A tag after the facts. */
	children?: ReactNode;
	facts: readonly (string | null | undefined)[];
}>) {
	return (
		<p className="rn-staff__facts">
			<span>{facts.filter(Boolean).join(" · ")}</span>
			{children}
		</p>
	);
}

/** A list with nothing in it, said in the middle of its panel. */
export function Empty({ children }: Readonly<{ children: ReactNode }>) {
	return <p className="rn-staff__empty">{children}</p>;
}

/** A Steam picture; the site's own mark stands in when there is none. */
export function StaffFace({ image }: Readonly<{ image: string | null }>) {
	return image ? (
		// biome-ignore lint/performance/noImgElement: Steam avatars come from Steam's own host
		<img alt="" className="rn-staff__face" height={44} src={image} width={44} />
	) : (
		<span aria-hidden="true" className="rn-staff__face">
			<RosetteMark />
		</span>
	);
}
