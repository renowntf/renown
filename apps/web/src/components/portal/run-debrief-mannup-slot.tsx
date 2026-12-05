"use client";

// One loot slot on the Mann Up panel: a prize crate that bursts as in the
// game when its turn comes (the timings are in the header of
// run-debrief-mannup.tsx), drawn with the panel's effects (mannup-fx.ts).

import type { DebriefDrop } from "@renown/game-data";
import Image from "next/image";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import { playSound } from "../sound";
import type { LootFx } from "./mannup-fx";
import { lookOf, OPEN_AT, quality, rarityOf } from "./run-debrief-looks";
import { type Step, sameStep } from "./run-debrief-reveal";

/** The game's own Mann Up art: crates, tickets, comic words. */
export const ART = "/assets/tf2/mannup";

/** The panel's effects canvas, for every slot to burst on. */
export const LootFxContext = createContext<LootFx | null>(null);

type Phase = "closed" | "lit" | "open";

export function LootSlot({
	drop,
	dropIndex,
	isShown,
	latest,
	mercIndex,
}: {
	drop: DebriefDrop;
	dropIndex: number;
	isShown: (step: Step) => boolean;
	latest: Step | null;
	mercIndex: number;
}) {
	const fx = useContext(LootFxContext);
	const ref = useRef<HTMLLIElement>(null);
	const step: Step = { drop: dropIndex, kind: "drop", merc: mercIndex };
	const shown = isShown(step);
	const playing = latest !== null && sameStep(latest, step);
	const rarity = rarityOf(drop);
	const look = lookOf(drop);
	const [phase, setPhase] = useState<Phase>("closed");
	// One of the game's five prize crates, the same one every time.
	const crate = ((mercIndex * 7 + dropIndex * 3) % 5) + 1;

	useEffect(() => {
		if (!playing) {
			return;
		}
		const el = ref.current;
		const timers: number[] = [];
		const at = (ms: number, run: () => void) => {
			timers.push(window.setTimeout(run, ms));
		};
		setPhase("lit");
		if (rarity === 0) {
			at(100, () => el && fx?.pow(el));
			at(OPEN_AT[0], () => {
				setPhase("open");
				playSound("mvm-smash");
				if (el) {
					fx?.explosion(el, 0.8);
				}
			});
		} else if (rarity === 1) {
			at(100, () => {
				playSound("mvm-smash-rare");
				if (el) {
					fx?.fuse(el, 1.9);
				}
			});
			at(OPEN_AT[1], () => {
				setPhase("open");
				if (el) {
					fx?.fireworkMid(el);
					fx?.explosion(el, 0.8);
				}
			});
		} else {
			at(300, () => {
				playSound("mvm-smash-ultra");
				if (el) {
					fx?.goldSeq(el, 3);
				}
			});
			at(OPEN_AT[2], () => {
				setPhase("open");
				if (el) {
					fx?.explosion(el, 1.2);
					fx?.fireworkMid(el);
				}
			});
		}
		return () => {
			for (const id of timers) {
				window.clearTimeout(id);
			}
		};
	}, [fx, playing, rarity]);

	// Shown without its turn playing (Show all, a tab opened later, reduced
	// motion): open at once.
	const open = shown && (!playing || phase === "open");
	const label = `${look.label}${drop.count > 1 ? ` x${drop.count}` : ""}`;
	return (
		<li
			aria-label={open ? label : "Unopened crate"}
			className="mu-slot"
			data-lit={playing && phase === "lit"}
			data-open={open}
			data-rarity={rarity}
			ref={ref}
			style={quality(look.tone)}
			title={open ? label : "Mann Co. crate"}
		>
			<Image
				alt=""
				className="mu-slot__crate"
				height={96}
				src={`${ART}/crate-${crate}.webp`}
				unoptimized
				width={96}
			/>
			{rarity === 2 ? (
				<span aria-hidden="true" className="mu-slot__rays" />
			) : null}
			<span className="mu-slot__item">
				<Image alt="" height={96} src={look.image} unoptimized width={96} />
				{drop.count > 1 ? (
					<i className="mu-slot__count">x{drop.count}</i>
				) : null}
			</span>
		</li>
	);
}
