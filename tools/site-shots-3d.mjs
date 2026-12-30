// The "lose-3d" option of site-shots.mjs: what a merc sees when the graphics
// card takes the 3D canvases of a page back. That happens on a phone or a weak
// PC that runs out of graphics memory, after a driver restart, and where a page
// has more 3D canvases than the browser allows. Each function runs in the page.

/** Before the page's own code: notes every WebGL context it makes, also those
 * of canvases that are never in the page (currency-3d/shared-renderer.ts). */
export function note3d() {
	const made = [];
	window.__made3d = made;
	const plain = HTMLCanvasElement.prototype.getContext;
	HTMLCanvasElement.prototype.getContext = function getContext(kind, ...rest) {
		const context = plain.call(this, kind, ...rest);
		if (context && String(kind).startsWith("webgl") && !made.includes(context)) {
			made.push(context);
		}
		return context;
	};
}

/** Takes every live context back; answers the canvases, by class and size. */
export function lose3d() {
	window.__lost3d = [];
	const names = [];
	for (const context of window.__made3d ?? []) {
		const handle = context.isContextLost() ? null : context.getExtension("WEBGL_lose_context");
		if (handle) {
			const { className, clientHeight, clientWidth, parentElement } = context.canvas;
			names.push(`${className || parentElement?.className || "not in the page"} ${clientWidth}x${clientHeight}`);
			window.__lost3d.push(handle);
			handle.loseContext();
		}
	}
	return names;
}

/** Gives them back, where the page asked for it; answers how many it tried. */
export function giveBack3d() {
	for (const handle of window.__lost3d ?? []) {
		handle.restoreContext();
	}
	return window.__lost3d?.length ?? 0;
}