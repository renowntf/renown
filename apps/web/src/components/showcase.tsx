"use client";

// The profile showcase: six glass cases on a felt shelf, each holding one
// thing the merc chose to show off, with a brass plaque under it. The editor
// lists everything earned (achievement coins, medals, badges, robots, map
// stamps, mastery shields, spells, the Collector seal) to pick from.

import type { PortalSnapshot, ShowcaseItem } from "@renown/game-data";
import {
	ACHIEVEMENT_TIERS,
	ACHIEVEMENTS,
	CLASS_MASTERY,
	findMapById,
	getSeasonLevelBadge,
	MASTERY_RANKS,
	MVM_ROBOTS,
	parseShowcaseKey,
	SHOWCASE_SLOTS,
	SPELLS,
	showcaseKey,
} from "@renown/game-data";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { mapThumbnail } from "./playlist-data";
import { AchievementCoin, achievementStates } from "./portal/achievements-view";
import { masteryOf, MasteryEmblem } from "./portal/class-mastery";
import {
	buildCollectorBook,
	CollectorLevelSeal,
} from "./portal/collector-book";
import type { TokenInventory } from "./portal/items-view";
import { Medal } from "./portal/medal";
import { robotIcon } from "./portal/robot-dossier";
import { localBadgeAsset, Rule, spellArt } from "./portal/shared";
import { playSound } from "./sound";
import { type RobotLogMap, useRobotLog } from "./use-robot-log";
import { showcaseOffer } from "./showcase-offer";
import { type ShowcaseSaveResult, useMyShowcase } from "./use-showcase";

/** What a showcase item looks like: its art, its name, what kind it is. */
interface ShowcaseFace {
	art: ReactNode;
	group: string;
	label: string;
	sub: string;
}

/** Draws any key, for any merc: everything comes from the key itself. */
export function showcaseFace(item: ShowcaseItem): ShowcaseFace | null {
	switch (item.kind) {
		case "coin": {
			const definition = ACHIEVEMENTS.find((a) => a.id === item.achievementId);
			const tier = ACHIEVEMENT_TIERS[item.tier];
			return definition && tier
				? {
						art: (
							<AchievementCoin
								definition={definition}
								size={84}
								tier={item.tier}
							/>
						),
						group: "Achievement coins",
						label: definition.name,
						sub: `${tier.label} coin`,
					}
				: null;
		}
		case "medal":
			return {
				art: <Medal badge={item.badge} />,
				group: "Medals and badges",
				label: item.badge,
				sub: "Medal",
			};
		case "grade": {
			const badge = getSeasonLevelBadge(item.level);
			return {
				art: (
					// biome-ignore lint/performance/noImgElement: small local badge
					<img
						alt=""
						height={84}
						src={localBadgeAsset(badge.imageUrl)}
						width={84}
					/>
				),
				group: "Medals and badges",
				label: badge.grade,
				sub: "Season grade",
			};
		}
		case "robot": {
			const robot = MVM_ROBOTS.find((r) => r.id === item.robotId);
			return robot
				? {
						art: (
							<span className="sc-robot" data-kind={robot.kind}>
								{/* biome-ignore lint/performance/noImgElement: small local icon */}
								<img alt="" height={64} src={robotIcon(robot)} width={64} />
							</span>
						),
						group: "Robots",
						label: robot.name,
						sub: robot.kind === "boss" ? "Boss logged" : "Robot logged",
					}
				: null;
		}
		case "stamp": {
			const map = findMapById(item.mapId);
			return {
				art: (
					<span className="sc-stamp">
						{/* biome-ignore lint/performance/noImgElement: small local picture */}
						<img alt="" height={60} src={mapThumbnail(item.mapId)} width={80} />
					</span>
				),
				group: "Map stamps",
				label: map?.label ?? item.mapId,
				sub: "Map stamp",
			};
		}
		case "mastery": {
			const definition = CLASS_MASTERY.find((c) => c.id === item.classId);
			const rank = MASTERY_RANKS[item.rank - 1];
			return definition && rank
				? {
						art: (
							<MasteryEmblem
								classId={definition.id}
								rank={item.rank}
								size={66}
							/>
						),
						group: "Class mastery",
						label: `${definition.label} ${rank.title}`,
						sub: `Mastery rank ${rank.numeral}`,
					}
				: null;
		}
		case "collector":
			return {
				art: <CollectorLevelSeal level={item.level} size={76} />,
				group: "Collector",
				label: `Collector level ${item.level}`,
				sub: "Collector seal",
			};
		case "spell": {
			const spell = SPELLS.find((s) => s.id === item.spellId);
			return spell
				? {
						art: (
							// biome-ignore lint/performance/noImgElement: small local painting
							<img alt="" height={76} src={spellArt(spell.id)} width={76} />
						),
						group: "Spells",
						label: spell.label,
						sub: "Spell token",
					}
				: null;
		}
		default:
			return null;
	}
}

