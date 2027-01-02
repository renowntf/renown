"use client";

// One merc's records: rank title, points and place, and every personal best
// with its place, its season best and its sum of best.

import type {
	Birthday,
	TimerPersonalBest,
	TimerPlayer,
} from "@renown/game-data";
import {
	cleanBirthday,
	formatBirthday,
	serviceRecord,
	sumOfBest,
	TIMER_ALL_TIME,
	TIMER_CATEGORY_LABELS,
} from "@renown/game-data";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { type PublicLinks, parsePublicLinks } from "@/lib/account-links";
import { useTimeZone } from "@/lib/time-zone/store";
import { Board } from "../board-gate";
import { ProfileCard } from "../cosmetics/profile-card";
import {
	lookOf,
	useCosmeticCatalog,
	usePlayerLook,
	usePlayerPicture,
} from "../cosmetics/use-cosmetics";
import { usePlayerCreator } from "../creators/creators-api";
import { ProfileHero } from "../profile-hero/profile-hero";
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
import { usePlayerLevelsLoad } from "../use-levels";
import { usePlayerStatSheet } from "../use-mvm-stats";
import { usePlayerShowcase } from "../use-showcase";
import { useTimerAnswer } from "../use-timer";
import { usePlayerWeaponMastery } from "../use-weapon-mastery";
import { CareerCanteens } from "./canteens";
import { ClassStats } from "./class-stats";
import { PlayerClassesAndWeapons } from "./classes-and-weapons";
import { CreatorShelf } from "./creator-shelf";
import { HeldTitles } from "./honors";
import { PublicLoadout } from "./loadout-public";
import { ServiceMedal } from "./painted-medals";
import { PlayerPrestige } from "./prestige-strip";
import { GauntletBestLine } from "./records-gauntlet";
import { HeldBlocks } from "./records-held";
import {
	Delta,
	PlaceCoin,
	RecordsLink,
	type RecordsShared,
	RunTime,
	TrackChip,
} from "./records-parts";
import { Standing } from "./records-standing";
import { firstWait, RecordsWait } from "./records-wait";
import { RunSplits } from "./records-waves";
import { formatNumber, Rule } from "./shared";
import { WeaponMasteryShelf } from "./weapon-mastery";

import "../../styles/birthday/balloon.css";
import "../../styles/records.css";

