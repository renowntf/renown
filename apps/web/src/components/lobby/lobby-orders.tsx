"use client";

// The left side of the home lobby: what is waiting for you today. The live
// community goal first while one runs (community/community-goal-card.tsx),
// then the Renown Major Update (today-season.tsx), the match you are in, your
// daily punch-in, the bonus event, your service record (lobby-record.tsx),
// your contracts and the news. It scrolls inside itself, never the page.
// The surge event on every server is on the order sheet (surge-ticket.tsx).
//
// A wide screen has it down the left; a tablet opens it over the lobby from
// its Today button (styles/lobby-today.css), both as they always were. A
// phone opens it as the site's bottom drawer (the shared Credenza), which
// closes it on Escape, a tap outside, a swipe down and its Close button.

import type { LiveMatch, PortalSnapshot } from "@renown/game-data";
import { aotMissionSide, findMapById } from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaMode,
} from "@renown/ui/components/credenza";

import { CommunityGoalCard } from "../community/community-goal-card";
import type { GoalFeed } from "../community/goal-card-pick";
import { FundingLine } from "../funding-line";
import { AnnouncementBanner } from "../notifications/announcement-banner";
import { formatMultiplier } from "../playlist-data";
import { AotTags } from "../portal/aot-tags";
import { BirthdayNotice } from "../portal/birthday-notice";
import { BoardContracts } from "../portal/board-contracts";
import { DailyDutyNotice } from "../portal/duty-notice";
import type { PortalRecord } from "../record-state";
import { XpromoBanner } from "../xpromo";
import { LobbyRecord } from "./lobby-record";
import { TodaySeason } from "./today-season";

interface TodayProps {
	authenticated: boolean;
	/** True before the servers open: a guest enlists, nobody plays. */
	closed: boolean;
	/** The community goals as the lobby asked for them (use-community-goals.ts). */
	goals: GoalFeed;
	/** The match the signed-in player is in right now, if any. */
	live: LiveMatch | null;
	/** Opens the live match page (/live) of the match you are in. */
	onOpenLive: () => void;
	onOpenTab: (tab: "contracts" | "inventory") => void;
	/** Opens the mission picker over the lobby (the service record's first-mission button). */
	onPickMissions: () => void;
	/** Whether the record on screen is this visitor's own yet. */
	record: PortalRecord;
	snapshot: PortalSnapshot;
}

export function LobbyOrders({
	onOpenChange,
	open,
	...today
}: TodayProps & {
	/** Opens and closes it where it opens over the lobby (a narrow screen). */
	onOpenChange: (open: boolean) => void;
	/** True while it is open over the lobby; a wide screen always shows it. */
	open: boolean;
}) {
	return (
		<Credenza desktop="inline" onOpenChange={onOpenChange} open={open}>
			<TodayPanel onClose={() => onOpenChange(false)} today={today} />
		</Credenza>
	);
}

/** The panel in its container: the drawer on a phone, its own box wider. */
function TodayPanel({
	onClose,
	today,
}: {
	onClose: () => void;
	today: TodayProps;
}) {
	const list = <TodayList {...today} />;
	if (useCredenzaMode() === "drawer") {
		return (
			<CredenzaContent
				className="lb-today"
				header={
					<header className="lb-orders__head">
						<CredenzaTitle>Today</CredenzaTitle>
						<CredenzaClose className="rn-btn rn-btn--sm lb-orders__close">
							Close
						</CredenzaClose>
					</header>
				}
			>
				{list}
				<FundingLine />
			</CredenzaContent>
		);
	}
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
			{list}
			<FundingLine />
		</div>
	);
}

function TodayList({
	authenticated,
	closed,
	goals,
	live,
	onOpenLive,
	onOpenTab,
	onPickMissions,
	record,
	snapshot,
}: TodayProps) {
	const event = snapshot.featuredEvent;
	return (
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
							{findMapById(live.mapId)?.label ?? "the match"}, wave {live.wave}
						</small>
						<AotTags side={aotMissionSide(live)} size="sm" />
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
				record={record}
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
					authenticated={authenticated && record.state === "ready"}
					limit={3}
					live={live}
					snapshot={snapshot}
				/>
			</section>
			<AnnouncementBanner />
			{/* Shows only while a tentpole runs; closed per campaign. */}
			<XpromoBanner />
		</div>
	);
}
