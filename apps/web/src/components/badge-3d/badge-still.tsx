"use client";

// The still of a showcase item's 3D model (#263), for lists and small spots.
// Apart from the live model (badge-model-3d.tsx), so a page that only shows a
// small medal does not load the code that draws one in 3D.

import "../../styles/badge-model.css";

import { type ReactNode, useState } from "react";

import { badgeStillFile } from "./badge-models";

/** The still of a model, for lists and small spots. */
export function BadgeStill({
	className,
	fallback,
	height,
	label,
	name,
	size,
}: {
	/** The painted art's class, so the still sits in the same box. */
	className?: string;
	fallback: ReactNode;
	/** For art that is taller than wide; the still stays centred. */
	height?: number;
	label?: string;
	name: string;
	size: number;
}) {
	const [broken, setBroken] = useState(false);
	if (broken) {
		return fallback;
	}
	return (
		// biome-ignore lint/performance/noImgElement: a small local still
		<img
			alt={label ?? ""}
			className={className ? `bm-still ${className}` : "bm-still"}
			draggable={false}
			height={height ?? size}
			loading="lazy"
			onError={() => setBroken(true)}
			src={badgeStillFile(name)}
			width={size}
		/>
	);
}