type ServedPlayer = TimerPlayer & {
	/** The date, only when the merc chose to show it. */
	birthday: Birthday | null;
	/** True on the merc's birthday week, date shown or not. */
	birthdayToday: boolean;
	/** The merc's linked GitHub name (a Discord name is never public). */
	links: PublicLinks;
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
		links?: unknown;
		serviceSince?: unknown;
	};
	const since = extra.serviceSince;
	return {
		...player,
		birthday: cleanBirthday(extra.birthday),
		birthdayToday: extra.birthdayToday === true,
		links: parsePublicLinks(extra.links),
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

/** The Contributor medal beside the name: a linked GitHub account with a
 *  merged pull request in renowntf/renown. */
function ContributorMark({ links }: { links: PublicLinks }) {
	if (!links.github?.contributor) {
		return null;
	}
	return (
		<p className="rc-service rc-contributor" data-testid="profile-contributor">
			<svg
				aria-hidden="true"
				className="rc-contributor__medal"
				viewBox="0 0 46 46"
			>
				<circle cx="23" cy="23" fill="#3b2a1a" r="22" />
				<circle
					cx="23"
					cy="23"
					fill="none"
					r="18.5"
					stroke="#d9a441"
					strokeWidth="2.5"
				/>
				<path
					d="M9 23h8M29 23h8"
					stroke="#d9a441"
					strokeLinecap="round"
					strokeWidth="3"
				/>
				<circle
					cx="23"
					cy="23"
					fill="none"
					r="5.5"
					stroke="#f2e3c0"
					strokeWidth="3"
				/>
			</svg>
			<span>
				<b>Contributor</b>
				<small>Has code in Renown</small>
			</span>
		</p>
	);
}

/** The merc's linked GitHub name under their name. */
function LinkedNames({ links }: { links: PublicLinks }) {
	if (!links.github) {
		return null;
	}
	return (
		<p className="rc-links" data-testid="profile-links">
			<a
				href={`https://github.com/${encodeURIComponent(links.github.login)}`}
				rel="noopener noreferrer"
				target="_blank"
			>
				<small>GitHub</small>
				{links.github.login}
			</a>
		</p>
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
	const zone = useTimeZone();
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
						{TIMER_CATEGORY_LABELS[best.category]} · {ordinal(best.place)} of{" "}
						{formatNumber(best.finishers)} · {formatNumber(best.points)} pts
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
				<small className="rc-pb__date">
					{formatRunDate(best.finishedAt, zone)}
				</small>
			</span>
			{/* A cell with no time is blank, its label too. */}
			<span className="rc-pb__cell">
				{best.seasonBestMs ? (
					<>
						<small>{seasonName}</small>
						<RunTime ms={best.seasonBestMs} />
					</>
				) : null}
			</span>
			<span className="rc-pb__cell">
				{sum ? (
					<>
						<small>Sum of best</small>
						<RunTime ms={sum} />
						{sum < best.timeMs ? <Delta ms={sum - best.timeMs} /> : null}
					</>
				) : null}
			</span>
			<RunSplits run={best} />
		</li>
	);
}

/** The merc's timed runs in one line; a merc with none has no line. */
function TimedLine({
	bests,
	records,
	topTen,
}: {
	bests: number;
	records: number;
	topTen: number;
}) {
	if (bests === 0) {
		return null;
	}
	return (
		<p className="rc-dossier__line">
			{bests} personal best{bests === 1 ? "" : "s"} · {records} world record
			{records === 1 ? "" : "s"} · {topTen} in a top ten
		</p>
	);
}

function shareText(name: string, bests: number, records: number): string {
	if (bests === 0) {
		return `${name} on Renown`;
	}
	return `${name}'s Mann vs. Machine records on Renown: ${bests} personal best${bests === 1 ? "" : "s"}, ${records} world record${records === 1 ? "" : "s"}`;
}

/** The blocks under the card, together once every answer of theirs is in
 *  (records-held.tsx), the merc's levels too. */
function PlayerSections({
	children,
	ready,
	steamId,
}: {
	children: ReactNode;
	/** The answers the page itself asked for are in. */
	ready: boolean;
	steamId: string;
}) {
	const levels = usePlayerLevelsLoad(steamId);
	return <HeldBlocks ready={ready && levels.done}>{children}</HeldBlocks>;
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
	// Asked with the merc's own answer, so the blocks under the card are in
	// soon after it (the levels are read again where they show, one fetch).
	const { done: showcaseDone, slots: showcase } = usePlayerShowcase(steamId);
	const weapons = usePlayerWeaponMastery(steamId);
	const sheet = usePlayerStatSheet(steamId);
	const { creator, done: creatorDone } = usePlayerCreator(steamId);
	usePlayerLevelsLoad(steamId);
	const lookAnswer = usePlayerLook(steamId);
	const picture = usePlayerPicture(steamId);
	const catalog = useCosmeticCatalog();

	// A merc Renown does not know has no page: it ends on the not-found page,
	// as its address does from the server (lib/records-gate.ts).
	if (answer.status === "missing") {
		notFound();
	}
	if (answer.status !== "ready") {
		const wait = firstWait(index, answer);
		return <RecordsWait load={wait} what="this merc's records" />;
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

			<div className="ph-face">
				<div className="lk-hero">
					<ProfileCard
						livePicture
						look={lookOf(
							{
								avatarUrl: picture,
								displayName: player.displayName,
								steamId: player.steamId,
							},
							lookAnswer.status === "ready" ? lookAnswer.data : undefined,
							catalog.status === "ready" ? catalog.data : []
						)}
						playEffect
						size="hero"
					/>
				</div>
				<ProfileHero
					key={`hero:${player.steamId}`}
					own={shared.authenticated && shared.mySteamId === player.steamId}
					player={player}
					sheet={sheet}
				/>
			</div>

			<header className="rc-dossier">
				<div className="rc-dossier__who">
					{/* The card above is the heading: it shows the name and rank. */}
					<h2 className="sr-only">{player.displayName}</h2>
					<HeldTitles all steamId={steamId} />
					<ServiceMark since={player.serviceSince} />
					<ContributorMark links={player.links} />
					<BirthdayMark
						birthday={player.birthday}
						today={player.birthdayToday}
					/>
					<LinkedNames links={player.links} />
					<TimedLine bests={bests.length} records={records} topTen={topTen} />
					<GauntletBestLine sheet={sheet} />
				</div>
				{player.ranking || player.seasonRanking ? (
					<Standing
						allTime={player.ranking}
						season={player.seasonRanking}
						seasonName={seasonName}
					/>
				) : null}
			</header>
			<ShareBar
				className="rc-share"
				text={shareText(player.displayName, bests.length, records)}
				title={`${player.displayName}'s records`}
			/>
			<PlayerSections
				key={steamId}
				ready={
					showcaseDone &&
					weapons.done &&
					creatorDone &&
					sheet.status !== "loading"
				}
				steamId={player.steamId}
			>
				<PlayerPrestige season={shared.season} steamId={player.steamId} />

				{showcase && showcase.length > 0 ? (
					<section aria-label="Showcase" className="rc-showcase">
						<Rule>Showcase</Rule>
						<ShowcaseShelf keys={showcase} owner={player.displayName} />
					</section>
				) : null}

				<CreatorShelf creator={creator} />
				<WeaponMasteryShelf answer={weapons.answer} />
				<PlayerClassesAndWeapons
					displayName={player.displayName}
					steamId={player.steamId}
				/>

				<ClassStats load={sheet} season={shared.season} />
				{sheet.status === "ready" && sheet.data.canteens ? (
					<Board kind="mvmStats" rows={[sheet.data.canteens]}>
						<CareerCanteens canteens={sheet.data.canteens} />
					</Board>
				) : null}

				<PublicLoadout
					displayName={player.displayName}
					steamId={player.steamId}
				/>

				<Board kind="timer" rows={bests}>
					<section aria-label="Personal bests">
						<Rule>Personal bests</Rule>
						<ol className="rn-rows rc-pbs">
							{bests.map((best) => (
								<BestRow
									best={best}
									key={`${best.missionId}:${best.track}:${best.category}`}
									seasonName={seasonName}
								/>
							))}
						</ol>
					</section>
				</Board>
			</PlayerSections>
		</>
	);
}
