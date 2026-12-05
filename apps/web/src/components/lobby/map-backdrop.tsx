"use client";

// The live map behind the lobby (map-scene.ts) for the "Mission Site"
// background: the map of the mission on the order sheet, in 3D. The map's
// photograph stays underneath until the first frame is drawn, and stays for
// good when WebGL is missing, the visitor saves data, or the map has no 3D
// version yet (MAP_SCENES).

import { useEffect, useRef, useState } from "react";

import { hasWebGL } from "../portal/merc-stage-kit";
import { MERC_HEIGHT, STAGE_MARGIN } from "../squad/lineup-stage";
import { type MapScene, startMapScene } from "./map-scene";

/** Maps converted by tools/map3d, in public/assets/maps/3d: the stock maps
 * the missions use (MvM, then the advanced missions on PvP maps), then the
 * Workshop maps (tools/workshop-sources.json). */
export const MAP_SCENES: ReadonlySet<string> = new Set([
	"cp_badlands",
	"cp_foundry",
	"ctf_2fort",
	"koth_viaduct",
	"pl_upward",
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

function savesData(): boolean {
	const { connection } = navigator as { connection?: { saveData?: boolean } };
	return Boolean(connection?.saveData);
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

export function MapBackdrop({
	mapId: missionMap,
	missionId,
}: {
	mapId: string | undefined;
	missionId: string | undefined;
}) {
	const mapId = useDevMap() ?? missionMap;
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [state, setState] = useState<"off" | "loading" | "on" | "failed">(
		"off"
	);
	const live = Boolean(mapId && MAP_SCENES.has(mapId));

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!(live && canvas && mapId) || savesData() || !hasWebGL()) {
			setState("off");
			return;
		}
		setState("loading");
		let scene: MapScene | null = null;
		let cancelled = false;
		startMapScene(canvas, {
			cancelled: () => cancelled,
			firstShot: shotOf(missionId ?? mapId),
			lightUrl: `/assets/maps/3d/${mapId}-light.webp`,
			onFade: (visible) => {
				canvas.dataset.visible = String(visible);
				setState("on");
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
		return () => {
			cancelled = true;
			scene?.dispose();
		};
	}, [live, mapId, missionId]);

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
			ref={canvasRef}
		/>
	);
}
