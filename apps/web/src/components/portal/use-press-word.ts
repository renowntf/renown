"use client";

// "Tap" on a touch screen, "click" with a mouse or trackpad. It goes by the
// pointer, not the screen width: it starts from the main pointer the device
// reports, then follows the last one used, so a touch laptop says "tap" once
// the screen is touched and "click" again after the trackpad.

import { useEffect, useState } from "react";

export type PressWord = "click" | "tap";

export function usePressWord(): PressWord {
	const [word, setWord] = useState<PressWord>("click");
	useEffect(() => {
		if (window.matchMedia?.("(pointer: coarse)").matches) {
			setWord("tap");
		}
		function onPointer(event: PointerEvent) {
			setWord(event.pointerType === "touch" ? "tap" : "click");
		}
		window.addEventListener("pointerdown", onPointer, { passive: true });
		return () => window.removeEventListener("pointerdown", onPointer);
	}, []);
	return word;
}
