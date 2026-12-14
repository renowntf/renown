// A line for the top of the page (layout.tsx): marks <html> for low
// performance mode before anything is drawn, so no heavy effect plays for a
// moment before the page's code takes over (store.ts then owns the mark).
// It reads the choice and the quick signals of detect.ts; the WebGL probe
// waits for store.ts.

import {
	FEW_CORES,
	LOW_MEMORY_GB,
	LOW_PERF_KEY,
	LOW_PERF_MARK,
	SLOW_FRAMES_KEY,
} from "./detect";

export function lowPerfBootScript(): string {
	const key = JSON.stringify(LOW_PERF_KEY);
	const slow = JSON.stringify(SLOW_FRAMES_KEY);
	const mark = JSON.stringify(LOW_PERF_MARK);
	return [
		"try{",
		`var s=localStorage,c=s.getItem(${key}),n=navigator,m=n.deviceMemory,k=n.hardwareConcurrency||0;`,
		`var on=c==="on"||(c!=="off"&&(s.getItem(${slow})==="1"||(typeof m==="number"&&m<=${LOW_MEMORY_GB})||(k>0&&k<=${FEW_CORES})||!!(n.connection&&n.connection.saveData)||matchMedia("(prefers-reduced-motion: reduce)").matches));`,
		`if(on)document.documentElement.setAttribute(${mark},"")`,
		"}catch(e){}",
	].join("");
}
