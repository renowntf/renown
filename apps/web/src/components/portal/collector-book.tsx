"use client";

// The Collector's Book: every item there is to earn in Renown, printed as an
// album. An item you have earned sits in its mount in colour. One you still
// miss is a pale print with its number, and pointing at it says how to get it.
// The book only reads what the portal already knows: season contracts,
// season level, spells and tokens.

import type { PortalSnapshot } from "@renown/game-data";
import { collectorLevel } from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";
import { useState } from "react";

import { ClassMark } from "../class-mark";
import { NewMark } from "../shell/new-mark";
import { useMarks } from "../shell/new-marks";
import { useTabSlide } from "../tab-slide";
import { useOneSheet } from "../use-one-sheet";
import type { RobotLogMap } from "../use-robot-log";
import { ItemArt } from "./collector-book-art";
import { useBookChapters } from "./collector-book-cosmetics";
import { robotsChapter } from "./collector-book-enemies";
import {
	chapterItems,
	countOwned,
	nextUp,
	tone,
} from "./collector-book-helpers";
import { CollectorLevelCard } from "./collector-book-level";
import { medalsChapter } from "./collector-book-medals";
import { ModeFilter, setsOfMode } from "./collector-book-mode-filter";
import type { BookMode } from "./collector-book-modes";
import { Mount, MountTip, SetBlock } from "./collector-book-mount";
import { spellsChapter } from "./collector-book-spells";
import { stampsChapter } from "./collector-book-stamps";
import { tokensChapter } from "./collector-book-tokens";
import type {
	BookItem,
	CollectorBookData,
	TokenColumn,
	TokenInventory,
} from "./collector-book-types";
import { bookThing } from "./new-things";
import { RobotDossier, type RobotFile } from "./robot-dossier";
import { Meter } from "./shared";
import { useSlotTip } from "./slot-tip";
import { stepsOf } from "./step-keys";

import "../../styles/book.css";
import "../../styles/robots/plates.css";

export {
	CollectorLevelCard,
	CollectorLevelSeal,
} from "./collector-book-level";
export type { CollectorBookData } from "./collector-book-types";

/** The whole book of one player, read from what the portal already holds. */
export function buildCollectorBook(
	snapshot: PortalSnapshot,
	inventory: TokenInventory,
	authenticated: boolean,
	/** The game's robot log, when the API has one. */
	robotLog: RobotLogMap | null = null,
	/** The merc's first day with Renown when the snapshot has none, such as
	 *  the day they enlisted. */
	enlistedAt: string | null = null
): CollectorBookData {
	const empty: TokenInventory = {};
	const chapters = [
		medalsChapter(
			snapshot,
			authenticated,
			snapshot.profile.serviceSince ?? enlistedAt
		),
		spellsChapter(
			authenticated
				? snapshot
				: {
						...snapshot,
						profile: {
							...snapshot.profile,
							ownedSpellItems: [],
							spellTokens: [],
						},
					}
		),
		tokensChapter(snapshot, authenticated ? inventory : empty),
		stampsChapter(snapshot, authenticated),
		robotsChapter(snapshot, authenticated, robotLog),
	];
	const all = chapters.flatMap(chapterItems);
	const points = all
		.filter((item) => item.owned)
		.reduce((sum, item) => sum + item.points, 0);
	return {
		chapters,
		collected: countOwned(all),
		level: collectorLevel(points),
		pointsTotal: all.reduce((sum, item) => sum + item.points, 0),
		total: all.length,
	};
}

/** The head of a token column: its class, or its weapon slot's icon. */
function ColumnMark({ column }: { column: TokenColumn }) {
	if (column.classId) {
		return <ClassMark classId={column.classId} named size={50} />;
	}
	return (
		// biome-ignore lint/performance/noImgElement: small local emblem
		<img alt="" height={40} src={column.icon} width={40} />
	);
}