function faceOf(key: string): ShowcaseFace | null {
	const item = parseShowcaseKey(key);
	return item ? showcaseFace(item) : null;
}

/** Everything a merc has earned that can go on the shelf, as keys. */
export function earnedShowcaseKeys(
	snapshot: PortalSnapshot,
	inventory: TokenInventory,
	authenticated: boolean,
	log: RobotLogMap | null
): string[] {
	if (!authenticated) {
		return [];
	}
	const keys: string[] = [];
	const add = (item: ShowcaseItem) => {
		const key = showcaseKey(item);
		if (!keys.includes(key)) {
			keys.push(key);
		}
	};
	for (const state of achievementStates(snapshot, authenticated, log)) {
		if (state.tier >= 0) {
			add({
				achievementId: state.definition.id,
				kind: "coin",
				tier: state.tier,
			});
		}
	}
	const book = buildCollectorBook(snapshot, inventory, authenticated, log);
	for (const item of book.chapters.flatMap((c) =>
		c.sets.flatMap((s) => s.items)
	)) {
		if (!item.owned) {
			continue;
		}
		const [kind, ...rest] = item.id.split("-");
		const id = rest.join("-");
		if (kind === "medal" && item.badge) {
			add({ badge: item.badge, kind: "medal" });
		} else if (kind === "grade") {
			add({ kind: "grade", level: Number(id) });
		} else if (kind === "spell") {
			add({ kind: "spell", spellId: id });
		} else if (kind === "stamp") {
			add({ kind: "stamp", mapId: id });
		} else if (kind === "robot") {
			add({ kind: "robot", robotId: id });
		}
	}
	for (const badge of snapshot.profile.badges) {
		add({ badge, kind: "medal" });
	}
	for (const definition of CLASS_MASTERY) {
		const { rank } = masteryOf(snapshot, authenticated, definition.id);
		if (rank > 0) {
			add({ classId: definition.id, kind: "mastery", rank: Math.min(rank, 5) });
		}
	}
	add({ kind: "collector", level: book.level.level });
	return keys.filter((key) => faceOf(key) !== null);
}

/** One glass case: the item, and its brass plaque. */
function Case({
	children,
	empty,
	plaque,
	sub,
}: {
	children?: ReactNode;
	empty?: boolean;
	plaque?: string;
	sub?: string;
}) {
	return (
		<span className="sc-case" data-empty={empty ?? false}>
			<span className="sc-case__glass">{children}</span>
			<span className="sc-case__plaque">
				<b>{plaque ?? "Empty case"}</b>
				{sub ? <small>{sub}</small> : null}
			</span>
		</span>
	);
}

/** The shelf of six, as anyone sees it. */
export function ShowcaseShelf({
	keys,
	owner,
}: {
	keys: readonly string[];
	owner?: string;
}) {
	const cases = Array.from(
		{ length: SHOWCASE_SLOTS },
		(_, index) => keys[index]
	);
	return (
		<ol
			aria-label={owner ? `${owner}'s showcase` : "Showcase"}
			className="sc-shelf"
		>
			{cases.map((key, index) => {
				const face = key ? faceOf(key) : null;
				return (
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
					<li key={index}>
						{face ? (
							<Case plaque={face.label} sub={face.sub}>
								{face.art}
							</Case>
						) : (
							<Case empty />
						)}
					</li>
				);
			})}
		</ol>
	);
}

