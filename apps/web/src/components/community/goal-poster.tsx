// The community goal in the lobby's Today list, as a boss poster: the boss
// itself on the fight's dark stage (its picture, boss-portrait.ts), its name,
// today's weak class as TF2's scoreboard class icon and the boss bar with its
// numbers; under it the numbers as tiles (the mercs in the fight, and your rank and
// damage once you are signed in), the prize as its art, and the way into the
// fight, which the whole card is. The card's shell, its head and the picking
// of the goal: community-goal-card.tsx. Styles: styles/community/
// goal-poster.css.

import Link from "next/link";
import type { MouseEvent } from "react";

import { FactGlyph } from "@/components/fact-glyph";
import { sentenceCase } from "@/lib/sentence-case";

import { ClassMark } from "../class-mark";
import { classPicture } from "../class-mark-rules";
import { ITEM_ART, MVM_CASH_IMAGE_URL } from "../portal/shared";
import { StringLights } from "../portal/string-lights";
import { RobotHead } from "../robot-head";
import { type BossArt, bossArt } from "./boss-art";
import { BossBar } from "./boss-bar";
import { bossPortrait } from "./boss-portrait";
import { fmt, times } from "./community-words";
import { GOAL_HREF } from "./goal-address";
import type { GoalCardFacts } from "./goal-card-pick";
import type { CommunityGoalEntry } from "./use-community-goals";

import "../../styles/community/goal-poster.css";

/** The rewards we have art for, by kind; the rest show the boss's icon. */
const PRIZE_ART: Readonly<Record<string, string>> = {
	banner: `${ITEM_ART}/banner.webp`,
	title: `${ITEM_ART}/title.webp`,
	xp: MVM_CASH_IMAGE_URL,
};

const COMPACT = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
	notation: "compact",
});

/** A number for a tile: in full up to 99,999, then "123.5K", "1.2M". */
export function tileNumber(value: number): string {
	return value < 100_000 ? fmt(value) : COMPACT.format(value);
}

/** Today's weak class: the fight's reticle, TF2's scoreboard class icon (the
 * class's name where there is none) and what a hit as that class is worth. */
function WeakToday({ entry }: { entry: CommunityGoalEntry }) {
	const weak = entry.definition.classWeakPoint;
	const classId = entry.state.weakClass;
	if (!(weak && classId)) {
		return null;
	}
	const name = sentenceCase(classId);
	return (
		<span className="gp__weak">
			<svg aria-hidden="true" viewBox="0 0 40 40">
				<circle cx="20" cy="20" fill="none" r="13" strokeWidth="3" />
				<path d="M20 2v10M20 28v10M2 20h10M28 20h10" strokeWidth="3" />
			</svg>
			Weak to{" "}
			{classPicture(classId, 24) ? (
				<ClassMark classId={classId} size={24} />
			) : (
				name
			)}
			<b>{times(weak.multiplier)}</b>
		</span>
	);
}

/** The numbers, each only with a number behind it: the mercs in the fight;
 * for a signed-in merc their rank and damage, for a guest the boss's phase. */
function Tiles({
	entry,
	facts,
}: {
	entry: CommunityGoalEntry;
	facts: GoalCardFacts;
}) {
	const { mine } = facts;
	const phases = entry.definition.phases.length;
	if (!(facts.contributors > 0 || mine || phases > 1)) {
		return null;
	}
	return (
		<dl className="gp__tiles">
			{facts.contributors > 0 ? (
				<div>
					<dt>
						<FactGlyph name="team" />
						Mercs
					</dt>
					<dd>{tileNumber(facts.contributors)}</dd>
				</div>
			) : null}
			{mine?.rank ? (
				<div className="is-rank">
					<dt>
						<FactGlyph name="rank" />
						Your rank
					</dt>
					<dd>#{fmt(mine.rank)}</dd>
				</div>
			) : null}
			{mine ? (
				<div>
					<dt>
						<FactGlyph name="damage" />
						Your damage
					</dt>
					<dd>{tileNumber(mine.damage)}</dd>
				</div>
			) : null}
			{!mine && phases > 1 ? (
				<div>
					<dt>
						<FactGlyph name="phase" />
						Phase
					</dt>
					<dd>
						{entry.state.phase + 1} of {phases}
					</dd>
				</div>
			) : null}
		</dl>
	);
}

