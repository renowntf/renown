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
	const [loaded, setLoaded] = useState<string | null>(null);
	const url = [src, fallback].find((entry) => entry && !failed.includes(entry));
	if (!url) {
		return null;
	}
	return (
		<Image
			alt=""
			// A weapon's box shows a quiet shape until this says the picture is
			// in (loadout/item-boxes.css).
			data-in={loaded === url}
			height={size}
			onError={() => setFailed((list) => [...list, url])}
			onLoad={() => setLoaded(url)}
			src={url}
			unoptimized
			width={size}
		/>
	);
}
