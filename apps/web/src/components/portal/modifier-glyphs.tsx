// One filled glyph for each modifier (owner, 13 Dec 2026), in the emblem
// style of the playlist coins (shared.tsx): a 24 by 24 box, filled shapes,
// cut-outs by the even-odd rule, never a line icon. None of them repeats a
// playlist's glyph (Elite's skull, Blitz's bolt), since a modifier's tag sits
// right beside the playlist's coin.
//
// The ones of issue #195 wear TF2's own pictures instead, in the same box:
// drawn shapes are kept for the older ones only. The tag gives a picture a
// little more room (modifier-tag.css).

import type { ModifierId } from "@renown/game-data";
import type { ReactNode } from "react";

/** A modifier's look: its own id, or "bots" for the whole Bot Multiplier
 * family (2x to 10x share one colour and glyph). A new modifier id does not
 * compile until it has a glyph here. */
export type ModifierLook = Exclude<ModifierId, `bots_${string}`> | "bots";

export const MODIFIER_GLYPHS: Readonly<Record<ModifierLook, ReactNode>> = {
	// The head of a giant Heavy robot.
	big_and_tiny: (
		<image
			height="24"
			href="/assets/renown/robots/heads/heavy_boss.webp"
			width="24"
		/>
	),
	// Three mercs shoulder to shoulder.
	big_squad: (
		<>
			<circle cx="12" cy="7.2" r="3.4" />
			<path d="M5.8 20.5v-2.3a6.2 6.2 0 0 1 12.4 0v2.3z" />
			<circle cx="4.4" cy="9.6" r="2.4" />
			<path d="M.8 19v-1.5a3.9 3.9 0 0 1 4.9-3.8A7.9 7.9 0 0 0 4 18.2V19z" />
			<circle cx="19.6" cy="9.6" r="2.4" />
			<path d="M23.2 19v-1.5a3.9 3.9 0 0 0-4.9-3.8 7.9 7.9 0 0 1 1.7 4.5V19z" />
		</>
	),
	// A drop of blood.
	bloodlust: (
		<path d="M12 1.8C8.4 6.6 5 10.6 5 14.8a7 7 0 0 0 14 0c0-4.2-3.4-8.2-7-13z" />
	),
	// A robot's head.
	bots: (
		<path
			clipRule="evenodd"
			d="M11 1.8h2V5h4.5A2.5 2.5 0 0 1 20 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-11A2.5 2.5 0 0 1 6.5 5H11zM7.4 9.3v3.4h3.4V9.3zm5.8 0v3.4h3.4V9.3zM8 15.6v2h8v-2z"
			fillRule="evenodd"
		/>
	),
	// The Soldier class token. Its file has empty sides, so it is drawn wider.
	class_wars: (
		<image
			height="27"
			href="/assets/tf2/class-soldier.png"
			width="36"
			x="-6"
			y="-1.5"
		/>
	),
	// TF2's comic CRIT! burst.
	crits_only: (
		<image height="24" href="/assets/tf2/mannup/pow-crit.webp" width="24" />
	),
	// Two rank chevrons, one over the other.
	double_xp: (
		<>
			<path d="M12 1.8 3 10.8V15l9-9 9 9v-4.2z" />
			<path d="M12 9 3 18v4.2l9-9 9 9V18z" />
		</>
	),
	// A charged battery (not Blitz's bare bolt).
	elite_surge: (
		<path
			clipRule="evenodd"
			d="M9.5 1.5h5v2.3H17a2 2 0 0 1 2 2v14.7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5.8a2 2 0 0 1 2-2h2.5zm3.7 5.7-5 7h3l-.9 5.3 5.2-7.3h-3.1z"
			fillRule="evenodd"
		/>
	),
	// The Upgrade Station's firing speed icon.
	fast_hands: (
		<image
			height="24"
			href="/assets/renown/upgrades/upgrade_attackspeed.webp"
			width="24"
		/>
	),
	// A pin on the map, where you fell.
	field_respawn: (
		<path
			clipRule="evenodd"
			d="M12 1.5a7.8 7.8 0 0 0-7.8 7.8c0 5.4 7.8 13.2 7.8 13.2s7.8-7.8 7.8-13.2A7.8 7.8 0 0 0 12 1.5zm0 10.8a3 3 0 1 1 0-6 3 3 0 0 1 0 6z"
			fillRule="evenodd"
		/>
	),
	// The Gas Passer: a cloud you can not see through.
	fog: (
		<image
			height="24"
			href="/assets/renown/weapons/gas-passer.webp"
			width="24"
		/>
	),
	// A pane of glass, cracked right through.
	glass_cannon: (
		<path
			clipRule="evenodd"
			d="M12 1.2 22.8 12 12 22.8 1.2 12zm3.4 3.4L11.6 10l3 2.2-5.2 8-1.6-1.6 4.2-6.1-3.2-2.4 4.8-7.3z"
			fillRule="evenodd"
		/>
	),
	// TF2's Grappling Hook.
	grappling_hooks: (
		<image
			height="24"
			href="/assets/renown/tf/icons/modifiers/grappling_hooks.webp"
			width="24"
		/>
	),
	// A tombstone: nobody gets back up.
	hardcore: (
		<path
			clipRule="evenodd"
			d="M12 1.8a6.7 6.7 0 0 0-6.7 6.7V19H3v3.2h18V19h-2.3V8.5A6.7 6.7 0 0 0 12 1.8zm-1.1 4.4h2.2v2.5h2.6v2.2h-2.6V16h-2.2v-5.1H8.3V8.7h2.6z"
			fillRule="evenodd"
		/>
	),
	// A ghost.
	haunted: (
		<path
			clipRule="evenodd"
			d="M12 1.5a7.8 7.8 0 0 0-7.8 7.8v13.2l2.6-2.2 2.6 2.2 2.6-2.2 2.6 2.2 2.6-2.2 2.6 2.2V9.3A7.8 7.8 0 0 0 12 1.5zM9.2 7.3c1 0 1.7 1 1.7 2.4s-.7 2.4-1.7 2.4-1.7-1-1.7-2.4.7-2.4 1.7-2.4zm5.6 0c1 0 1.7 1 1.7 2.4s-.7 2.4-1.7 2.4-1.7-1-1.7-2.4.7-2.4 1.7-2.4z"
			fillRule="evenodd"
		/>
	),
	// The Upgrade Station's two-way teleporter icon.
	instant_respawn: (
		<image
			height="24"
			href="/assets/renown/upgrades/upgrade_teleporter.webp"
			width="24"
		/>
	),
	// The moon, and a star beside it.
	low_gravity: (
		<>
			<path d="M10.4 2.2a9.6 9.6 0 1 0 11.4 11.4A7.8 7.8 0 0 1 10.4 2.2z" />
			<path d="m17.5 1.5 1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" />
		</>
	),
	// TF2's Mannpower Strength powerup.
	mannpower: (
		<image
			height="24"
			href="/assets/renown/tf/icons/modifiers/mannpower.webp"
			width="24"
		/>
	),
	// One heart, split in two: a life lost stays lost.
	no_respawn: (
		<path
			clipRule="evenodd"
			d="M12 21.8C6.5 17.3 2 13.4 2 8.6a5.3 5.3 0 0 1 5.3-5.4c1.9 0 3.6 1 4.7 2.5 1.1-1.5 2.8-2.5 4.7-2.5A5.3 5.3 0 0 1 22 8.6c0 4.8-4.5 8.7-10 13.2zm0-16.1 2.2 4.1-2.4 2.4 2.2 3-2 6.6.3-6.4-2.5-3.3 2.4-2.5z"
			fillRule="evenodd"
		/>
	),
	// TF2's Construction Kit, the box with parts for a weapon.
	odd_jobs: (
		<image
			height="24"
			href="/assets/renown/tf/icons/modifiers/odd_jobs.webp"
			width="24"
		/>
	),
	// The random class from TF2's class menu.
	randomizer: (
		<image
			height="24"
			href="/assets/renown/tf/icons/modifiers/randomizer.webp"
			width="24"
		/>
	),
	// A spell book with a spark cut in its cover, its pages showing below.
	spell_drops: (
		<path
			clipRule="evenodd"
			d="M6.6 1.8H20v16.6H7.3a1.3 1.3 0 0 0 0 2.6H20v1.8H7.1A3.1 3.1 0 0 1 4 19.7V4.4a2.6 2.6 0 0 1 2.6-2.6zM13 5l1.3 3.4 3.4 1.3-3.4 1.3-1.3 3.4-1.3-3.4-3.4-1.3 3.4-1.3z"
			fillRule="evenodd"
		/>
	),
	// A die mid-roll, with a spark: a new spell every cast.
	wild_magic: (
		<>
			<path
				clipRule="evenodd"
				d="M4.5 6.5h11a2.5 2.5 0 0 1 2.5 2.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 2 20V9a2.5 2.5 0 0 1 2.5-2.5zM6.6 9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm6.8 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM10 12.9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm-3.4 3.9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm6.8 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z"
				fillRule="evenodd"
			/>
			<path d="m19.3 1 .9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" />
		</>
	),
	// Three rounds: ten times the ammo.
	x10: (
		<>
			<path d="M2.5 13.2v-2.5c0-3.2 1-6.2 2.5-8.7 1.5 2.5 2.5 5.5 2.5 8.7v2.5zm0 1.8h5v7h-5z" />
			<path d="M9.5 13.2v-2.5c0-3.2 1-6.2 2.5-8.7 1.5 2.5 2.5 5.5 2.5 8.7v2.5zm0 1.8h5v7h-5z" />
			<path d="M16.5 13.2v-2.5c0-3.2 1-6.2 2.5-8.7 1.5 2.5 2.5 5.5 2.5 8.7v2.5zm0 1.8h5v7h-5z" />
		</>
	),
};
