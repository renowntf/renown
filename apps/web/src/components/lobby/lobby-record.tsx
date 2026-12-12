"use client";

// Your service record in the lobby's Today list (lobby-orders.tsx): season
// level with its badge and rank name, the XP bar to the next level, career
// level and prestige, stars this season, missions cleared and best wave,
// with the way to Top Mercs. The same parts as the board's record
// (portal/service-record.tsx), cut to the list's width (styles/
// lobby-record.css). XP the website granted and no game server has paid
// yet shows beside the XP bar as waiting. A guest sees the steps to start
// one, a merc with no games the way to a first mission (with their season
// level when XP waits for it), and nothing shows numbers before the record
// has loaded.

import type { LevelsAnswer, PortalSnapshot } from "@renown/game-data";
import Link from "next/link";
import type { ReactNode } from "react";

import { useWayIn } from "../board-gate";
import { LEADERBOARDS_ROUTE } from "../portal/portal-routes";
import { PrestigeStrip } from "../portal/prestige-strip";
import { RecordGuest, RecordRank, RecordTally } from "../portal/service-record";
import { hasServiceRecord } from "../portal/service-record-xp";
import { SkelBar, SkelFrame } from "../skeleton-bars";
import { useLevels } from "../use-levels";

import "../../styles/lobby-record.css";

const TITLE_ID = "lb-record-title";

/** The panel while the record is on its way: its shape, no numbers. */
function RecordWait() {
	return (
		<SkelFrame className="lb-record__wait" label="Loading your service record">
			<div className="lb-record__ghost">
				<SkelBar height={64} round width="64px" />
				<div>
					<SkelBar width="45%" />
					<SkelBar height={22} width="75%" />
					<SkelBar />
				</div>
			</div>
			<div className="lb-record__ghost-row">
				<SkelBar height={34} />
				<SkelBar height={34} />
				<SkelBar height={34} />
			</div>
		</SkelFrame>
	);
}

/** A signed-in merc who has not played yet: the way to a first mission. */
function RecordFirst({ onPlay }: { onPlay: () => void }) {
	return (
		<div className="lb-record__first">
			<p>
				<b>No missions yet</b>
				<span>
					Clear your first mission to start your season level, XP and stars.
				</span>
			</p>
			<button
				className="rn-btn rn-btn--gold rn-btn--sm"
				onClick={onPlay}
				type="button"
			>
				Pick a mission
			</button>
		</div>
	);
}

export interface LobbyRecordProps {
	authenticated: boolean;
	/** True before the servers open: a guest enlists, nobody plays. */
	closed: boolean;
	/** Opens the mission picker. */
	onPlay: () => void;
	/** False until the record on screen is this visitor's own. */
	ready: boolean;
	snapshot: PortalSnapshot;
}

/** The panel for one record; prestige and stars show once `levels` is in. */
export function LobbyRecordPanel({
	authenticated,
	closed,
	levels,
	onPlay,
	ready,
	snapshot,
	statsOpen,
}: LobbyRecordProps & {
	/** Prestige and season stars (GET /api/renown/levels); null until in. */
	levels: LevelsAnswer | null;
	/** True while the leaderboards on Records have a board to show (board-gate.tsx): the
	 * Top mercs link shows only then, never as a way to a 404. */
	statsOpen: boolean;
}) {
	const progress = snapshot.progression;
	let body: ReactNode;
	if (!ready) {
		body = <RecordWait />;
	} else if (!authenticated) {
		body = <RecordGuest closed={closed} snapshot={snapshot} />;
	} else if (hasServiceRecord(progress)) {
		body = (
			<div className="lb-record__card">
				<RecordRank progress={progress} />
				<RecordTally progress={progress} />
				{levels ? (
					<PrestigeStrip answer={levels} running={snapshot.season} />
				) : null}
			</div>
		);
	} else if (progress.pendingXp > 0) {
		// No game yet, but website XP waits for the first one: the level it
		// goes into, and the way to that game.
		body = (
			<div className="lb-record__card">
				<RecordRank progress={progress} />
				<button
					className="rn-btn rn-btn--gold rn-btn--sm lb-record__play"
					onClick={onPlay}
					type="button"
				>
					Pick a mission
				</button>
			</div>
		);
	} else {
		body = <RecordFirst onPlay={onPlay} />;
	}
	return (
		<section
			aria-labelledby={TITLE_ID}
			className="lb-block lb-record"
			data-testid="lobby-record"
		>
			<h3 id={TITLE_ID}>
				Service record
				{statsOpen ? (
					<Link className="rn-textlink" href={LEADERBOARDS_ROUTE}>
						Top mercs
					</Link>
				) : null}
			</h3>
			{body}
		</section>
	);
}

/** The signed-in merc's record, with prestige and stars as MyPrestige reads them. */
export function LobbyRecord(props: LobbyRecordProps) {
	const levels = useLevels(props.authenticated);
	const statsOpen = useWayIn(LEADERBOARDS_ROUTE);
	return <LobbyRecordPanel {...props} levels={levels} statsOpen={statsOpen} />;
}
