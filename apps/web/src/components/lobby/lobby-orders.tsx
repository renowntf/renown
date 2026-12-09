"use client";

// The left side of the home lobby: what is waiting for you today. The live
// community goal first while one runs (community/community-goal-card.tsx),
// then the Renown Major Update (today-season.tsx), the match you are in, your
// daily punch-in, the bonus event, your service record (lobby-record.tsx),
// your contracts, your season pass and the news. It scrolls inside itself,
// never the page.

import type { LiveMatch, PortalSnapshot } from "@renown/game-data";
import { findMapById } from "@renown/game-data";

import { CommunityGoalCard } from "../community/community-goal-card";
import type { GoalFeed } from "../community/goal-card-pick";
import { AnnouncementBanner } from "../notifications/announcement-banner";
import { formatMultiplier } from "../playlist-data";
import { BirthdayNotice } from "../portal/birthday-view";
import { BoardContracts } from "../portal/board-contracts";
import { DailyDutyNotice } from "../portal/daily-duty";
import { formatNumber, Meter, passRewardName } from "../portal/shared";
import { XpromoBanner } from "../xpromo";
import { LobbyRecord } from "./lobby-record";
import { TodaySeason } from "./today-season";

export function LobbyOrders({
	authenticated,
	closed,
	goals,
	live,
	onClose,
	onOpenLive,
	onOpenPass,
	onOpenTab,
	onPickMissions,
	recordReady,
	snapshot,
}: {
	authenticated: boolean;
	/** True before the servers open: a guest enlists, nobody plays. */
	closed: boolean;
	/** The community goals as the lobby asked for them (use-community-goals.ts). */
	goals: GoalFeed;
	/** The match the signed-in player is in right now, if any. */
	live: LiveMatch | null;
	/** Closes the panel where it opens over the lobby (a narrow screen). */
	onClose: () => void;
	/** Opens the live board of the match you are in (live-sheet.tsx). */
	onOpenLive: () => void;
	onOpenPass: () => void;
	onOpenTab: (tab: "contracts" | "inventory") => void;
	/** Opens the mission picker over the lobby (the service record's first-mission button). */
	onPickMissions: () => void;
	/** False until the record on screen is this visitor's own. */
	recordReady: boolean;
	snapshot: PortalSnapshot;
}) {
	const progress = snapshot.progression;
	const event = snapshot.featuredEvent;
	const nextReward = snapshot.seasonPassRewards.find(
		(reward) => reward.level === progress.seasonPassLevel + 1
	);
	return (
		<div className="lb-orders">
			<header className="lb-orders__head">
				<h2>Today</h2>
				<button
					className="rn-btn rn-btn--sm lb-orders__close"
					onClick={onClose}
					type="button"
				>
					Close
				</button>
			</header>
			<div className="lb-orders__list">
				<CommunityGoalCard feed={goals} place="today" />
				<TodaySeason />
				{live ? (
					<button className="lb-live" onClick={onOpenLive} type="button">
						<span aria-hidden="true" className="lv-dot" />
						<span>
							<b>You are deployed</b>
							<small>
								{live.missionTitle} on{" "}
								{findMapById(live.mapId)?.label ?? live.serverLabel}, wave{" "}
								{live.wave}
							</small>
						</span>
						<span className="lb-live__go">Live board</span>
					</button>
				) : null}
				<BirthdayNotice
					authenticated={authenticated}
					name={snapshot.profile.displayName}
					onOpen={() => onOpenTab("inventory")}
				/>
				<DailyDutyNotice
					authenticated={authenticated}
					onOpen={() => onOpenTab("contracts")}
				/>
				{event.multiplier > 1 ? (
					<section aria-label="Bonus event" className="pl-event">
						<span className="rn-tag rn-tag--gold">
							{formatMultiplier(event.multiplier)} XP
						</span>
						<p>
							<b>{event.label}</b>
							{event.description}
						</p>
					</section>
				) : null}
				<LobbyRecord
					authenticated={authenticated}
					closed={closed}
					onPlay={onPickMissions}
					ready={recordReady}
					snapshot={snapshot}
				/>
				<section className="lb-block">
					<h3>
						Contracts
						<button
							className="rn-textlink"
							onClick={() => onOpenTab("contracts")}
							type="button"
						>
							All contracts
						</button>
					</h3>
					<BoardContracts
						authenticated={authenticated}
						limit={3}
						live={live}
						snapshot={snapshot}
					/>
				</section>
				{authenticated ? (
					<section className="lb-block lb-pass">
						<h3>
							Season pass
							<button
								className="rn-textlink"
								onClick={onOpenPass}
								type="button"
							>
								Open pass
							</button>
						</h3>
						<p>
							<b>
								Level {progress.seasonPassLevel} of{" "}
								{progress.seasonPassMaxLevel}
							</b>
							<span>
								{formatNumber(progress.seasonXp)} XP, next level at{" "}
								{formatNumber(progress.seasonXpToNext)}
							</span>
						</p>
						<Meter
							gold
							max={progress.seasonXpToNext - progress.seasonXpForLevel}
							value={progress.seasonXp - progress.seasonXpForLevel}
						/>
						<small>
							{nextReward
								? `Next reward at level ${nextReward.level}: ${passRewardName(nextReward.free)}`
								: "Every level is yours."}
						</small>
					</section>
				) : null}
				<AnnouncementBanner />
				{/* Shows only while a tentpole runs; closed per campaign. */}
				<XpromoBanner />
			</div>
		</div>
	);
}