/** Your own shelf, with the picker to fill it. */
export function ShowcaseEditor({
	earned,
	onSave,
	slots,
}: {
	earned: readonly string[];
	onSave: (slots: readonly string[]) => Promise<ShowcaseSaveResult>;
	slots: readonly string[];
}) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<readonly string[]>(slots);
	useEffect(() => {
		if (!open) {
			setDraft(slots);
		}
	}, [slots, open]);

	function toggle(key: string) {
		setDraft((current) => {
			if (current.includes(key)) {
				return current.filter((entry) => entry !== key);
			}
			if (current.length >= SHOWCASE_SLOTS) {
				toast.error(
					`The showcase holds ${SHOWCASE_SLOTS}. Take one out first.`
				);
				return current;
			}
			playSound("item-pick");
			return [...current, key];
		});
	}

	async function save() {
		const result = await onSave(draft);
		if (!result.ok) {
			toast.error("Your showcase was not saved. Try again in a minute.");
			return;
		}
		playSound("item-drop");
		setOpen(false);
		const refused = result.refused.map((key) => faceOf(key)?.label ?? key);
		if (refused.length > 0) {
			toast.error(`Not on your record yet, so left off: ${refused.join(", ")}`);
			return;
		}
		toast.success("Showcase saved");
	}

	const groups = new Map<string, string[]>();
	for (const key of earned) {
		const face = faceOf(key);
		if (face) {
			groups.set(face.group, [...(groups.get(face.group) ?? []), key]);
		}
	}

	return (
		<section aria-labelledby="sc-title" className="sc">
			<Rule note={`${slots.length} of ${SHOWCASE_SLOTS} cases filled`}>
				<span id="sc-title">Your showcase</span>
			</Rule>
			<div className="sc-row">
				<ShowcaseShelf keys={slots} />
				<button
					className="rn-btn sc-edit"
					data-sound="expand"
					disabled={earned.length === 0}
					onClick={() => setOpen(true)}
					type="button"
				>
					{slots.length > 0 ? "Change showcase" : "Fill your showcase"}
				</button>
			</div>

			{open
				? createPortal(
						<div className="rn-app sc-veil">
							<button
								aria-label="Close"
								className="sc-veil__shade"
								onClick={() => setOpen(false)}
								tabIndex={-1}
								type="button"
							/>
							<section
								aria-label="Pick your showcase"
								aria-modal="true"
								className="sc-picker"
								role="dialog"
							>
								<header className="sc-picker__head">
									<div>
										<h3>Pick up to {SHOWCASE_SLOTS}</h3>
									</div>
									<span className="sc-picker__count">
										{draft.length} / {SHOWCASE_SLOTS}
									</span>
								</header>
								<ShowcaseShelf keys={draft} />
								<div className="sc-picker__list">
									{[...groups.entries()].map(([group, keys]) => (
										<section key={group}>
											<h4>
												{group} <small>{keys.length}</small>
											</h4>
											<ul>
												{keys.map((key) => {
													const face = faceOf(key);
													const picked = draft.indexOf(key);
													return face ? (
														<li key={key}>
															<button
																aria-pressed={picked >= 0}
																className="sc-pick"
																onClick={() => toggle(key)}
																type="button"
															>
																<span className="sc-pick__art">{face.art}</span>
																<b>{face.label}</b>
																<small>{face.sub}</small>
																{picked >= 0 ? (
																	<i aria-hidden="true">{picked + 1}</i>
																) : null}
															</button>
														</li>
													) : null;
												})}
											</ul>
										</section>
									))}
								</div>
								<footer className="sc-picker__foot">
									<button
										className="rn-btn"
										onClick={() => setDraft([])}
										type="button"
									>
										Clear all
									</button>
									<span className="sc-picker__gap" />
									<button
										className="rn-btn"
										onClick={() => setOpen(false)}
										type="button"
									>
										Cancel
									</button>
									<button
										className="rn-btn rn-btn--go"
										onClick={() => void save()}
										type="button"
									>
										Save showcase
									</button>
								</footer>
							</section>
						</div>,
						document.body
					)
				: null}
		</section>
	);
}

/** The signed-in merc's showcase with its editor, on Stats > Achievements. */
export function MyShowcase({
	authenticated,
	inventory,
	snapshot,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	snapshot: PortalSnapshot;
}) {
	const log = useRobotLog(authenticated);
	const mine = useMyShowcase(authenticated);
	if (!authenticated) {
		return null;
	}
	const earned = showcaseOffer(
		earnedShowcaseKeys(snapshot, inventory, authenticated, log),
		mine.choices
	);
	// A key you no longer own (or a stale one) leaves the shelf.
	const slots = mine.slots.filter((key) => earned.includes(key));
	return <ShowcaseEditor earned={earned} onSave={mine.save} slots={slots} />;
}
