// Turning the merc on the card: drag to turn it (it coasts on when let go),
// click to spin it once round. Only the main button turns him; the loadout
// stage's other gestures (merc-stage-view) hold him still while they run.

export interface TurnControl {
	/** Stops listening to the canvas. */
	dispose: () => void;
	/** True while a hand turns him, or he still turns from it. */
	moving: () => boolean;
	/** One full turn, unless the click ended a drag or motion is reduced. */
	spin: () => void;
	/** Moves the turn on by delta seconds; answers the yaw to draw. */
	step: (delta: number) => number;
}

/** A coast this slow, in radians a picture, is over to the eye. */
const STILL = 0.0005;

export function createTurnControl(
	canvas: HTMLCanvasElement,
	restYaw: number,
	reducedMotion: boolean,
	held: () => boolean = () => false
): TurnControl {
	let yaw = restYaw;
	let velocity = 0;
	let spinLeft = 0;
	let dragging = false;
	let lastX = 0;
	let moved = 0;

	const onDown = (event: PointerEvent) => {
		if (event.button !== 0 || !event.isPrimary) {
			return;
		}
		dragging = true;
		moved = 0;
		lastX = event.clientX;
		velocity = 0;
		spinLeft = 0;
		canvas.setPointerCapture(event.pointerId);
	};
	const onMove = (event: PointerEvent) => {
		if (!dragging) {
			return;
		}
		if (held()) {
			// A pinch or a pan took over: he stays where he is.
			lastX = event.clientX;
			velocity = 0;
			moved += 4;
			return;
		}
		const dx = event.clientX - lastX;
		lastX = event.clientX;
		moved += Math.abs(dx);
		velocity = dx * 0.012;
		yaw += velocity;
	};
	const onUp = () => {
		dragging = false;
	};
	canvas.addEventListener("pointerdown", onDown);
	canvas.addEventListener("pointermove", onMove);
	canvas.addEventListener("pointerup", onUp);
	canvas.addEventListener("pointercancel", onUp);

	return {
		dispose() {
			canvas.removeEventListener("pointerdown", onDown);
			canvas.removeEventListener("pointermove", onMove);
			canvas.removeEventListener("pointerup", onUp);
			canvas.removeEventListener("pointercancel", onUp);
		},
		moving: () => dragging || spinLeft > 0 || Math.abs(velocity) > STILL,
		spin() {
			if (moved < 4 && !reducedMotion) {
				spinLeft = Math.PI * 2;
			}
		},
		step(delta) {
			if (!dragging) {
				if (spinLeft > 0) {
					const step = Math.min(
						spinLeft,
						delta * 9 * Math.max(0.25, spinLeft / Math.PI)
					);
					yaw += step;
					spinLeft -= step;
				} else {
					yaw += velocity;
					velocity *= 0.92;
				}
			}
			return yaw;
		},
	};
}