export function CollectorBook({
	authenticated,
	book,
	owner,
	seasonName,
}: {
	authenticated: boolean;
	book: CollectorBookData;
	owner: string;
	/** The short name of the season in force, such as "Season 1". */
	seasonName: string;
}) {
	const chapters = useBookChapters(book, authenticated);
	// What came since the player last looked wears the game's "!": the item,
	// its set, its chapter tab (shell/new-marks.ts).
	const { fresh } = useMarks();
	const holdsNew = (list: readonly BookItem[]) =>
		fresh.size > 0 &&
		list.some((item) => item.owned && fresh.has(bookThing(item.id)));

	// Only chapters with items (printedChapters); the cosmetics chapters
	// (Hats, Paints, Unusuals) join once the Mann Co. Catalog lists items.
	const tabs = chapters.map((entry) => entry.id);
	const [asked, setChapterId] = useBackState<string>(
		"book:chapter",
		tabs[0] ?? "medals"
	);
	const chapterId = tabs.includes(asked) ? asked : (tabs[0] ?? asked);
	const [turn, setTurn] = useState<"back" | "next">("next");
	const tips = useSlotTip(250);
	const { hide, show, tip } = tips;
	const { open: openFile, sheet, turn: turnFile } = useOneSheet<RobotFile>();
	// The Map stamps and Enemies chapters read one game mode at a time.
	const [mode, setMode] = useState<BookMode | null>(null);

	const index = tabs.indexOf(chapterId);

	function open(id: string) {
		if (id === chapterId) {
			return;
		}
		setTurn(tabs.indexOf(id) > index ? "next" : "back");
		setChapterId(id);
		setMode(null);
		hide();
	}

	const slide = useTabSlide({ ids: tabs, onPick: open, value: chapterId });
	const chapter = chapters.find((entry) => entry.id === chapterId);
	const items = chapter ? chapterItems(chapter) : [];
	// A mode this chapter has no entry of (after going back to another
	// chapter) filters nothing.
	const shownMode = items.some((item) => mode && item.modes?.includes(mode))
		? mode
		: null;
	// The robots of the page in its order: a phone goes from file to file.
	const files = (chapter ? setsOfMode(chapter.sets, shownMode) : [])
		.flatMap((set) =>
			set.columns ? set.columns.flatMap((column) => column.items) : set.items
		)
		.flatMap((item) => item.robot ?? []);
	const tipped = tip ? items.find((item) => item.id === tip.id) : undefined;
	const mounts = (list: readonly BookItem[], caption = false) =>
		list.map((item) => (
			<Mount
				caption={caption}
				fresh={item.owned && fresh.has(bookThing(item.id))}
				item={item}
				key={item.id}
				onHide={hide}
				onOpen={(entry) => entry.robot && openFile(entry.robot)}
				onShow={show}
				thing={bookThing(item.id)}
				tipId={tip?.id ?? null}
			/>
		));

	/** One chapter on its two pages. */
	const spreadOf = (id: string) => {
		const chapter = chapters.find((entry) => entry.id === id);
		const place = tabs.indexOf(id) + 1;
		const items = chapter ? chapterItems(chapter) : [];
		// The page beside is the whole chapter, as it opens.
		const pageMode = id === chapterId ? shownMode : null;
		const next = chapter ? nextUp(chapter) : [];
		let nextTitle = "Start here";
		if (authenticated) {
			nextTitle = next.some((item) => item.progress)
				? "Closest to done"
				: "Next to find";
		}
		if (authenticated && chapter?.cosmetic) {
			nextTitle = next.some((item) => item.cost !== undefined)
				? "Cheapest next"
				: "Next to earn";
		}
		const got = countOwned(items);
		const full = items.length > 0 && got === items.length;
		return (
			<div className="cb-spread" data-turn={turn} key={id} {...slide.pane(id)}>
				<div className="cb-page cb-page--title">
					<p className="rn-eyebrow">
						Chapter {place} of {chapters.length}
					</p>
					<h3 className="cb-title">{chapter?.label}</h3>
					<p className="cb-blurb">{chapter?.blurb}</p>
					{chapter?.notes?.map((line) => (
						<p className="cb-blurb cb-cos-note" key={line}>
							{line}
						</p>
					))}

					{chapter ? (
						<>
							<div className="cb-count">
								<b>{got}</b>
								<span>of {items.length} collected</span>
							</div>
							<Meter max={items.length} value={got} />
							<ul className="cb-contents">
								{chapter.sets.map((set) => (
									<li key={set.id}>
										<span>{set.title}</span>
										<b>
											{countOwned(set.items)}/{set.items.length}
										</b>
									</li>
								))}
							</ul>
							{full ? null : (
								<div className="cb-next">
									<h4>{nextTitle}</h4>
									<ul>
										{next.map((item) => (
											<li key={item.id}>
												<span className="cb-next__art">
													<ItemArt item={item} />
												</span>
												<span className="cb-next__text">
													<b>{item.label}</b>
													<small>{item.how}</small>
													{authenticated && item.progress ? (
														<Meter
															max={item.progress.goal}
															value={item.progress.value}
														/>
													) : null}
												</span>
											</li>
										))}
									</ul>
								</div>
							)}
						</>
					) : null}

					<div className="cb-foot">
						{full ? (
							<span className="rn-stamp cb-seal">Chapter complete</span>
						) : (
							<span className="cb-seal cb-seal--empty">Chapter seal</span>
						)}
						<p className="cb-owner">
							{authenticated
								? `This book belongs to ${owner}`
								: "Sign in with Steam to put your name in this book"}
						</p>
					</div>
				</div>

				<div className="cb-page cb-page--mounts">
					{chapter ? (
						<>
							<ModeFilter
								items={items}
								mode={pageMode}
								onPick={(picked) => {
									setMode(picked);
									hide();
								}}
							/>
							{setsOfMode(chapter.sets, pageMode).map((set) => (
								<SetBlock fresh={holdsNew(set.items)} key={set.id} set={set}>
									{set.columns ? (
										<div className="cb-columns">
											{set.columns.map((column) => (
												<div className="cb-column" key={column.label}>
													<span className="cb-column__head">
														<ColumnMark column={column} />
														<b>{column.label}</b>
													</span>
													{mounts(column.items)}
												</div>
											))}
											{set === chapter.sets.at(-1) && chapter.key ? (
												<aside className="cb-key">
													<h4>The four tiers</h4>
													<ul>
														{chapter.key.map((tier) => (
															<li key={tier.label} style={tone(tier.color)}>
																<b>{tier.label}</b>
																<span>{tier.from}</span>
															</li>
														))}
													</ul>
													{chapter.note ? <p>{chapter.note}</p> : null}
												</aside>
											) : null}
										</div>
									) : (
										<div
											className={
												chapter.cosmetic ? "cb-grid cb-cos-grid" : "cb-grid"
											}
										>
											{mounts(set.items, true)}
										</div>
									)}
								</SetBlock>
							))}
						</>
					) : null}
					<span aria-hidden="true" className="cb-folio">
						{place}
					</span>
				</div>

				<span aria-hidden="true" className="cb-emboss">
					Mann Co. · {seasonName}
				</span>
				<span aria-hidden="true" className="cb-rings">
					<i />
					<i />
					<i />
				</span>
			</div>
		);
	};

	return (
		<section
			aria-label="Collector's Book"
			className="cb"
			data-guest={authenticated ? undefined : ""}
		>
			<header className="cb-top">
				<div>
					<p className="rn-eyebrow">Mann Co. Collector's Book</p>
					<h2>Everything there is to earn</h2>
				</div>
				<CollectorLevelCard
					collected={book.collected}
					level={book.level}
					total={book.total}
				/>
			</header>

			<div className="cb-book">
				<div
					aria-label="Chapters"
					className="cb-tabs"
					ref={slide.row}
					role="tablist"
				>
					{chapters.map((entry) => {
						const all = chapterItems(entry);
						return (
							<button
								aria-selected={entry.id === slide.open}
								className={entry.id === slide.open ? "is-on" : ""}
								data-sound="item-paper"
								key={entry.id}
								onClick={() => open(entry.id)}
								role="tab"
								type="button"
							>
								{entry.label}
								<i>
									{countOwned(all)}/{all.length}
								</i>
								{holdsNew(all) ? <NewMark className="rn-new--section" /> : null}
							</button>
						);
					})}
				</div>

				{slide.shown.map(spreadOf)}
			</div>

			{sheet ? (
				<RobotDossier
					file={sheet.of}
					key={sheet.key}
					onClose={sheet.close}
					steps={stepsOf(
						files,
						(file) => file.robot.id === sheet.of.robot.id,
						turnFile
					)}
				/>
			) : null}

			{tip && tipped ? (
				<MountTip authenticated={authenticated} item={tipped} tips={tips} />
			) : null}
		</section>
	);
}
