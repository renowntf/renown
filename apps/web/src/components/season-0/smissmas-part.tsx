// Smissmas at the Foundry, the winter part of the Season 0 page.

import {
	SMISSMAS_CONTRACTS,
	SMISSMAS_EMBLEMS,
	SMISSMAS_REWARDS,
} from "@renown/game-data";

import { SantaHat } from "../portal/smissmas-art";
import {
	SmissmasMedal,
	SmissmasRewardArt,
	SmissmasStamp,
} from "../portal/smissmas-medals";
import { SantaHatFeature } from "../portal/smissmas-hat";
import { Broadcast } from "./season-part";

/**
 * Smissmas at the Foundry. The page is static, so this part is always in the
 * HTML and smissmas.css shows it only while the season wears the winter
 * theme (html[data-season="winter"], set by SeasonalEffects from the API).
 */
export function SmissmasPart() {
	const extras = SMISSMAS_REWARDS.filter((reward) => reward.kind !== "stamp");
	return (
		<section
			aria-labelledby="smissmas-title"
			className="xm-part xm-only"
			id="smissmas"
		>
			<header className="xm-part__head">
				<SantaHat className="xm-part__hat" />
				<p className="s0-part__number">Smissmas · while it snows</p>
				<h2 id="smissmas-title">Smissmas at the Foundry</h2>
				<p>
					Gray Mann has the Foundry working through Smissmas, and every robot on
					the line rolls out with a Festive weapon. This year there is a hat,
					and it is for you. Ten Smissmas contracts join the season. What they
					pay is earned in a match and never sold, and none of it changes a
					fight.
				</p>
			</header>
			<Broadcast
				lines={[
					"ALL UNITS WILL CARRY THE ISSUED STRING LIGHTS. THE LIGHTS ARE NOT OPTIONAL.",
					"MORALE IS UP THREE PERCENT. COMBAT EFFECTIVENESS IS UNCHANGED.",
					"THE MERCENARIES HAVE BEEN PLACED ON THE NAUGHTY LIST. AGAIN.",
				]}
				stamp="Smissmas Eve"
			/>
			<SantaHatFeature tone="dark" />
			<ul aria-label="The Smissmas contracts" className="xm-part__medals">
				{SMISSMAS_CONTRACTS.map((contract) => (
					<li key={contract.id}>
						<SmissmasMedal
							badge={contract.badge}
							emblem={SMISSMAS_EMBLEMS[contract.id] ?? "snowflake"}
						/>
						<b>{contract.title}</b>
						<small>{contract.description}</small>
					</li>
				))}
			</ul>
			<ul aria-label="What Smissmas pays" className="xm-part__rewards">
				{extras.map((reward) => (
					<li key={reward.id}>
						<SmissmasRewardArt
							colors={reward.colors}
							image={reward.image}
							kind={reward.kind}
							label={reward.label}
						/>
						<b>{reward.label}</b>
						<small>{reward.detail}</small>
					</li>
				))}
				<li>
					<SmissmasStamp cancelled emblem="tree" label="Smissmas stamps" />
					<b>Smissmas stamps</b>
					<small>
						Every Smissmas contract cancels a stamp in your Collector&apos;s
						Book.
					</small>
				</li>
			</ul>
		</section>
	);
}
