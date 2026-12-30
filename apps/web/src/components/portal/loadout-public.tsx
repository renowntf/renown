"use client";

// A merc's loadout on their public profile (records/player/[steamId]): the
// same boxes as their own Loadout screen, read only. The real TF2 weapons
// (or TF2's stock), the 3D merc wearing them, the last run's Upgrade Station
// buys and the hats worn in TF2. Renown tokens are private, so no pips.
//
// Drop it into records-player.tsx between the showcase and the personal
// bests:  <PublicLoadout displayName={player.displayName} steamId={player.steamId} />
// It renders nothing while the API has no loadout route.

import type { TfClassId } from "@renown/game-data";
import Image from "next/image";
import { useState } from "react";

import { usePlayerLook } from "../cosmetics/player-looks";
import {
	agoText,
	boxBuys,
	boxItem,
	LastRunStrip,
	runWhen,
	type TfCosmeticsNote,
	TfCosmeticsPanel,
	TitleMark,
	WeaponCard,
	weaponBoxesFor,
} from "./loadout-parts";
import { ownItems } from "./loadout-sheen-rules";
import type { LastRun } from "./loadout-upgrades";
import { classPortrait } from "./loadout-view-data";
import { MercStage } from "./merc-stage";
import { usePaintKits } from "./use-paint-kits";
import { useTfCatalog, useTfLoadout } from "./use-tf-loadout";

import "../../styles/mastery.css";
import "../../styles/loadout.css";

const CLASSES: readonly { id: TfClassId; label: string }[] = [
	{ id: "scout", label: "Scout" },
	{ id: "soldier", label: "Soldier" },
	{ id: "pyro", label: "Pyro" },
	{ id: "demoman", label: "Demoman" },
	{ id: "heavy", label: "Heavy" },
	{ id: "engineer", label: "Engineer" },
	{ id: "medic", label: "Medic" },
	{ id: "sniper", label: "Sniper" },
	{ id: "spy", label: "Spy" },
];

/** The class of the merc's latest run, to open on. */
function latestClass(lastRun: LastRun | null): TfClassId | null {
	let best: { at: number; id: TfClassId } | null = null;
	for (const [id, run] of Object.entries(lastRun ?? {})) {
		const at = run?.at ? Date.parse(run.at) : 0;
		if (!best || at > best.at) {
			best = { at, id: id as TfClassId };
		}
	}
	return best?.id ?? null;
}

export function PublicLoadout({
	displayName,
	steamId,
}: {
	displayName: string;
	steamId: string;
}) {
	const { state } = useTfLoadout(false, steamId);
	const look = usePlayerLook(steamId);
	const lastRun =
		state.kind === "ready" || state.kind === "private" ? state.lastRun : null;
	const [picked, setPicked] = useState<TfClassId | null>(null);
	const classId = picked ?? latestClass(lastRun) ?? "soldier";
	const catalog = useTfCatalog(classId);
	const paintKits = usePaintKits();
	if (state.kind === "missing" || state.kind === "signed-out") {
		return null;
	}
	const merc = CLASSES.find((entry) => entry.id === classId) ?? CLASSES[1];
	if (!merc) {
		return null;
	}
	const worn =
		state.kind === "ready" ? (state.loadout.classes[merc.id] ?? []) : null;
	// The merc in 3D wears the Renown sheens; the cards show TF2's own items.
	const own = worn && ownItems(worn);
	const run = lastRun?.[merc.id];
	const note: TfCosmeticsNote =
		state.kind === "ready"
			? { kind: "items" }
			: state.kind === "private"
				? {
						kind: "message",
						text: `${displayName}'s TF2 backpack is private.`,
						tone: "warn",
					}
				: { kind: "message", text: "Reading the TF2 backpack..." };

	return (
		<section aria-label={`${displayName}'s loadout`} className="ld ld--public">
			<header className="ld-top">
				<div className="ld-title">
					<TitleMark />
					<h2>{merc.label}</h2>
					<span className="ld-title__kicker">Loadout</span>
				</div>
				<div aria-label="Choose a class" className="ld-classes" role="tablist">
					{CLASSES.map((entry, index) => (
						<button
							aria-label={entry.label}
							aria-selected={entry.id === merc.id}
							className="ld-class"
							data-gap={index === 3 || index === 6}
							key={entry.id}
							onClick={() => setPicked(entry.id)}
							role="tab"
							title={
								lastRun?.[entry.id]
									? `${entry.label}: has a last run`
									: undefined
							}
							type="button"
						>
							<Image
								alt=""
								height={194}
								src={classPortrait(entry.id)}
								unoptimized
								width={128}
							/>
							<span aria-hidden="true" className="ld-class__name">
								{entry.label}
							</span>
						</button>
					))}
				</div>
			</header>

			<div className="ld-body">
				<ul aria-label="Weapons" className="ld-col ld-col--left">
					{weaponBoxesFor(merc.id).map((box) => (
						<WeaponCard
							box={box}
							item={boxItem(box, catalog, own, paintKits)}
							key={box.tf}
							run={run ? boxBuys(merc.id, run, box) : undefined}
						/>
					))}
				</ul>

				<div className="ld-stage">
					<span aria-hidden="true" className="ld-stage__glow" />
					<span aria-hidden="true" className="ld-stage__floor" />
					<MercStage
						classId={merc.id}
						label={merc.label}
						loadout={worn ?? []}
						poseId={look.status === "ready" ? look.data.pose : undefined}
						zoomable
					/>
					<p className="ld-stage__note">
						{state.kind === "ready" ? (
							<>
								<span className="ld-stage__tag">TF2 loadout</span>
								<span>
									{state.source === "game" ? "Seen in game" : "From Steam"},{" "}
									{agoText(state.loadout.fetchedAt)}
								</span>
							</>
						) : state.kind === "private" ? (
							<span>Backpack private: this merc wears stock.</span>
						) : (
							<span>Reading the TF2 loadout...</span>
						)}
					</p>
				</div>

				<div className="ld-col ld-col--right">
					{/* The class's last run: the panel only once there is one. */}
					{run ? (
						<section
							aria-label="Class upgrades"
							className="ld-panel"
							data-source="tf2"
						>
							<header className="ld-panel__head">
								<span className="ld-panel__tag">TF2</span>
								<h3>Class upgrades</h3>
							</header>
							<LastRunStrip buys={run.player} when={runWhen(run)} />
						</section>
					) : null}
					<TfCosmeticsPanel
						catalog={catalog}
						classLabel={merc.label}
						note={note}
						worn={own}
					/>
				</div>
			</div>
		</section>
	);
}
