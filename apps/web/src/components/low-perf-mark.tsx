"use client";

// Mounted once, in the layout: keeps the low performance mark on <html>
// (low-perf.css) in step with the mode as it changes. The top of the page
// set it first (lib/low-perf/boot-script.ts).

import { useEffect } from "react";

import { lowPerfOn, markDocument, useLowPerf } from "@/lib/low-perf/store";

import "../styles/low-perf.css";

export function LowPerfMark() {
	const { on } = useLowPerf();
	useEffect(() => {
		// While hydrating, `on` is still the server's "off": the live mode
		// decides, so the mark the top of the page set does not blink off.
		markDocument(on || lowPerfOn());
	}, [on]);
	return null;
}
