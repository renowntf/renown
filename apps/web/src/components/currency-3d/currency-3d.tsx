"use client";

// A live 3D currency icon: the Australium bar in polished gold, turning
// slowly with a light sweeping across it. It starts as the still picture of
// the same bar (styles/currency-3d.css) and the live one takes over once its
// first frame is drawn, so the spot is never empty, and stays the still
// where WebGL is missing. Size it with width; the height follows.
//
// Use it where a bar leads its panel (a balance, a reward). Small bars in
// lists use the still alone (TfBar in tf-backpack-art.tsx), so a page never
// runs dozens of live icons.

import "../../styles/currency-3d.css";

import { useEffect, useRef } from "react";

import { watchIcon } from "./shared-renderer";

export function Currency3D({
	className,
	kind = "bar",
}: {
	className?: string;
	/** The currency. Australium bars are Renown's one currency. */
	kind?: "bar";
}) {
	const box = useRef<HTMLSpanElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const target = canvas.current;
		if (!target) {
			return;
		}
		return watchIcon(target, () => {
			box.current?.setAttribute("data-live", "");
		});
	}, []);
	return (
		<span
			aria-hidden="true"
			className={`c3d${className ? ` ${className}` : ""}`}
			data-kind={kind}
			ref={box}
		>
			<canvas ref={canvas} />
		</span>
	);
}
