import { expect, test } from "bun:test";

import { fitCanvas } from "./fit-canvas";

/** A canvas shown at this size, and the sizes three.js was told. */
function stage(clientWidth: number, clientHeight: number, ratio = 1.5) {
	const canvas = { clientHeight, clientWidth, height: 150, width: 300 };
	const told: [number, number][] = [];
	const renderer = {
		domElement: canvas as HTMLCanvasElement,
		getPixelRatio: () => ratio,
		setSize: (width: number, height: number) => {
			told.push([width, height]);
			canvas.width = Math.floor(width * ratio);
			canvas.height = Math.floor(height * ratio);
		},
	};
	return { canvas, renderer, told };
}

test("the canvas is made once for a size, and again when it changes", () => {
	const { canvas, renderer, told } = stage(391, 433);
	expect(fitCanvas(renderer)).toBe(true);
	expect(fitCanvas(renderer)).toBe(true);
	expect(told).toEqual([[391, 433]]);
	Object.assign(canvas, { clientWidth: 820 });
	expect(fitCanvas(renderer)).toBe(true);
	expect(told).toEqual([
		[391, 433],
		[820, 433],
	]);
});

test("a canvas with no room is left as it is", () => {
	const { renderer, told } = stage(0, 433);
	expect(fitCanvas(renderer)).toBe(false);
	expect(told).toEqual([]);
});
