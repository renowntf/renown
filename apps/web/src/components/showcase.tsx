"use client";

// The profile showcase: six glass cases on a felt shelf, each holding one
// thing the merc chose to show off, with a brass plaque under it. The editor
// lists everything earned (achievement coins, medals, badges, robots,
// Halloween bosses, map stamps, mastery shields, spells, the Collector seal,
// Years of Service badges) to pick from. A tap or click on a filled case
// shows its item up close, as its 3D model.

import type { PortalSnapshot, ShowcaseItem } from "@renown/game-data";
import { CLASS_MASTERY, SHOWCASE_SLOTS, showcaseKey } from "@renown/game-data";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";

import { achievementStates } from "./portal/achievements-view";
import { masteryOf } from "./portal/class-mastery";
import { buildCollectorBook } from "./portal/collector-book";
import type { TokenInventory } from "./portal/items-view";
import { Rule } from "./portal/shared";
import { faceOf, type ShowcaseFace } from "./showcase-faces";
import { ShowcaseLook } from "./showcase-look";
import { showcaseOffer } from "./showcase-offer";
import { ShowcasePicker } from "./showcase-picker";
import { playSound } from "./sound";
import { type RobotLogMap, useRobotLog } from "./use-robot-log";
import {
	type ShowcaseSaveResult,
	type ShowcaseStatus,
	useMyShowcase,
} from "./use-showcase";

import "../styles/showcase.css";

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
	onLook,
	plaque,
	sub,
	waiting,
}: {
	children?: ReactNode;
	empty?: boolean;
	/** Opens the item up close. */
	onLook?: () => void;
	plaque?: string;
	sub?: string;
	/** What stands here is not known yet: the plaque is blank. */
	waiting?: boolean;
}) {
	return (
		<span className="sc-case" data-empty={empty ?? false}>
			{onLook ? (
				<button
					aria-label={`${plaque}: look at it up close`}
					className="sc-case__glass sc-case__glass--look"
					data-sound="expand"
					onClick={onLook}
					type="button"
				>
					{children}
				</button>
			) : (
				<span className="sc-case__glass">{children}</span>
			)}
			<span className="sc-case__plaque">
				<b>{plaque ?? (waiting ? "\u00a0" : "Empty case")}</b>
				{sub ? <small>{sub}</small> : null}
			</span>
		</span>
	);
}

/** The shelf of six, as anyone sees it. */
export function ShowcaseShelf({
	keys,
	look = true,
	owner,
	waiting = false,
}: {
	keys: readonly string[];
	/** A tap on a case shows its item up close (not in the picker). */
	look?: boolean;
	owner?: string;
	/** The saved showcase is on its way: no case is called empty yet. */
	waiting?: boolean;
}) {
	const [looking, setLooking] = useState<ShowcaseFace | null>(null);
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
							<Case
								onLook={look && face.model ? () => setLooking(face) : undefined}
								plaque={face.label}
								sub={face.sub}
							>
								{face.art}
							</Case>
						) : (
							<Case empty waiting={waiting} />
						)}
					</li>
				);
			})}
			<ShowcaseLook face={looking} onClose={() => setLooking(null)} />
		</ol>
	);
}

/** Your own shelf, with the picker to fill it. Until the saved showcase is
 * here there is no picker: a save would replace what the page never read. */
export function ShowcaseEditor({
	earned,
	onRetry,
	onSave,
	slots,
	status,
}: {
	earned: readonly string[];
	/** Asks for the showcase again after a failure. */
	onRetry: () => void;
	onSave: (slots: readonly string[]) => Promise<ShowcaseSaveResult>;
	slots: readonly string[];
	status: ShowcaseStatus;
}) {
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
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
		if (saving) {
			return;
		}
		setSaving(true);
		const result = await onSave(draft).finally(() => setSaving(false));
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

	if (status === "failed") {
		return (
			<section aria-labelledby="sc-title" className="sc">
				<Rule>
					<span id="sc-title">Your showcase</span>
				</Rule>
				<div className="sc-row">
					<p role="alert">Your showcase did not load.</p>
					<button className="rn-btn sc-edit" onClick={onRetry} type="button">
						Try again
					</button>
				</div>
			</section>
		);
	}

	const ready = status === "ready";
	const action = slots.length > 0 ? "Change showcase" : "Fill your showcase";
	return (
		<section aria-busy={!ready} aria-labelledby="sc-title" className="sc">
			<Rule
				note={
					ready ? `${slots.length} of ${SHOWCASE_SLOTS} cases filled` : null
				}
			>
				<span id="sc-title">Your showcase</span>
			</Rule>
			<div className="sc-row">
				<ShowcaseShelf keys={slots} waiting={!ready} />
				<button
					className="rn-btn sc-edit"
					data-sound="expand"
					disabled={!ready || earned.length === 0}
					onClick={() => setOpen(true)}
					type="button"
				>
					{ready ? action : "Loading"}
				</button>
			</div>

			<ShowcasePicker
				count={`${draft.length} / ${SHOWCASE_SLOTS}`}
				foot={
					<>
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
							disabled={saving}
							onClick={() => void save()}
							type="button"
						>
							{saving ? "Saving" : "Save showcase"}
						</button>
					</>
				}
				onOpenChange={setOpen}
				open={open}
				shelf={<ShowcaseShelf keys={draft} look={false} />}
				title={`Pick up to ${SHOWCASE_SLOTS}`}
			>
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
			</ShowcasePicker>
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
	return (
		<ShowcaseEditor
			earned={earned}
			onRetry={mine.retry}
			onSave={mine.save}
			slots={slots}
			status={mine.status}
		/>
	);
}
