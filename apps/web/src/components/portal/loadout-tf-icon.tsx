"use client";

import Image from "next/image";
import { useState } from "react";

/** A backpack or upgrade icon that swaps to a fallback (or hides) if it
 * fails to load: not every TF2 icon is converted yet. */
export function TfIcon({
	fallback,
	size,
	src,
}: {
	fallback?: string;
	size: number;
	src: string | undefined;
}) {
	const [failed, setFailed] = useState<string[]>([]);
	const url = [src, fallback].find((entry) => entry && !failed.includes(entry));
	if (!url) {
		return null;
	}
	return (
		<Image
			alt=""
			height={size}
			onError={() => setFailed((list) => [...list, url])}
			src={url}
			unoptimized
			width={size}
		/>
	);
}
