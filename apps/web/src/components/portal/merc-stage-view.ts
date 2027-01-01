// Zoom and pan on the loadout stage, like TF2's own preview (#211): the
// wheel and a right drag zoom, a middle drag pans, a double click resets.
// On a phone two fingers pinch to zoom and move together to pan. The left
// drag still turns the merc (merc-stage-turn). Limits keep him in view, and
// the right click menu stays the browser's everywhere off the stage.

/** How far in and where: pan is in heights of the view at zoom 1. */
export interface View {
	panX: number;
	panY: number;
	zoom: number;
}

export const HOME: View = { panX: 0, panY: 0, zoom: 1 };
export const ZOOM_MAX = 3.2;

/** How far he may slide at a zoom: a little at 1, until his edge nears the
 * middle when close in. */
export function panLimit(zoom: number): number {
	return 0.42 * (1 - 1 / zoom) + 0.06;
}

export function clampView({ panX, panY, zoom }: View): View {
	const z = Math.min(ZOOM_MAX, Math.max(1, zoom));
	const limit = panLimit(z);
	const clamp = (value: number) => Math.min(limit, Math.max(-limit, value));
	return { panX: clamp(panX), panY: clamp(panY), zoom: z };
}

/** Zooms by a factor, over 1 in. */
export function zoomBy(view: View, factor: number): View {
	return clampView({ ...view, zoom: view.zoom * factor });
}

/** Slides the view so the merc follows a drag of dx, dy pixels on a stage
 * tall pixels high. */
export function panBy(view: View, dx: number, dy: number, tall: number): View {
	const scale = 1 / (Math.max(1, tall) * view.zoom);
	return clampView({
		...view,
		panX: view.panX - dx * scale,
		panY: view.panY + dy * scale,
	});
}

export interface ViewControl {
	/** True while a zoom, pan or pinch holds the stage. */
	busy: () => boolean;
	dispose: () => void;
	/** True while a gesture holds the stage or the view still eases. */
	moving: () => boolean;
	/** Eases toward where the gestures asked; answers the view to draw. */
	step: (delta: number) => View;
}

/** Too close to tell apart on the screen. */
function near(a: View, b: View): boolean {
	return (
		Math.abs(a.panX - b.panX) < 0.0005 &&
		Math.abs(a.panY - b.panY) < 0.0005 &&
		Math.abs(a.zoom - b.zoom) < 0.0005
	);
}

type Mode = "none" | "zoom" | "pan" | "pinch";

export function createViewControl(
	canvas: HTMLCanvasElement,
	reducedMotion: boolean
): ViewControl {
	let target = HOME;
	let now = HOME;
	let mode: Mode = "none";
	const points = new Map<number, { x: number; y: number }>();
	let last = { x: 0, y: 0 };
	let spread = 0;

	const setTarget = (next: View) => {
		target = next;
		// Zoomed in, a finger drag moves him rather than the page.
		canvas.toggleAttribute("data-zoomed", next.zoom > 1.01);
	};
	const pair = () => {
		const [a, b] = [...points.values()];
		if (!(a && b)) {
			return null;
		}
		return {
			mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
			spread: Math.hypot(a.x - b.x, a.y - b.y),
		};
	};

	const onDown = (event: PointerEvent) => {
		points.set(event.pointerId, { x: event.clientX, y: event.clientY });
		if (event.pointerType === "touch" && points.size === 2) {
			const both = pair();
			if (both) {
				mode = "pinch";
				last = both.mid;
				spread = both.spread;
			}
			return;
		}
		if (event.button === 2 || event.button === 1) {
			// A middle press would start the browser's autoscroll.
			event.preventDefault();
			mode = event.button === 2 ? "zoom" : "pan";
			last = { x: event.clientX, y: event.clientY };
			canvas.setPointerCapture(event.pointerId);
		}
	};
	const onMove = (event: PointerEvent) => {
		if (!points.has(event.pointerId)) {
			return;
		}
		points.set(event.pointerId, { x: event.clientX, y: event.clientY });
		const tall = canvas.clientHeight;
		if (mode === "pinch") {
			const both = pair();
			if (!both) {
				return;
			}
			let next = target;
			if (spread > 0 && both.spread > 0) {
				next = zoomBy(next, both.spread / spread);
			}
			next = panBy(next, both.mid.x - last.x, both.mid.y - last.y, tall);
			setTarget(next);
			last = both.mid;
			spread = both.spread;
			return;
		}
		const dx = event.clientX - last.x;
		const dy = event.clientY - last.y;
		last = { x: event.clientX, y: event.clientY };
		if (mode === "zoom") {
			// Drag up to come closer, down to step back.
			setTarget(zoomBy(target, Math.exp(-dy * 0.008)));
		} else if (mode === "pan") {
			setTarget(panBy(target, dx, dy, tall));
		}
	};
	const onUp = (event: PointerEvent) => {
		points.delete(event.pointerId);
		if (mode === "pinch" ? points.size < 2 : points.size === 0) {
			mode = "none";
		}
	};
	const onWheel = (event: WheelEvent) => {
		event.preventDefault();
		const lines = event.deltaMode === 1 ? 16 : 1;
		setTarget(zoomBy(target, Math.exp(-event.deltaY * lines * 0.0015)));
	};
	const onMenu = (event: Event) => event.preventDefault();
	const onMouseDown = (event: MouseEvent) => {
		if (event.button === 1) {
			event.preventDefault();
		}
	};
	const onReset = () => setTarget(HOME);

	canvas.addEventListener("pointerdown", onDown);
	canvas.addEventListener("pointermove", onMove);
	canvas.addEventListener("pointerup", onUp);
	canvas.addEventListener("pointercancel", onUp);
	canvas.addEventListener("wheel", onWheel, { passive: false });
	canvas.addEventListener("contextmenu", onMenu);
	canvas.addEventListener("mousedown", onMouseDown);
	canvas.addEventListener("dblclick", onReset);

	return {
		busy: () => mode !== "none",
		dispose() {
			canvas.removeEventListener("pointerdown", onDown);
			canvas.removeEventListener("pointermove", onMove);
			canvas.removeEventListener("pointerup", onUp);
			canvas.removeEventListener("pointercancel", onUp);
			canvas.removeEventListener("wheel", onWheel);
			canvas.removeEventListener("contextmenu", onMenu);
			canvas.removeEventListener("mousedown", onMouseDown);
			canvas.removeEventListener("dblclick", onReset);
		},
		moving: () => mode !== "none" || !near(now, target),
		step(delta) {
			if (reducedMotion) {
				now = target;
				return now;
			}
			const ease = 1 - Math.exp(-delta * 14);
			now = {
				panX: now.panX + (target.panX - now.panX) * ease,
				panY: now.panY + (target.panY - now.panY) * ease,
				zoom: now.zoom + (target.zoom - now.zoom) * ease,
			};
			return now;
		},
	};
}
