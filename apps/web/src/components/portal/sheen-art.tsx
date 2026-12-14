"use client";

// A killstreak sheen's art: its TF2 weapon in 3D with the sheen passing over
// it (sheen-stage.ts, sheen-weapons.ts). The inked drawing shows first, and stays on a device
// without 3D and in low performance mode (lib/low-perf).

import { type CSSProperties, useEffect, useRef, useState } from "react";

import { lowPerfOn, useLowPerf } from "@/lib/low-perf/store";

import { TEAM_BLU, TEAM_RED } from "./locker-view-items";
import { mountSheen } from "./sheen-stage";
import { sheenWeapon } from "./sheen-weapons";

const PLAIN_SHEEN = "#f2ac0a";

/** An inked shotgun: the sheen's art until the model has its first picture. */
function GunShape() {
	return (
		<svg aria-hidden="true" className="lk-art__gun" viewBox="0 0 60 30">
			<path d="M2 9h40l3-3h12v7H44l-2 3H24l-3 4h-6z" />
			<path className="lk-art__wood" d="M2 9h13l6 11-4 8H8l2-8-8-5z" />
			<path d="M26 16h9l-1 6h-7z" />
		</svg>
	);
}

/** A killstreak sheen: the gun lit in the sheen colour, RED and BLU for Team Shine. */
export function SheenArt({
	color,
	sheen,
}: {
	color: string | undefined;
	sheen: number | undefined;
}) {
	const team = color === "team";
	const weapon = sheenWeapon(sheen).url;
	const tint = color ?? PLAIN_SHEEN;
	const canvas = useRef<HTMLCanvasElement>(null);
	const [drawn, setDrawn] = useState(false);
	const lowPerf = useLowPerf().on;

	useEffect(() => {
		const node = canvas.current;
		// While hydrating, `lowPerf` is still the server's "off"; the live
		// mode decides.
		if (!node || lowPerf || lowPerfOn()) {
			return;
		}
		const tile = mountSheen(node, {
			colors: team ? [TEAM_RED, TEAM_BLU] : [tint],
			onFail: () => setDrawn(false),
			onReady: () => setDrawn(true),
			still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
			weapon,
		});
		return () => {
			tile?.dispose();
			setDrawn(false);
		};
	}, [team, tint, weapon, lowPerf]);

	return (
		<span
			aria-hidden="true"
			className="lk-art lk-art--sheen"
			data-3d={drawn}
			data-team={team}
			style={team ? undefined : ({ "--sheen": tint } as CSSProperties)}
		>
			<GunShape />
			<span className="lk-art__glint" />
			<canvas className="lk-art__model" ref={canvas} />
		</span>
	);
}
