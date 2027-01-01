import type * as Three from "three";

/** The parts of a renderer that fitting its canvas works with. */
type Sized = Pick<
	Three.WebGLRenderer,
	"domElement" | "getPixelRatio" | "setSize"
>;

/** Gives a 3D canvas as many pixels as the page shows it at; false while it
 * takes no room. Only when that changed: for every size it is told, the same
 * one too, the browser makes the canvas again, and the page stands still
 * until the device has done all the drawing it was given. */
export function fitCanvas(renderer: Sized): boolean {
	const canvas = renderer.domElement;
	const { clientWidth, clientHeight } = canvas;
	if (!(clientWidth && clientHeight)) {
		return false;
	}
	const ratio = renderer.getPixelRatio();
	if (
		canvas.width !== Math.floor(clientWidth * ratio) ||
		canvas.height !== Math.floor(clientHeight * ratio)
	) {
		renderer.setSize(clientWidth, clientHeight, false);
	}
	return true;
}
