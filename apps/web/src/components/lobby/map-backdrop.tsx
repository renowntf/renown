"use client";

// The live map behind the lobby (map-scene.ts) for the "Mission Site"
// background: the map of the mission on the order sheet, in 3D. The map's
// photograph stays underneath until the first frame is drawn, and stays for
// good on a phone, in low performance mode (lib/low-perf: a weak device, or
// the player's choice), when WebGL is missing, the visitor asks for less
// motion, or the map has no 3D version yet
// (MAP_SCENES). The scene waits for the page to load, the photograph to be
// drawn and the browser to be idle, so it never holds up the first view. When
// the browser takes the 3D canvas back, the photograph shows again
// (lib/lost-3d.ts).

import { useEffect, useRef, useState } from "react";

import { useWatch3d } from "@/lib/lost-3d";
import { watchFrameRate } from "@/lib/low-perf/frame-watch";
import { useLowPerf } from "@/lib/low-perf/store";

import { hasWebGL, lowPowerDevice } from "../portal/merc-stage-kit";
import { MERC_HEIGHT, STAGE_MARGIN } from "../squad/lineup-stage-sizes";
import type { MapScene } from "./map-scene";

/** The maps the lobby draws in 3D, converted by tools/map3d into
 * public/assets/maps/3d: the stock MvM maps, then the Workshop maps
 * (tools/workshop-sources.json). Each has squad spots fixed by hand and
 * checked against the map (lobby-spots-geometry.test.ts). */
export const MAP_SCENES: ReadonlySet<string> = new Set([
	"mvm_bigrock",
	"mvm_coaltown",
	"mvm_decoy",
	"mvm_ghost_town",
	"mvm_mannhattan",
	"mvm_mannworks",
	"mvm_rottenburg",
	"mvm_area_52_rc4",
	"mvm_badwater_final",
	"mvm_coastrock_rc3",
	"mvm_downtown_final4b",
	"mvm_giza_b7",
	"mvm_intersection",
	"mvm_isolation_rc3",
	"mvm_meltdown_rc7",
	"mvm_metro_rc4",
	"mvm_newnormandy",
	"mvm_sequoia_rc8",
	"mvm_spacepost_rc1b",
	"mvm_underground_rc4",
	"mvm_underworld_rc3",
	"mvm_waterfront_rc4",
	"mvm_yucatan_rc4",
]);

/** The advanced missions on stock PvP maps stand the squad on the stock MvM
 * map that looks most like theirs, so every lobby is an MvM floor with
 * tested spots. The mission's card, name and order sheet keep its own map. */
export const LOBBY_STAND_INS: Readonly<Record<string, string>> = {
	cp_badlands: "mvm_bigrock",
	cp_foundry: "mvm_mannworks",
	ctf_2fort: "mvm_decoy",
	koth_viaduct: "mvm_rottenburg",
	pl_upward: "mvm_coaltown",
};

/** The map drawn behind the lobby for a mission's map: the map itself, its
 * stand-in, or null when neither has a 3D version (it keeps its photo). */
export function lobbySceneOf(mapId: string | null | undefined): string | null {
	if (!mapId) {
		return null;
	}
	const map = Object.hasOwn(LOBBY_STAND_INS, mapId)
		? (LOBBY_STAND_INS[mapId] as string)
		: mapId;
	return MAP_SCENES.has(map) ? map : null;
}

/** True where the photograph stays for good: a phone (the width phone.css
 * lays the lobby out for), low performance mode (lowPowerDevice) or a
 * visitor who asks for less motion. */
function keepsPhoto(): boolean {
	return (
		lowPowerDevice() ||
		window.matchMedia("(max-width: 760px), (prefers-reduced-motion: reduce)")
			.matches
	);
}

/** Starts the scene (map-scene.ts), its code fetched only here: a phone keeps
 * the photograph and never needs it. */
const startMapScene: typeof import("./map-scene").startMapScene = async (
	...args
) => (await import("./map-scene")).startMapScene(...args);

/** Calls `go` once the page has loaded, the photograph under the canvas has
 * been drawn and the browser has a quiet moment. The returned function stops
 * the wait. */
function whenSettled(canvas: HTMLCanvasElement, go: () => void): () => void {
	let stopped = false;
	let idle: number | undefined;
	let timer: number | undefined;
	const steps: (() => void)[] = [];
	const listen = (target: EventTarget, type: string, next: () => void) => {
		target.addEventListener(type, next, { once: true });
		steps.push(() => target.removeEventListener(type, next));
	};
	const onIdle = () => {
		if (stopped) {
			return;
		}
		if (typeof window.requestIdleCallback === "function") {
			idle = window.requestIdleCallback(go, { timeout: 4000 });
		} else {
			timer = window.setTimeout(go, 1200);
		}
	};
	const afterPhoto = () => {
		const photo = canvas.parentElement?.querySelector("img");
		if (!photo || photo.complete) {
			onIdle();
			return;
		}
		listen(photo, "load", onIdle);
		listen(photo, "error", onIdle);
	};
	if (document.readyState === "complete") {
		afterPhoto();
	} else {
		listen(window, "load", afterPhoto);
	}
	return () => {
		stopped = true;
		for (const step of steps) {
			step();
		}
		if (idle !== undefined) {
			window.cancelIdleCallback(idle);
		}
		window.clearTimeout(timer);
	};
}

