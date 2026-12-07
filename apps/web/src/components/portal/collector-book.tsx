"use client";

// The Collector's Book: every item there is to earn in Renown, printed as an
// album. An item you have earned sits in its mount in colour. One you still
// miss is a shadow with its number, and pointing at it says how to get it.
// The book only reads what the portal already knows: season contracts,
// season level, spells and tokens.

import type { PortalSnapshot } from "@renown/game-data";
import { collectorLevel } from "@renown/game-data";
import { useState } from "react";

import type { RobotLogMap } from "../use-robot-log";
import { ItemArt } from "./collector-book-art";
import { COSMETIC_WAIT, useBookChapters } from "./collector-book-cosmetics";
import { robotsChapter } from "./collector-book-enemies";
import {
	chapterItems,
	countOwned,
	nextUp,
	tone,
} from "./collector-book-helpers";
import { CollectorLevelCard } from "./collector-book-level";
import { medalsChapter } from "./collector-book-medals";
import { Mount, MountTip, SetBlock } from "./collector-book-mount";
import { spellsChapter } from "./collector-book-spells";
import { stampsChapter } from "./collector-book-stamps";
import { tokensChapter } from "./collector-book-tokens";
import type {
	BookItem,
	CollectorBookData,
	ComingChapter,
	TokenInventory,
} from "./collector-book-types";
import { RobotDossier, type RobotFile } from "./robot-dossier";
import { Meter } from "./shared";
import { useSlotTip } from "./slot-tip";

export {
	CollectorLevelCard,
	CollectorLevelSeal,
} from "./collector-book-level";
export type { CollectorBookData } from "./collector-book-types";

/** Chapters still at the printer. The cosmetics chapters (Hats, Paints,
 *  Unusuals) are printed from the Mann Co. Catalog: see collector-book-cosmetics. */
const COMING: readonly ComingChapter[] = [];

const BLANK_MOUNTS = 15;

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

	const tabs = [
		...chapters.map((entry) => entry.id),
		...COMING.map((entry) => entry.id),
	];
	const [chapterId, setChapterId] = useState(tabs[0] ?? "medals");
	const [turn, setTurn] = useState<"back" | "next">("next");
	const { hide, show, tip } = useSlotTip(250);
	const [file, setFile] = useState<RobotFile | null>(null);

	const shown = chapters.find((entry) => entry.id === chapterId);
	// A printed chapter with its items in. A cosmetics chapter still waiting
	// on the catalog shows its title page and empty mounts.
	const chapter = shown && !shown.status ? shown : undefined;
	const waiting = shown?.status ? COSMETIC_WAIT[shown.status] : null;
	const coming = COMING.find((entry) => entry.id === chapterId);
	const index = tabs.indexOf(chapterId);

	function open(id: string) {
		if (id === chapterId) {
			return;
		}
		setTurn(tabs.indexOf(id) > index ? "next" : "back");
		setChapterId(id);
		hide();
	}

	const items = chapter ? chapterItems(chapter) : [];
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
	const tipped = tip ? items.find((item) => item.id === tip.id) : undefined;
	const mounts = (list: readonly BookItem[], caption = false) =>
		list.map((item) => (
			<Mount
				caption={caption}
				item={item}
				key={item.id}
				onHide={hide}
				onOpen={(entry) => entry.robot && setFile(entry.robot)}
				onShow={show}
				tipId={tip?.id ?? null}
			/>
		));

	return (
		<section aria-label="Collector's Book" className="cb">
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
				<div aria-label="Chapters" className="cb-tabs" role="tablist">
					{chapters.map((entry) => {
						const all = chapterItems(entry);
						return (
							<button
								aria-selected={entry.id === chapterId}
								className={entry.id === chapterId ? "is-on" : ""}
								data-sound="item-paper"
								key={entry.id}
								onClick={() => open(entry.id)}
								role="tab"
								type="button"
							>
								{entry.label}
								{entry.status ? null : (
									<i>
										{countOwned(all)}/{all.length}
									</i>
								)}
							</button>
						);
					})}
					{COMING.map((entry) => (
						<button
							aria-selected={entry.id === chapterId}
							className={`is-coming ${entry.id === chapterId ? "is-on" : ""}`}
							data-sound="item-paper"
							key={entry.id}
							onClick={() => open(entry.id)}
							role="tab"
							type="button"
						>
							{entry.label}
						</button>
					))}
				</div>

				<div className="cb-spread" data-turn={turn} key={chapterId}>
					<div className="cb-page cb-page--title">
						<p className="rn-eyebrow">
							{shown
								? `Chapter ${index + 1} of ${chapters.length}`
								: "Not printed yet"}
						</p>
						<h3 className="cb-title">{shown?.label ?? coming?.label}</h3>
						<p className="cb-blurb">{shown?.blurb ?? coming?.blurb}</p>
						{shown?.notes?.map((line) => (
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
						) : (
							<p className="cb-blurb">
								{waiting?.line ??
									"This chapter is printed when its items reach the game. Coming later in Season 0."}
							</p>
						)}

						<div className="cb-foot">
							{full ? (
								<span className="rn-stamp cb-seal">Chapter complete</span>
							) : (
								<span className="cb-seal cb-seal--empty">
									{shown ? "Chapter seal" : "At the printer"}
								</span>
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
								{chapter.sets.map((set) => (
									<SetBlock key={set.id} set={set}>
										{set.columns ? (
											<div className="cb-columns">
												{set.columns.map((column) => (
													<div className="cb-column" key={column.label}>
														<span className="cb-column__head">
															{/* biome-ignore lint/performance/noImgElement: small local emblem */}
															<img
																alt=""
																height={40}
																src={column.icon}
																width={40}
															/>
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
						) : (
							<div className="cb-set cb-blank">
								<div aria-hidden="true" className="cb-grid">
									{Array.from({ length: BLANK_MOUNTS }).map((_, slot) => (
										<span className="cb-mount is-blank" key={`blank-${slot}`}>
											<span className="cb-mount__card" />
										</span>
									))}
								</div>
								<span className="rn-stamp cb-blank__stamp">
									{waiting?.stamp ?? "Coming later in Season 0"}
								</span>
							</div>
						)}
						<span aria-hidden="true" className="cb-folio">
							{index + 1}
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
			</div>

			{file ? <RobotDossier file={file} onClose={() => setFile(null)} /> : null}

			{tip && tipped ? (
				<MountTip authenticated={authenticated} item={tipped} tip={tip} />
			) : null}
		</section>
	);
}
