// What the community goal hands out: its rewards with where the merc stands
// on each, the contributor tiers, and the hardest hitters.

import { communityContributorTier, communityRewards } from "@renown/game-data";

import { CommunityCard } from "./community-card";
import { fmt, STATUS_LABEL } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

export function Rewards({ entry }: { entry: CommunityGoalEntry }) {
	const { definition, me, state } = entry;
	const rewards = communityRewards(
		definition,
		state,
		me ? { damage: me.damage, rank: me.rank } : null
	);
	const tiers = definition.contributorTiers ?? [];
	const climb = communityContributorTier(definition, me?.damage ?? 0);
	return (
		<CommunityCard className="cg-rewards" id="cg-rewards" title="Rewards">
			<ul className="cg-rewards__list">
				{rewards.map(({ note, reward, status }) => (
					<li className={`cg-reward is-${status}`} key={reward.id}>
						<span className={`cg-reward__kind is-${reward.kind}`}>
							{reward.kind}
						</span>
						<div>
							<b>{reward.name}</b>
							<p>{reward.description}</p>
							<small>{note}</small>
						</div>
						<span className="cg-reward__status">
							{me ? STATUS_LABEL[status] : ""}
						</span>
					</li>
				))}
			</ul>
			{tiers.length > 0 ? (
				<>
					<h4 className="cg-sub">Contributor tiers</h4>
					<ul className="cg-tiers">
						{tiers.map((tier) => (
							<li
								className={`cg-tier is-${tier.metal} ${climb.tier?.id === tier.id ? "is-mine" : ""}`}
								key={tier.id}
							>
								<span aria-hidden="true" className="cg-tier__coin" />
								<b>{tier.name}</b>
								<small>
									{fmt(tier.minDamage)} damage, +{fmt(tier.xp)} XP
								</small>
							</li>
						))}
					</ul>
				</>
			) : null}
		</CommunityCard>
	);
}

export function TopMercs({ entry }: { entry: CommunityGoalEntry }) {
	if (entry.top.length === 0) {
		return null;
	}
	return (
		<CommunityCard
			className="cg-top"
			id="cg-top"
			note={<p>{fmt(entry.contributors)} mercs have landed a hit.</p>}
			title="Hardest hitters"
		>
			<ol className="cg-top__list">
				{entry.top.map((merc) => (
					<li key={merc.rank}>
						<span className="cg-top__rank">{merc.rank}</span>
						<span className="cg-top__name">{merc.displayName}</span>
						<b>{fmt(merc.damage)}</b>
					</li>
				))}
			</ol>
		</CommunityCard>
	);
}
