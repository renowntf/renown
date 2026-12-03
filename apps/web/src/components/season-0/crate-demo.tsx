"use client";

// Season 0 page: one merc's row of the mission debrief, to open by hand.
// Press a crate to open it, or open them all. Example loot only; the real
// screen plays by itself at the end of a run (run-debrief.tsx). Each crate
// opens like every crate on the site (unbox/unbox-reveal.tsx): one by one in
// its slot, or all at once in the full unbox.

import Image from "next/image";
import type { CSSProperties } from "react";
import { useState } from "react";

import type { SoundId } from "../sound";
import type { UnboxItem, UnboxQuality } from "../unbox/unbox-items";
import { UnboxMiniCrate } from "../unbox/unbox-mini-crate";
import { UnboxReveal } from "../unbox/unbox-reveal";

type Drop = {
	count: number;
	image: string;
	label: string;
	quality: UnboxQuality;
	/** The grade stamped on its card, for a token. */
	grade?: string;
	rare: boolean;
	sound: SoundId;
	tag: "Team" | "Clear" | null;
	tone: string;
};

const DROPS: readonly Drop[] = [
	{
		count: 3,
		grade: "Freelance",
		image: "/assets/renown/items/token-soldier-freelance.webp",
		label: "Soldier Freelance token",
		quality: "unique",
		rare: false,
		sound: "item-token",
		tag: null,
		tone: "#5e98d9",
	},
	{
		count: 1,
		grade: "Mercenary",
		image: "/assets/renown/items/token-primary-mercenary.webp",
		label: "Primary Mercenary token",
		quality: "unique",
		rare: false,
		sound: "item-token",
		tag: null,
		tone: "#4b69ff",
	},
	{
		count: 30,
		image: "/assets/renown/items/spell-shard.webp",
		label: "Spell Shards",
		quality: "genuine",
		rare: false,
		sound: "item-pick",
		tag: "Clear",
		tone: "var(--q-genuine)",
	},
	{
		count: 1,
		image: "/assets/renown/items/spell-meteor-shower.webp",
		label: "Meteor Shower spell",
		quality: "unusual",
		rare: true,
		sound: "item-medal",
		tag: "Team",
		tone: "var(--q-unusual)",
	},
	{
		count: 1,
		grade: "Elite",
		image: "/assets/renown/items/token-soldier-elite.webp",
		label: "Soldier Elite token",
		quality: "unique",
		rare: true,
		sound: "item-medal",
		tag: "Team",
		tone: "#eb4b4b",
	},
];

const NOTES = {
	Clear: "Completion bonus",
	Team: "Squad objective",
} as const;

/** The same five, as cards for the full unbox. */
const ITEMS: readonly UnboxItem[] = DROPS.map((drop) => ({
	count: drop.count,
	image: drop.image,
	key: drop.label,
	name: drop.label,
	note: drop.tag ? NOTES[drop.tag] : "Robot drop",
	quality: drop.quality,
	qualityLabel: drop.grade,
	rare: drop.rare,
	sound: drop.sound,
	tone: drop.tone,
}));

const CRATE = {
	label: "Mann Co. Supply Crate",
	series: "Series #0",
} as const;

function cueOf(drop: Drop): readonly SoundId[] {
	if (!drop.rare) {
		return [drop.sound];
	}
	return [drop.quality === "unusual" ? "unbox-unusual" : "unbox-rare"];
}

export function CrateDemo() {
	const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
	/** The crate opened by hand last: only it makes a sound. */
	const [cracked, setCracked] = useState<number | null>(null);
	/** The full unbox, while it is up; the number remounts it to replay. */
	const [unboxing, setUnboxing] = useState<number | null>(null);
	const all = open.size === DROPS.length;

	function crack(index: number) {
		if (open.has(index)) {
			return;
		}
		setCracked(index);
		setOpen(new Set([...open, index]));
	}

	return (
		<div className="s0-loot">
			<div className="s0-loot__row db-merc" data-shown="true" data-you="true">
				<div className="db-merc__who">
					<span className="db-merc__face">
						<Image
							alt=""
							height={56}
							src="/assets/tf2/class-soldier.png"
							unoptimized
							width={56}
						/>
					</span>
					<span className="db-merc__name">
						<b>You</b>
						<small>
							Soldier <em>Tank buster</em>
						</small>
					</span>
				</div>
				<ul aria-label="Your loot" className="db-merc__loot">
					{DROPS.map((drop, index) => {
						const isOpen = open.has(index);
						return (
							<li
								className="db-drop"
								data-open={isOpen}
								data-rare={drop.rare}
								data-source={
									drop.tag === "Team"
										? "goal"
										: drop.tag === "Clear"
											? "completion"
											: "run"
								}
								key={drop.label}
								style={{ "--quality": drop.tone } as CSSProperties}
							>
								<button
									aria-label={isOpen ? drop.label : "Open this crate"}
									className="s0-loot__hit"
									data-sound="none"
									onClick={() => crack(index)}
									type="button"
								/>
								<UnboxMiniCrate
									cue={cracked === index ? cueOf(drop) : null}
									open={isOpen}
									rare={drop.rare}
								/>
								<span className="db-drop__item">
									<Image
										alt=""
										height={96}
										src={drop.image}
										unoptimized
										width={96}
									/>
									{drop.count > 1 ? (
										<i className="db-drop__count">x{drop.count}</i>
									) : null}
								</span>
								{drop.tag ? (
									<small className="db-drop__tag">{drop.tag}</small>
								) : null}
							</li>
						);
					})}
				</ul>
				<p className="db-merc__xp" data-shown={all}>
					<b>+{all ? "5,750" : "0"}</b>
					<small>XP</small>
				</p>
			</div>
			<div className="s0-loot__bar">
				<p>
					{all
						? "Two of those came from objectives the squad met. The Clear one is the completion bonus."
						: "Press a crate to open it."}
				</p>
				<button
					className="s0-btn"
					data-sound={all ? "collapse" : "none"}
					onClick={() => {
						if (all) {
							setCracked(null);
							setOpen(new Set());
						} else {
							setUnboxing(0);
						}
					}}
					type="button"
				>
					{all ? "Pack them up again" : "Open them all"}
				</button>
			</div>
			{unboxing === null ? null : (
				<UnboxReveal
					againLabel="Open them again"
					crate={CRATE}
					items={ITEMS}
					key={unboxing}
					onAgain={() => setUnboxing(unboxing + 1)}
					onKeep={() => {
						setUnboxing(null);
						setCracked(null);
						setOpen(new Set(DROPS.map((_, index) => index)));
					}}
				/>
			)}
		</div>
	);
}
