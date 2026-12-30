"use client";

// The ID card in the hand (#289): it leans toward the mouse, or follows the
// phone as it turns, and the light on the metal moves with it. The hook only
// writes --idc-x and --idc-y (0 to 1, where the light falls) on the stage;
// styles/id-card.css turns them into the lean and the shine. With reduced
// motion or low performance mode nothing is written and the card lies still.

import { type RefObject, useEffect } from "react";

import { useReducedMotion } from "../cosmetics/use-motion";

/** Degrees a phone turns from how it was held to reach the full lean. */
const TURN_RANGE = 28;

type OrientationEvent = typeof DeviceOrientationEvent & {
	/** iOS asks the player first, and only from a tap. */
	requestPermission?: () => Promise<"denied" | "granted">;
};

const within = (value: number) => Math.min(1, Math.max(0, value));

/** Follows the phone's motion sensor; answers how to stop. */
function followPhone(
	stage: HTMLElement,
	aim: (x: number, y: number) => void
): () => void {
	const Sensor = window.DeviceOrientationEvent as OrientationEvent | undefined;
	if (!(Sensor && window.matchMedia("(pointer: coarse)").matches)) {
		return () => undefined;
	}
	let held: { beta: number; gamma: number } | null = null;
	let stopped = false;
	const onTurn = ({ beta, gamma }: DeviceOrientationEvent) => {
		if (beta === null || gamma === null) {
			return;
		}
		// How the phone is held at the start is flat.
		held ??= { beta, gamma };
		aim(
			0.5 + (gamma - held.gamma) / (TURN_RANGE * 2),
			0.5 + (beta - held.beta) / (TURN_RANGE * 2)
		);
	};
	const listen = () => {
		if (!stopped) {
			window.addEventListener("deviceorientation", onTurn);
		}
	};
	const ask = () => {
		Sensor.requestPermission?.()
			.then((answer) => {
				if (answer === "granted") {
					listen();
				}
			})
			.catch(() => {
				// Not allowed: the card lies still.
			});
	};
	if (Sensor.requestPermission) {
		stage.addEventListener("click", ask, { once: true });
	} else {
		listen();
	}
	return () => {
		stopped = true;
		stage.removeEventListener("click", ask);
		window.removeEventListener("deviceorientation", onTurn);
	};
}

export function useIdCardTilt(ref: RefObject<HTMLElement | null>): void {
	const still = useReducedMotion();
	useEffect(() => {
		const stage = ref.current;
		if (!stage || still) {
			return;
		}
		let frame = 0;
		const aim = (x: number, y: number) => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				stage.dataset.held = "";
				stage.style.setProperty("--idc-x", within(x).toFixed(3));
				stage.style.setProperty("--idc-y", within(y).toFixed(3));
			});
		};
		const rest = () => {
			cancelAnimationFrame(frame);
			delete stage.dataset.held;
			stage.style.removeProperty("--idc-x");
			stage.style.removeProperty("--idc-y");
		};
		const onMove = (event: PointerEvent) => {
			const box = stage.getBoundingClientRect();
			if (event.pointerType !== "touch" && box.width > 0) {
				aim(
					(event.clientX - box.left) / box.width,
					(event.clientY - box.top) / box.height
				);
			}
		};
		const onLeave = (event: PointerEvent) => {
			if (event.pointerType !== "touch") {
				rest();
			}
		};
		stage.addEventListener("pointermove", onMove);
		stage.addEventListener("pointerleave", onLeave);
		const stopPhone = followPhone(stage, aim);
		return () => {
			stage.removeEventListener("pointermove", onMove);
			stage.removeEventListener("pointerleave", onLeave);
			stopPhone();
			rest();
		};
	}, [ref, still]);
}
