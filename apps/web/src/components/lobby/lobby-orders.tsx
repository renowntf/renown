"use client";

// The left side of the home lobby: what is waiting for you today. The live
// community goal first while one runs (community/community-goal-card.tsx),
// then the Renown Major Update (today-season.tsx), the match you are in, your
// daily punch-in, the surge event on every server (surge-notice.tsx), the
// bonus event, your service record (lobby-record.tsx),
// your contracts and the news. It scrolls inside itself,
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
import { XpromoBanner } from "../xpromo";
import { LobbyRecord } from "./lobby-record";
import { SurgeNotice } from "./surge-notice";
import { TodaySeason } from "./today-season";

export function LobbyOrders({
	authenticated,
	closed,
	goals,
	live,
	onClose,
	onOpenLive,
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
	/** Opens the live match page (/live) of the match you are in. */
	onOpenLive: () => void;
	onOpenTab: (tab: "contracts" | "inventory") => void;
	/** Opens the mission picker over the lobby (the service record's first-mission button). */
	onPickMissions: () => void;
	/** False until the record on screen is this visitor's own. */
	recordReady: boolean;
	snapshot: PortalSnapshot;
}) {
	const event = snapshot.featuredEvent;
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
								{live.missionTitle ? `${live.missionTitle} on ` : ""}
								{findMapById(live.mapId)?.label ?? live.serverLabel}, wave{" "}
								{live.wave}
							</small>
						</span>
						<span className="lb-live__go">Live match</span>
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
				<SurgeNotice />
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
				<AnnouncementBanner />
				{/* Shows only while a tentpole runs; closed per campaign. */}
				<XpromoBanner />
			</div>
		</div>
	);
}
