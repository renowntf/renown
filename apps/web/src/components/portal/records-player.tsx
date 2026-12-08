"use client";

// One merc's records: rank title, points and place, and every personal best
// with its place, its season best and its sum of best.

import type {
	Birthday,
	TimerPersonalBest,
	TimerPlayer,
	TimerRankingRow,
} from "@renown/game-data";
import {
	cleanBirthday,
	formatBirthday,
	serviceRecord,
	sumOfBest,
	TIMER_ALL_TIME,
} from "@renown/game-data";
import { ProfileCard } from "../cosmetics/profile-card";
import {
	lookOf,
	useCosmeticCatalog,
	usePlayerLook,
} from "../cosmetics/use-cosmetics";
import { ShareBar } from "../share-bar";
import { ShowcaseShelf } from "../showcase";
import {
	boardHref,
	formatRunDate,
	ordinal,
	parseTimerPlayer,
	periodLabel,
	recordsHref,
} from "../timer-view";
import { usePlayerShowcase } from "../use-showcase";
import { useTimerAnswer } from "../use-timer";
import { PlayerClassesAndWeapons } from "./classes-and-weapons";
import { PublicLoadout } from "./loadout-public";
import { ServiceMedal } from "./medal";
import { PlayerPrestige } from "./prestige-strip";
import { GauntletBestLine } from "./records-gauntlet";
import {
	Delta,
	PlaceCoin,
	RecordsLink,
	RecordsLoading,
	type RecordsShared,
	RecordsUnavailable,
	RunTime,
	TierTag,
	TrackChip,
} from "./records-parts";
import { EmptyState, formatNumber, Rule } from "./shared";
import { WeaponMasteryShelf } from "./weapon-mastery";

type ServedPlayer = TimerPlayer & {
	/** The date, only when the merc chose to show it. */
	birthday: Birthday | null;
	/** True on the merc's birthday week, date shown or not. */
	birthdayToday: boolean;
	serviceSince: string | null;
};

/** The player answer, plus the merc's first day with Renown when the API
 *  sends it (`serviceSince`), for their Years of service medal, and their
 *  birthday as far as they share it. */
function parseServedPlayer(value: unknown): ServedPlayer | null {
	const player = parseTimerPlayer(value);
	if (!player) {
		return null;
	}
	const extra = value as {
		birthday?: unknown;
		birthdayToday?: unknown;
		serviceSince?: unknown;
	};
	const since = extra.serviceSince;
	return {
		...player,
		birthday: cleanBirthday(extra.birthday),
		birthdayToday: extra.birthdayToday === true,
		serviceSince:
			typeof since === "string" && !Number.isNaN(Date.parse(since))
				? since
				: null,
	};
}

/** A balloon beside the name on the merc's birthday week. */
function BirthdayMark({
	birthday,
	today,
}: {
	birthday: Birthday | null;
	today: boolean;
}) {
	if (!today) {
		return null;
	}
	return (
		<p className="rc-birthday">
			<svg aria-hidden="true" viewBox="0 0 22 26">
				<path
					d="M11 17c1 3-2 5 0 9"
					fill="none"
					stroke="#3b2a1a"
					strokeWidth="1.2"
				/>
				<ellipse cx="11" cy="8.5" fill="#b8383b" rx="7.5" ry="8.5" />
				<path d="M9.5 16.8h3L11 18.6Z" fill="#7a2427" />
				<ellipse cx="8.3" cy="5.5" fill="#fff" opacity=".4" rx="1.8" ry="3" />
			</svg>
			{birthday
				? `Birthday week · ${formatBirthday(birthday)}`
				: "Birthday week"}
		</p>
	);
}

/** The merc's Years of service medal beside their name, from their first
 *  year on. Nothing in the first year. */
function ServiceMark({ since }: { since: string | null }) {
	const record = serviceRecord(since);
	if (!record?.badge) {
		return null;
	}
	return (
		<p className="rc-service">
			<ServiceMedal badge={record.badge} />
			<span>
				<b>{record.badge.name}</b>
				<small>
					With Renown since {new Date(record.since).getUTCFullYear()}
				</small>
			</span>
		</p>
	);
}

function Standing({
	label,
	row,
}: {
	label: string;
	row: TimerRankingRow | null;
}) {
	return (
		<div className="rn-panel rc-standing">
			<p className="rc-standing__label">{label}</p>
			{row ? (
				<>
					<p className="rc-standing__place">
						{ordinal(row.place)}
						<small>place</small>
					</p>
					<TierTag tierId={row.tierId} />
					<dl>
						<div>
							<dt>Points</dt>
							<dd>{formatNumber(row.points)}</dd>
						</div>
						<div>
							<dt>Records</dt>
							<dd>{row.records}</dd>
						</div>
						<div>
							<dt>Boards</dt>
							<dd>{row.runs}</dd>
						</div>
					</dl>
				</>
			) : (
				<p className="rc-standing__none">Not ranked yet</p>
			)}
		</div>
	);
}

