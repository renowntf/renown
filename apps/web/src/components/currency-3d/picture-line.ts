// The order in which the live icons' pictures are drawn and copied. A copy
// taken right after its drawing makes the page wait for the graphics card,
// seconds long on a slow phone. So a picture is drawn, and copied in a later
// frame, once the card says it is finished; the next one is drawn after that.

export interface PictureLine<P> {
	/** Forgets every picture: the ones drawn and the ones still to come. */
	clear: () => void;
	/** One frame's work. `next` answers the pictures to draw now, and is asked
	 * only when none is left from before. */
	step: (next: () => P[]) => void;
}

export function pictureLine<P>({
	copy,
	draw,
	mark,
}: {
	copy: (picture: P) => void;
	draw: (picture: P) => void;
	/** Marks what was just drawn; the answer tells whether it is finished. */
	mark: () => () => boolean;
}): PictureLine<P> {
	let waiting: P[] = [];
	let drawn: { finished: () => boolean; picture: P } | null = null;
	return {
		clear() {
			waiting = [];
			drawn = null;
		},
		step(next) {
			if (drawn) {
				if (!drawn.finished()) {
					return;
				}
				const { picture } = drawn;
				drawn = null;
				copy(picture);
			}
			if (waiting.length === 0) {
				waiting = next();
			}
			const picture = waiting.shift();
			if (picture !== undefined) {
				draw(picture);
				drawn = { finished: mark(), picture };
			}
		},
	};
}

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
