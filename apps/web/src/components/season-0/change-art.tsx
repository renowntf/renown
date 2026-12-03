// The picture on each "What Renown changes" card of the Season 0 page,
// built from the game's own art.

import { ROBOT_CHARGE_CLASSES } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import type { ChangeArtId } from "./season-facts";

const CLASS_ORDER = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;

/** Charged robot outline colours: stock, Overcharged, Megacharged, Chaos. */
const GRADE_COLORS = ROBOT_CHARGE_CLASSES.map((entry) => entry.color);

/** The picture on a change card, built from the game's own art. */
export function ChangeArt({ art }: { art: ChangeArtId }) {
	switch (art) {
		case "team":
			return (
				<div className="s0-art s0-art--team">
					<b>10</b>
					<span>
						{CLASS_ORDER.map((id) => (
							<Image
								alt=""
								height={34}
								key={id}
								src={`/assets/tf2/class-${id}.png`}
								width={34}
							/>
						))}
					</span>
				</div>
			);
		case "camera":
			return (
				<div className="s0-art s0-art--camera">
					<Image
						alt=""
						fill
						sizes="300px"
						src="/assets/tf2/art/coal-town-night.webp"
					/>
					<i aria-hidden="true" />
					<em>3rd person</em>
				</div>
			);
		case "grave":
			return (
				<div className="s0-art s0-art--grave">
					<span className="s0-art__stone">+</span>
					<Image
						alt=""
						height={46}
						src="/assets/tf2/class-medic.png"
						width={46}
					/>
					<span className="s0-art__ring" />
				</div>
			);
		case "robots":
			return (
				<div className="s0-art s0-art--robots">
					{GRADE_COLORS.map((color, index) => (
						<i
							aria-hidden="true"
							key={color}
							style={{ "--c": color, "--n": index } as CSSProperties}
						/>
					))}
					<Image
						alt=""
						height={887}
						src="/assets/renown/robots/renders/heavy.webp"
						width={605}
					/>
				</div>
			);
		case "credits":
			return (
				<div className="s0-art s0-art--credits">
					<Image
						alt=""
						height={96}
						src="/assets/tf2/mvm-credits-large.png"
						width={96}
					/>
					<span>= XP</span>
				</div>
			);
		case "tokens":
			return (
				<div className="s0-art s0-art--tokens">
					{["freelance", "commando", "elite"].map((tier) => (
						<Image
							alt=""
							height={84}
							key={tier}
							src={`/assets/renown/items/token-soldier-${tier}.webp`}
							width={84}
						/>
					))}
				</div>
			);
		case "spells":
			return (
				<div className="s0-art s0-art--tokens s0-art--spells">
					{["bats", "meteor-shower", "healing-aura"].map((id) => (
						<Image
							alt=""
							height={84}
							key={id}
							src={`/assets/renown/items/spell-${id}.webp`}
							width={84}
						/>
					))}
				</div>
			);
		default:
			return (
				<div className="s0-art s0-art--free">
					<Image
						alt=""
						height={96}
						src="/assets/tf2/australium-bar.png"
						width={96}
					/>
					<span className="s0-art__stamp">Not for sale</span>
				</div>
			);
	}
}
