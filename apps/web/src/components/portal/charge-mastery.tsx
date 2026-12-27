"use client";

// Charged robot mastery, on the mastery page under class mastery: a five-rank
// track for each charged robot tier (Overcharged, Australium, Cursed), drawn
// with the class mastery card. Rank V gives the tier's Master title.

import type { PortalSnapshot } from "@renown/game-data";
import {
	CHARGE_MASTERY,
	MASTERY_RANKS,
	masterTitleId,
	ROBOT_CHARGE_CLASSES,
} from "@renown/game-data";

import { MasteryCard, MasteryEmblem, masteryOf } from "./class-mastery";
import { Rule } from "./shared";
import { loadoutHref } from "./store-nav";

import "../../styles/mastery.css";

/** TF2's own giant robot icon; the tier's colour behind it tells them apart. */
const CHARGED_ICON = "/assets/renown/robots/heavy_giant.png";

/** Each tier's tint and share of the charged robots, as the plugin rolls it. */
const TIERS = new Map<string, { color: string; share: number }>(
	ROBOT_CHARGE_CLASSES.map(({ color, id, share }) => [id, { color, share }])
);

/** "85% are Overcharged, 12% Australium and 3% Cursed." */
const ODDS = CHARGE_MASTERY.map(({ id, label }, index) => {
	const share = `${TIERS.get(id)?.share ?? 0}%`;
	return index === 0 ? `${share} are ${label}` : `${share} ${label}`;
});

export function ChargeMasteryBoard({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const all = CHARGE_MASTERY.map((definition) => ({
		definition,
		mastery: masteryOf(snapshot, authenticated, definition.id),
	}));
	const masters = all.filter(
		({ mastery }) => mastery.rank >= MASTERY_RANKS.length
	).length;
	return (
		<section aria-label="Charged robot mastery" className="cm-board">
			<Rule
				note={
					authenticated ? `${masters} of ${all.length} mastered` : undefined
				}
			>
				Charged robot mastery
			</Rule>
			<div className="cm-reward cm-reward--grand">
				<span className="cm-reward__text">
					<small>Where to find them</small>
					<b>Charged robots only come in Expeditions</b>
					<span>
						Of the charged robots, {ODDS.slice(0, -1).join(", ")} and{" "}
						{ODDS.at(-1)}. A kill, an assist or any damage counts, as any class.
						Ranks go in order, and Rank V of a tier gives its Master title.
					</span>
				</span>
			</div>
			<ul className="cm-grid">
				{all.map(({ definition, mastery }) => (
					<li key={definition.id}>
						<MasteryCard
							authenticated={authenticated}
							definition={definition}
							mastery={mastery}
							reward={
								<a href={loadoutHref("title", masterTitleId(definition.id))}>
									{definition.label} Master title
								</a>
							}
						>
							<MasteryEmblem
								classId={definition.id}
								icon={CHARGED_ICON}
								rank={mastery.rank}
								size={60}
								tint={TIERS.get(definition.id)?.color}
							/>
						</MasteryCard>
					</li>
				))}
			</ul>
		</section>
	);
}