function BestRow({
	best,
	seasonName,
}: {
	best: TimerPersonalBest;
	/** The current season in words (periodLabel). */
	seasonName: string;
}) {
	const sum =
		best.bestSegmentsMs.length > 0 ? sumOfBest(best.bestSegmentsMs) : null;
	const href = boardHref(best.missionId, best.track, {
		category: best.category,
	});
	return (
		<li className="rn-row rc-pb">
			<PlaceCoin place={best.place} />
			<span className="rn-row__name">
				<RecordsLink className="rc-pb__title" href={href}>
					{best.title}
				</RecordsLink>
				<small>
					<TrackChip track={best.track} />
					<span>
						{ordinal(best.place)} of {formatNumber(best.finishers)} ·{" "}
						{formatNumber(best.points)} pts
					</span>
				</small>
			</span>
			<span className="rc-pb__cell">
				<small>Best</small>
				<RecordsLink
					href={recordsHref({ kind: "run", runId: best.runId })}
					label={`Personal best ${best.title}, open the run`}
				>
					<RunTime ms={best.timeMs} />
				</RecordsLink>
				<small className="rc-pb__date">{formatRunDate(best.finishedAt)}</small>
			</span>
			<span className="rc-pb__cell">
				<small>{seasonName}</small>
				{best.seasonBestMs ? (
					<RunTime ms={best.seasonBestMs} />
				) : (
					<span className="rc-pb__none">No time</span>
				)}
			</span>
			<span className="rc-pb__cell">
				<small>Sum of best</small>
				{sum ? (
					<>
						<RunTime ms={sum} />
						{sum < best.timeMs ? <Delta ms={sum - best.timeMs} /> : null}
					</>
				) : (
					<span className="rc-pb__none">None</span>
				)}
			</span>
		</li>
	);
}

export function RecordsPlayer({
	shared,
	steamId,
}: {
	shared: RecordsShared;
	steamId: string;
}) {
	const { index, seasonId } = shared;
	const seasonName = periodLabel(seasonId, shared.season);
	const answer = useTimerAnswer(
		index.status === "ready" ? `/players/${encodeURIComponent(steamId)}` : null,
		parseServedPlayer
	);
	const hub = recordsHref({
		kind: "hub",
		period: TIMER_ALL_TIME,
		track: null,
		view: "missions",
	});
	const mine = steamId === shared.mySteamId;
	const showcase = usePlayerShowcase(steamId);
	const lookAnswer = usePlayerLook(steamId);
	const catalog = useCosmeticCatalog();

	if (index.status === "loading" || answer.status === "loading") {
		return <RecordsLoading />;
	}
	if (index.status !== "ready") {
		return <RecordsUnavailable status={index.status} />;
	}
	if (answer.status === "missing") {
		return (
			<>
				<nav aria-label="Records" className="rc-crumbs">
					<RecordsLink href={hub}>Records</RecordsLink>
					<span aria-hidden="true">/</span>
					<span>{mine ? "Your records" : "Merc"}</span>
				</nav>
				<EmptyState
					title={mine ? "You have no timed runs yet" : "No timed runs yet"}
				>
					<RecordsLink href={hub}>See the boards</RecordsLink>
				</EmptyState>
			</>
		);
	}
	if (answer.status !== "ready") {
		return <RecordsUnavailable status={answer.status} />;
	}

	const player = answer.data;
	const bests = player.personalBests.toSorted(
		(a, b) => a.place - b.place || a.title.localeCompare(b.title)
	);
	const records = bests.filter((best) => best.place === 1).length;
	const topTen = bests.filter((best) => best.place <= 10).length;

	return (
		<>
			<nav aria-label="Records" className="rc-crumbs">
				<RecordsLink href={hub}>Records</RecordsLink>
				<span aria-hidden="true">/</span>
				<span>{player.displayName}</span>
			</nav>

			<div className="lk-hero">
				<ProfileCard
					look={lookOf(
						{ displayName: player.displayName, steamId: player.steamId },
						lookAnswer.status === "ready" ? lookAnswer.data : undefined,
						catalog.status === "ready" ? catalog.data : []
					)}
					playEffect
					size="hero"
				/>
			</div>

			<header className="rc-dossier">
				<div className="rc-dossier__who">
					<h2>{player.displayName}</h2>
					{player.ranking ? <TierTag tierId={player.ranking.tierId} /> : null}
					<ServiceMark since={player.serviceSince} />
					<BirthdayMark
						birthday={player.birthday}
						today={player.birthdayToday}
					/>
					<p className="rc-dossier__line">
						{bests.length} personal best{bests.length === 1 ? "" : "s"} ·{" "}
						{records} world record{records === 1 ? "" : "s"} · {topTen} in a top
						ten
					</p>
					<GauntletBestLine steamId={player.steamId} />
				</div>
				<div className="rc-dossier__ranks">
					<Standing label="All time" row={player.ranking} />
					<Standing label={seasonName} row={player.seasonRanking} />
				</div>
			</header>
			<ShareBar
				className="rc-share"
				text={`${player.displayName}'s Mann vs. Machine records on Renown: ${bests.length} personal best${bests.length === 1 ? "" : "s"}, ${records} world record${records === 1 ? "" : "s"}`}
				title={`${player.displayName}'s records`}
			/>
			<PlayerPrestige season={shared.season} steamId={player.steamId} />

			{showcase && showcase.length > 0 ? (
				<section aria-label="Showcase" className="rc-showcase">
					<Rule>Showcase</Rule>
					<ShowcaseShelf keys={showcase} owner={player.displayName} />
				</section>
			) : null}

			<WeaponMasteryShelf steamId={player.steamId} />
			<PlayerClassesAndWeapons
				displayName={player.displayName}
				steamId={player.steamId}
			/>

			<PublicLoadout
				displayName={player.displayName}
				steamId={player.steamId}
			/>

			<section aria-label="Personal bests">
				<Rule>Personal bests</Rule>
				{bests.length > 0 ? (
					<ol className="rn-rows rc-pbs">
						{bests.map((best) => (
							<BestRow
								best={best}
								key={`${best.missionId}:${best.track}:${best.category}`}
								seasonName={seasonName}
							/>
						))}
					</ol>
				) : (
					<EmptyState title="No personal bests yet" />
				)}
			</section>
		</>
	);
}