/** The prize the card names, as its art on gold, and the kinds of the rest
 * as small art beside how many they are. */
function Prize({
	art,
	name,
	reward,
}: {
	/** The boss's head, for a prize with no art of its own. */
	art: BossArt;
	/** The boss's name. */
	name: string;
	reward: NonNullable<GoalCardFacts["reward"]>;
}) {
	const rest = reward.moreKinds.flatMap((kind) =>
		kind !== reward.kind && PRIZE_ART[kind] ? [PRIZE_ART[kind]] : []
	);
	return (
		<div className="gp__reward">
			{PRIZE_ART[reward.kind] ? (
				// biome-ignore lint/performance/noImgElement: small local item art
				<img
					alt=""
					className="gp__prize"
					height={52}
					loading="lazy"
					src={PRIZE_ART[reward.kind]}
					width={52}
				/>
			) : (
				<RobotHead
					badge={art.badge}
					className="gp__prize"
					kind={art.kind}
					name={name}
					size={52}
					src={art.icon}
				/>
			)}
			<span>
				<span className="gp__kicker">Reward</span>
				<b>{reward.name}</b>
				{reward.more > 0 ? (
					<span className="gp__more">
						{rest.map((src) => (
							// biome-ignore lint/performance/noImgElement: small local item art
							<img
								alt=""
								height={22}
								key={src}
								loading="lazy"
								src={src}
								width={22}
							/>
						))}
						and {reward.more} more
					</span>
				) : null}
			</span>
		</div>
	);
}

/** The poster, for a goal already picked and its facts already read. */
export function GoalPoster({
	entry,
	facts,
	festive,
	onGo,
}: {
	entry: CommunityGoalEntry;
	facts: GoalCardFacts;
	/** The festive season: the lights over the stage and the boss's hat. */
	festive: boolean;
	/** Opens the fight in place (community-goal-card.tsx). */
	onGo: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
	const { definition, state } = entry;
	const art = bossArt(definition, festive);
	const portrait = bossPortrait(definition, festive);
	return (
		<article className="gc gc--today gp" data-testid="community-goal-card">
			<p className="gc__head">
				<span>Community contract</span>
				<span className="gc__time">{facts.timeLeft}</span>
			</p>
			<div className="gp__stage">
				{festive ? <StringLights className="gp__garland" /> : null}
				{portrait ? (
					// Lazy, as every picture on this card: React asks for the others
					// from the page's head, ahead of the scripts and the lobby's photo.
					// biome-ignore lint/performance/noImgElement: local art, cut out
					<img
						alt=""
						className="gp__boss"
						data-testid="community-goal-boss"
						height={560}
						loading="lazy"
						src={portrait}
						width={340}
					/>
				) : (
					<span className="gp__boss is-icon" data-testid="community-goal-boss">
						<RobotHead
							badge={art.badge}
							kind={art.kind}
							name={definition.boss.name}
							size={96}
							src={art.icon}
						/>
					</span>
				)}
				<div className="gp__who">
					<b className="gc__name">{definition.boss.name}</b>
					<small>{definition.boss.epithet}</small>
					<WeakToday entry={entry} />
				</div>
				<BossBar definition={definition} hp={facts.hp} numbers state={state} />
			</div>
			<div className="gp__body">
				<Tiles entry={entry} facts={facts} />
				{facts.reward ? (
					<Prize art={art} name={definition.boss.name} reward={facts.reward} />
				) : null}
				<Link
					className="rn-btn rn-btn--gold rn-btn--sm gc__go"
					data-sound="item-paper"
					data-testid="community-goal-link"
					href={GOAL_HREF}
					onClick={onGo}
				>
					Join the fight
				</Link>
			</div>
		</article>
	);
}
