"use client";

// Your service record in the lobby's Today list (lobby-orders.tsx): season
// level with its badge and rank name, the XP bar to the next level, career
// level and prestige, stars this season, missions cleared and best wave,
// with the way to Top Mercs. The same parts as the board's record
// (portal/service-record.tsx), cut to the list's width (styles/
// lobby-record.css). A guest sees the steps to start one, a merc with no
// games the way to a first mission (under their season level once they have
// XP from the site), and nothing shows numbers before the record has loaded.
// A record that did not load says so, with another try.

import type { PortalSnapshot } from "@renown/game-data";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { ReactNode } from "react";

import { useWayIn } from "../board-gate";
import { LEADERBOARDS_ROUTE } from "../portal/portal-routes";
import { RecordWait } from "../portal/record-wait";
import { RecordGuest, RecordRank, RecordTally } from "../portal/service-record";
import { hasPlayed, hasXp } from "../portal/service-record-xp";
import { type PortalRecord, recordFailed } from "../record-state";
import { SkelBar, SkelFrame } from "../skeleton-bars";

import "../../styles/lobby-record.css";

// Prestige and stars wait for the levels answer anyway, and reading it takes
// the whole weapon list: they load with the record of a merc who has played,
// not with everybody's first page.
const MyPrestige = dynamic(() =>
	import("../portal/prestige-strip").then((m) => m.MyPrestige)
);

const TITLE_ID = "lb-record-title";

/** The panel while the record is on its way: its shape, no numbers. */
function RecordLoading() {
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
	/** Whether the record on screen is this visitor's own yet. */
	record: PortalRecord;
	snapshot: PortalSnapshot;
}

/** The panel for one record. */
export function LobbyRecordPanel({
	authenticated,
	closed,
	onPlay,
	prestige,
	record,
	snapshot,
	statsOpen,
}: LobbyRecordProps & {
	/** Prestige and season stars, under the record of a merc who has played. */
	prestige: ReactNode;
	/** True while the leaderboards on Records have a board to show (board-gate.tsx): the
	 * Top mercs link shows only then, never as a way to a 404. */
	statsOpen: boolean;
}) {
	const progress = snapshot.progression;
	let body: ReactNode;
	if (recordFailed(record.state)) {
		body = <RecordWait record={record} what="your service record" />;
	} else if (record.state === "loading") {
		body = <RecordLoading />;
	} else if (!authenticated) {
		body = <RecordGuest closed={closed} snapshot={snapshot} />;
	} else if (hasPlayed(progress)) {
		body = (
			<div className="lb-record__card">
				<RecordRank progress={progress} />
				<RecordTally progress={progress} />
				{prestige}
			</div>
		);
	} else if (hasXp(progress)) {
		// XP from the site and no game yet: their level, and the way to a
		// first mission in place of a tally of zeros.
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

/** The signed-in merc's record, with their prestige and stars. */
export function LobbyRecord(props: LobbyRecordProps) {
	const statsOpen = useWayIn(LEADERBOARDS_ROUTE);
	return (
		<LobbyRecordPanel
			{...props}
			prestige={
				<MyPrestige
					authenticated={props.authenticated}
					season={props.snapshot.season}
				/>
			}
			statsOpen={statsOpen}
		/>
	);
}
