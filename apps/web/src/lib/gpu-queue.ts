// Asking the graphics card how far it is, without waiting for it. The page
// hands its drawing over and goes on; the card may be seconds behind on a slow
// phone. Reading a picture back, or dropping a 3D context, makes the page wait
// until the card has done everything asked of it, and no tap is answered
// meanwhile. So both are left until the card says it is finished.

/** How often the card is asked about a context that is on its way out. */
const CHECK_MS = 100;
/** Most contexts waiting to go at once. The browser keeps about 16 and then
 * drops the oldest, which can be a scene still on screen. */
const MOST_WAITING = 4;

/** Marks the drawing so far on the graphics card. The answer asks, without
 * waiting, whether the card is past it. */
export function markDrawing(gl: WebGL2RenderingContext): () => boolean {
	const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	gl.flush();
	return () => {
		// No mark on a lost context: nothing to wait for.
		if (!fence) {
			return true;
		}
		if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
			return false;
		}
		gl.deleteSync(fence);
		return true;
	};
}

type Context = WebGLRenderingContext | WebGL2RenderingContext;

function lose(gl: Context) {
	if (!gl.isContextLost()) {
		gl.getExtension("WEBGL_lose_context")?.loseContext();
	}
}

/** Contexts on their way out; `later` runs the next check. */
export function contextsLeaving(
	later: (check: () => void) => void
): (gl: Context) => void {
	let waiting: { finished: () => boolean; gl: Context }[] = [];
	let asked = false;
	const askLater = () => {
		if (!asked && waiting.length > 0) {
			asked = true;
			later(check);
		}
	};
	function check() {
		asked = false;
		waiting = waiting.filter(({ finished, gl }) => {
			if (gl.isContextLost()) {
				return false;
			}
			if (!finished()) {
				return true;
			}
			lose(gl);
			return false;
		});
		askLater();
	}
	return (gl) => {
		if (gl.isContextLost()) {
			return;
		}
		// WebGL 1 cannot ask the card.
		if (!("fenceSync" in gl)) {
			lose(gl);
			return;
		}
		waiting.push({ finished: markDrawing(gl), gl });
		if (waiting.length > MOST_WAITING) {
			const oldest = waiting.shift();
			if (oldest) {
				lose(oldest.gl);
			}
		}
		askLater();
	};
}

/** Hands a scene's WebGL context back to the browser as soon as the card is
 * done with it. The scene must be off the page: nothing draws there again. */
export const letContextGo = contextsLeaving((check) => {
	setTimeout(check, CHECK_MS);
});