/** A small stable number from a mission id, so each mission opens on its
 * own shot of the map. */
function shotOf(seed: string): number {
	let hash = 0;
	for (const char of seed) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 2_147_483_647;
	}
	return Math.abs(hash);
}

/** Where the squad stands on the map's canvas, for the camera to put the
 * map's floor under their feet: the feet line and a front merc's height,
 * as fractions of the canvas height. The squad stage writes its sizes on
 * itself (squad-lineup.tsx); the front merc is a column's MERC_HEIGHT,
 * times --sq-hero in the lobby. */
function stageOf(
	canvas: HTMLCanvasElement
): { feet: number; merc: number } | null {
	const stage = canvas
		.closest(".lb")
		?.querySelector<HTMLElement>(".lb-squad .sq__stage");
	const squad = stage?.querySelector(".sq__canvas");
	const box = canvas.getBoundingClientRect();
	if (!(stage && squad && box.height)) {
		return null;
	}
	const read = (name: string) =>
		Number.parseFloat(stage.style.getPropertyValue(name)) || 0;
	const room = squad.getBoundingClientRect();
	if (!room.height) {
		return null;
	}
	const columns = Math.max(1, read("--sq-n")) + 2 * STAGE_MARGIN;
	const unit = Math.min(
		room.width / columns,
		read("--sq-colmax") || Number.POSITIVE_INFINITY
	);
	const feet = room.bottom - read("--sq-band") - read("--sq-gap");
	return {
		feet: (feet - box.top) / box.height,
		merc: (unit * MERC_HEIGHT * (read("--sq-hero") || 1)) / box.height,
	};
}

/** In development only, `?lobbyMap=<map id>` shows that map whatever the
 * mission, to check maps that are not in today's rotation. */
function useDevMap(): string | null {
	const [devMap, setDevMap] = useState<string | null>(null);
	useEffect(() => {
		if (process.env.NODE_ENV !== "production") {
			setDevMap(new URLSearchParams(window.location.search).get("lobbyMap"));
		}
	}, []);
	return devMap;
}

/** In development only, `?lobbyShot=<n>` stands the squad on the map's
 * spot n (from 0, in lobby-spots.ts order) whatever the mission, to check
 * every spot of a map. */
function devShot(): number | null {
	if (process.env.NODE_ENV === "production") {
		return null;
	}
	const shot = new URLSearchParams(window.location.search).get("lobbyShot");
	return shot === null ? null : Number(shot) || 0;
}

export function MapBackdrop({
	mapId: missionMap,
	missionId,
}: {
	mapId: string | undefined;
	missionId: string | undefined;
}) {
	const mapId = lobbySceneOf(useDevMap() ?? missionMap);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [state, setState] = useState<"off" | "loading" | "on" | "failed">(
		"off"
	);
	const live = mapId !== null;
	const lowPerf = useLowPerf().on;
	const watch = useWatch3d();
	// Counts up when the scene is built again, on a canvas of its own.
	const [build, setBuild] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new build is a new canvas in canvasRef
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!(live && canvas && mapId) || lowPerf || keepsPhoto()) {
			setState("off");
			return;
		}
		let scene: MapScene | null = null;
		let cancelled = false;
		const unwatch = watch(
			canvas,
			() => {
				cancelled = true;
				scene?.dispose();
				scene = null;
				setState("failed");
			},
			() => setBuild((count) => count + 1)
		);
		const start = () => {
			if (cancelled) {
				return;
			}
			if (!hasWebGL()) {
				setState("off");
				return;
			}
			setState("loading");
			startMapScene(canvas, {
				cancelled: () => cancelled,
				firstShot: devShot() ?? shotOf(missionId ?? mapId),
				lightUrl: `/assets/maps/3d/${mapId}-light.webp`,
				onFade: (visible) => {
					if (cancelled) {
						return;
					}
					canvas.dataset.visible = String(visible);
					setState("on");
					if (visible) {
						watchFrameRate("map");
					}
				},
				propLightUrl: `/assets/maps/3d/${mapId}-props.bin`,
				stage: () => stageOf(canvas),
				url: `/assets/maps/3d/${mapId}.glb`,
			})
				.then((started) => {
					if (cancelled) {
						started.dispose();
					} else {
						scene = started;
					}
				})
				.catch(() => {
					if (!cancelled) {
						setState("failed");
					}
				});
		};
		const stopWaiting = whenSettled(canvas, start);
		return () => {
			cancelled = true;
			stopWaiting();
			unwatch();
			scene?.dispose();
		};
	}, [live, mapId, missionId, lowPerf, watch, build]);

	if (!live) {
		return null;
	}
	return (
		// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order
		<canvas
			aria-hidden="true"
			className="lb__map"
			data-state={state}
			data-testid="lobby-map-3d"
			key={build}
			ref={canvasRef}
		/>
	);
}
