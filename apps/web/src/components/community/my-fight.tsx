// The signed-in merc's own fight against the community goal's boss: what
// they dealt, their rank and share, their contributor tier and their
// hardest-hitting sources. A guest gets the Steam sign-in.

import { communityContributorTier } from "@renown/game-data";

import SteamSignInButton from "../steam-sign-in-button";
import { CommunityCard, ShareFill } from "./community-card";
import { fmt, hitLabel, METAL_LABEL } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

export function MyFight({ entry }: { entry: CommunityGoalEntry }) {
	const { definition, me, state } = entry;
	if (!me) {
		return (
			<CommunityCard
				className="cg-me"
				id="cg-me"
				note={
					<p>Sign in to see what you have dealt, your rank and your tier.</p>
				}
				title="Your damage"
			>
				<SteamSignInButton />
			</CommunityCard>
		);
	}
	const climb = communityContributorTier(definition, me.damage);
	const share =
		state.damageDealt > 0 ? (me.damage / state.damageDealt) * 100 : 0;
	const tierFloor = climb.tier?.minDamage ?? 0;
	const tierTop = climb.next?.minDamage ?? me.damage;
	const toward =
		climb.next && tierTop > tierFloor
			? (me.damage - tierFloor) / (tierTop - tierFloor)
			: 1;
	return (
		<CommunityCard className="cg-me" id="cg-me" title="Your damage">
			<dl className="cg-me__facts">
				<div>
					<dt>Dealt</dt>
					<dd>{fmt(me.damage)}</dd>
				</div>
				<div>
					<dt>Rank</dt>
					<dd>{me.rank ? `#${fmt(me.rank)}` : "Unranked"}</dd>
				</div>
				<div>
					<dt>Share</dt>
					<dd>{share < 0.1 && share > 0 ? "<0.1" : share.toFixed(1)}%</dd>
				</div>
			</dl>
			<div className={`cg-me__tier is-${climb.tier?.metal ?? "none"}`}>
				<span aria-hidden="true" className="cg-tier__coin" />
				<div>
					<b>{climb.tier ? climb.tier.name : "No tier yet"}</b>
					<small>
						{climb.next
							? `${fmt(climb.toNext)} more damage to ${METAL_LABEL[climb.next.metal]}`
							: "Top tier"}
					</small>
					<ShareFill
						className="cg-me__track"
						share={Math.max(0, Math.min(1, toward))}
					/>
				</div>
			</div>
			{Object.keys(me.bySource).length > 0 ? (
				<ul className="cg-me__sources">
					{Object.entries(me.bySource)
						.sort((a, b) => b[1].damage - a[1].damage)
						.slice(0, 4)
						.map(([id, hit]) => (
							<li key={id}>
								<span>{hitLabel(definition, id)}</span>
								<b>{fmt(hit.damage)}</b>
							</li>
						))}
				</ul>
			) : null}
		</CommunityCard>
	);
}
