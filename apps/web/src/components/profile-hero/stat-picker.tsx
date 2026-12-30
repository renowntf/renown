"use client";

// Picks the stats of your profile hero and puts them in order (#283), in the
// showcase's picker frame: a dialog on a wide screen, the bottom drawer on a
// phone. The chosen stats stand on top with an arrow each way.

import type { ProfileStatSource } from "@renown/game-data";
import {
	moveProfileStat,
	PROFILE_STAT_CHOICES,
	PROFILE_STAT_SLOTS,
	profileStatLabel,
	profileStatValue,
} from "@renown/game-data";
import { useState } from "react";
import { toast } from "sonner";

import { ShowcasePicker } from "../showcase-picker";
import { playSound } from "../sound";
import type { ProfileStats } from "./use-profile-stats";

import "../../styles/profile-hero.css";

/** In place of the picker when your picks did not load: a save would replace
 * picks the page never read. */
export function StatsRetry({ onRetry }: { onRetry: () => void }) {
	return (
		<>
			<p role="alert">Your picked stats did not load.</p>
			<button
				className="rn-btn rn-btn--sm"
				data-testid="profile-stats-retry"
				onClick={onRetry}
				type="button"
			>
				Try again
			</button>
		</>
	);
}

/** What stands under your stats: the picker, or the way to load your picks. */
export function EditStats({
	source,
	stats,
}: {
	source: ProfileStatSource;
	stats: ProfileStats;
}) {
	return stats.failed ? (
		<StatsRetry onRetry={stats.retry} />
	) : (
		<StatPicker onSave={stats.save} picks={stats.picks} source={source} />
	);
}

/** The chosen stats in their order, each with a step to either side. */
export function ChosenStats({
	keys,
	onMove,
}: {
	keys: readonly string[];
	onMove: (index: number, step: -1 | 1) => void;
}) {
	if (keys.length === 0) {
		return (
			<p className="ph-chosen ph-chosen--none">
				Nothing picked. Your profile shows the usual stats.
			</p>
		);
	}
	const arrow = (index: number, step: -1 | 1) => {
		const name = profileStatLabel(keys[index] ?? "");
		return (
			<button
				aria-label={`Move ${name} ${step < 0 ? "left" : "right"}`}
				disabled={index + step < 0 || index + step >= keys.length}
				onClick={(event) => {
					const button = event.currentTarget;
					onMove(index, step);
					// A tile that changed places can lose the focus on its way.
					requestAnimationFrame(() => button.focus());
				}}
				type="button"
			>
				<svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
					<path
						d={step < 0 ? "M8.5 1 3 6l5.5 5Z" : "M3.5 1 9 6l-5.5 5Z"}
						fill="currentColor"
					/>
				</svg>
			</button>
		);
	};
	return (
		<ol aria-label="Your stats in order" className="ph-chosen">
			{keys.map((key, index) => (
				<li key={key}>
					<b>
						{index + 1}. {profileStatLabel(key)}
					</b>
					<span>
						{arrow(index, -1)}
						{arrow(index, 1)}
					</span>
				</li>
			))}
		</ol>
	);
}

/** The button that opens the picker, and the picker. */
export function StatPicker({
	onSave,
	picks,
	source,
}: {
	onSave: (next: readonly string[]) => Promise<boolean>;
	picks: readonly string[];
	source: ProfileStatSource;
}) {
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const [draft, setDraft] = useState<readonly string[]>(picks);

	function toggle(key: string) {
		if (draft.includes(key)) {
			setDraft(draft.filter((entry) => entry !== key));
			return;
		}
		if (draft.length >= PROFILE_STAT_SLOTS) {
			toast.error(
				`Your profile shows ${PROFILE_STAT_SLOTS} stats. Take one out first.`
			);
			return;
		}
		playSound("item-pick");
		setDraft([...draft, key]);
	}

	async function save() {
		if (saving) {
			return;
		}
		setSaving(true);
		const saved = await onSave(draft).finally(() => setSaving(false));
		if (!saved) {
			toast.error("Your stats were not saved. Try again in a minute.");
			return;
		}
		playSound("item-drop");
		setOpen(false);
		toast.success("Profile stats saved");
	}

	return (
		<>
			<button
				className="rn-btn rn-btn--sm"
				data-sound="expand"
				data-testid="profile-stats-edit"
				onClick={() => {
					setDraft(picks);
					setOpen(true);
				}}
				type="button"
			>
				Edit stats
			</button>
			<ShowcasePicker
				count={`${draft.length} / ${PROFILE_STAT_SLOTS}`}
				foot={
					<>
						<button
							className="rn-btn"
							disabled={draft.length === 0}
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
							{saving ? "Saving" : "Save"}
						</button>
					</>
				}
				onOpenChange={setOpen}
				open={open}
				shelf={
					<ChosenStats
						keys={draft}
						onMove={(index, step) =>
							setDraft(moveProfileStat(draft, index, step))
						}
					/>
				}
				title="Profile stats"
			>
				{PROFILE_STAT_CHOICES.map((group) => (
					<section key={group.id}>
						<h4>
							{group.label} <small>{group.stats.length}</small>
						</h4>
						<ul>
							{group.stats.map((stat) => {
								const picked = draft.indexOf(stat.id);
								return (
									<li key={stat.id}>
										<button
											aria-pressed={picked >= 0}
											className="sc-pick ph-pick"
											onClick={() => toggle(stat.id)}
											type="button"
										>
											<b>{stat.label}</b>
											<small>
												{profileStatValue(stat.id, source)?.text ?? "None yet"}
											</small>
											{picked >= 0 ? (
												<i aria-hidden="true">{picked + 1}</i>
											) : null}
										</button>
									</li>
								);
							})}
						</ul>
					</section>
				))}
			</ShowcasePicker>
		</>
	);
}
