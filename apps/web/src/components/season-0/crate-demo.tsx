"use client";

// Season 0 page: one merc's row of the mission debrief, to open by hand.
// Press a crate to open it, or open them all. Example loot only; the real
// screen plays by itself at the end of a run (run-debrief.tsx).

import Image from "next/image";
import type { CSSProperties } from "react";
import { useState } from "react";

import { playSound, type SoundId } from "../sound";

type Drop = {
	count: number;
	image: string;
	label: string;
	rare: boolean;
	sound: SoundId;
	tag: "Team" | "Clear" | null;
	tone: string;
};

const DROPS: readonly Drop[] = [
	{
		count: 3,
		image: "/assets/renown/items/token-soldier-freelance.webp",
		label: "Soldier Freelance token",
		rare: false,
		sound: "item-token",
		tag: null,
		tone: "#5e98d9",
	},
	{
		count: 1,
		image: "/assets/renown/items/token-primary-mercenary.webp",
		label: "Primary Mercenary token",
		rare: false,
		sound: "item-token",
		tag: null,
		tone: "#4b69ff",
	},
	{
		count: 30,
		image: "/assets/renown/items/spell-shard.webp",
		label: "Spell Shards",
		rare: false,
		sound: "item-pick",
		tag: "Clear",
		tone: "var(--q-genuine)",
	},
	{
		count: 1,
		image: "/assets/renown/items/spell-meteor-shower.webp",
		label: "Meteor Shower spell",
		rare: true,
		sound: "item-medal",
		tag: "Team",
		tone: "var(--q-unusual)",
	},
	{
		count: 1,
		image: "/assets/renown/items/token-soldier-elite.webp",
		label: "Soldier Elite token",
		rare: true,
		sound: "item-medal",
		tag: "Team",
		tone: "#eb4b4b",
	},
];

export function CrateDemo() {
	const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
	const all = open.size === DROPS.length;

	function crack(index: number) {
		if (open.has(index)) {
			return;
		}
		const drop = DROPS[index];
		if (drop) {
			playSound(drop.sound);
		}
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
									onClick={() => crack(index)}
									type="button"
								/>
								<span aria-hidden="true" className="db-crate">
									<i />
								</span>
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
					onClick={() => {
						if (all) {
							setOpen(new Set());
							playSound("collapse");
						} else {
							playSound("item-medal");
							setOpen(new Set(DROPS.map((_, index) => index)));
						}
					}}
					type="button"
				>
					{all ? "Pack them up again" : "Open them all"}
				</button>
			</div>
		</div>
	);
}
