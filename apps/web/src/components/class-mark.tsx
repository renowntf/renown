// A class, shown: the one mark for it on every screen. Its size picks the
// picture (class-mark-rules.ts), so no page chooses between icon and portrait.
// The portrait's shoulders run off the bottom edge: it stands on its own plate
// in the team's colour, or, with `seat="tile"`, on the bottom of the button
// or tile round it.

import Image from "next/image";

import { sentenceCase } from "@/lib/sentence-case";

import { type ClassTeam, classPicture } from "./class-mark-rules";

import "../styles/class-mark.css";

export function ClassMark({
	classId,
	className,
	named = false,
	seat = "plate",
	size,
	team = "red",
	title,
}: {
	classId: string;
	className?: string;
	/** The class's name already stands beside it, or in the button's label. */
	named?: boolean;
	seat?: "plate" | "tile";
	/** Its largest size on the page, in pixels. The place's own styles may
	 * draw it smaller on a phone. */
	size: number;
	/** The player's team; RED where it is not known. */
	team?: ClassTeam;
	title?: string;
}) {
	const picture = classPicture(classId, size, team);
	if (!picture) {
		return null;
	}
	return (
		<Image
			alt={named ? "" : sentenceCase(classId)}
			className={className ? `class-mark ${className}` : "class-mark"}
			data-kind={picture.kind}
			data-seat={picture.kind === "portrait" ? seat : undefined}
			data-team={team}
			height={size}
			src={picture.src}
			title={title}
			unoptimized
			width={size}
		/>
	);
}