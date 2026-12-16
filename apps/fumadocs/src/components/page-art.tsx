"use client";

// A page's top picture and its infobox picture. A client component on
// purpose: React turns every <img> a server component draws into a preload
// hint in the page's data, so prefetching the manual's links made each page
// download the pictures of pages nobody had opened. Drawn here, a picture is
// still preloaded by its own page's HTML, and by no other page.

import type { ComponentProps } from "react";

export function PageArt({ alt = "", ...props }: ComponentProps<"img">) {
	return (
		// biome-ignore lint/performance/noImgElement: TF2 art served by renown.tf, sized in CSS
		<img alt={alt} decoding="async" {...props} />
	);
}
