// A robot's head as the site shows it everywhere: the still of its own 3D
// head (robot-head-stills.ts in game-data) with TF2's wave bar icon of that
// robot as a badge at its bottom right. Variants of a class can share a head
// (a Demoknight and a Demoman), and the icon tells them apart, as the wave
// bar does. The badge stands on the wave bar's plate for the robot's kind.
// Hover shows the robot's name, and a screen reader reads it.
// Styles: styles/robots/head.css.

import type { MvmRobotKind } from "@renown/game-data";
import type { CSSProperties } from "react";

import "../styles/robots/head.css";

export function RobotHead({
	badge,
	className,
	kind = "robot",
	loading = "lazy",
	name,
	size,
	src,
	title = name,
}: {
	/** TF2's wave bar icon of the robot (robotHeadBadge), or null when the
	 * picture is that icon already. */
	badge: string | null;
	className?: string;
	/** Colours the badge's plate: BLU for robots, red for giants and bosses,
	 * grey for support and the Tank. */
	kind?: MvmRobotKind;
	loading?: "eager" | "lazy";
	/** The robot's name: its accessible name, and its tooltip. */
	name: string;
	/** The head's width and height in CSS pixels, for the layout. */
	size: number;
	src: string;
	/** A longer tooltip than the name, when the place has one. */
	title?: string;
}) {
	return (
		<span
			aria-label={name}
			className={className ? `rhd ${className}` : "rhd"}
			data-kind={kind}
			role="img"
			style={{ "--rhd-size": `${size}px` } as CSSProperties}
			title={title}
		>
			{/* biome-ignore lint/performance/noImgElement: small local picture */}
			<img
				alt=""
				className="rhd__head"
				decoding="async"
				draggable={false}
				height={size}
				loading={loading}
				src={src}
				width={size}
			/>
			{badge ? (
				// biome-ignore lint/performance/noImgElement: small local icon
				<img
					alt=""
					className="rhd__badge"
					decoding="async"
					draggable={false}
					height={32}
					loading={loading}
					src={badge}
					width={32}
				/>
			) : null}
		</span>
	);
}
