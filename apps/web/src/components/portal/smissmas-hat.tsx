// The season's hat, shown as what it is: an item. TF2's own B.M.O.C. icon in
// a backpack slot with its year tag, the name in its quality colour as the
// game writes an item, and the two roads to it. Used on the Smissmas board
// (Contracts) with the merc's progress, and on the season page without.
//
// No hooks here, so the static season page can draw it too.

import { SANTA_HAT, SMISSMAS_CONTRACTS } from "@renown/game-data";

import { loadoutHref } from "./store-nav";

/** The Loadout's Hats shelf, with the hat picked. */
export const SANTA_HAT_LOADOUT_URL = loadoutHref("hat", SANTA_HAT.id);

const CONTRACT = SMISSMAS_CONTRACTS.find(
	(contract) => contract.reward.cosmetic === SANTA_HAT.id
);

export type SantaHatState = "locked" | "owned" | "worn";

export function SantaHatFeature({
	progress,
	state = "locked",
	tone = "paper",
}: {
	/** The merc's count on the contract that pays the hat. */
	progress?: number;
	state?: SantaHatState;
	/** "paper" on the cream board, "dark" on the season page. */
	tone?: "dark" | "paper";
}) {
	const goal = CONTRACT?.goal ?? 0;
	const count = Math.min(Math.max(0, progress ?? 0), goal);
	const has = state !== "locked";
	return (
		<section
			aria-labelledby="xm-hat-title"
			className="xm-hat"
			data-state={state}
			data-tone={tone}
		>
			<div className="xm-hat__slot">
				{/* biome-ignore lint/performance/noImgElement: TF2's backpack icon, drawn at its own size */}
				<img
					alt=""
					className="xm-hat__img"
					decoding="async"
					draggable={false}
					height={256}
					src={SANTA_HAT.image}
					width={256}
				/>
				<span aria-hidden="true" className="xm-hat__tag">
					{SANTA_HAT.year}
				</span>
				{has ? (
					<span className="rn-stamp xm-hat__stamp">
						{state === "worn" ? "Wearing it" : "Yours"}
					</span>
				) : null}
			</div>

			<div className="xm-hat__text">
				<h3 id="xm-hat-title">{SANTA_HAT.label}</h3>
				<p className="xm-hat__kind">
					<b>Genuine</b> hat · every class · Smissmas {SANTA_HAT.year}
				</p>

				<ul aria-label="How to earn it" className="xm-hat__ways">
					<li>
						<small>On the season pass</small>
						<b>Season level {SANTA_HAT.passLevel}</b>
					</li>
					<li aria-hidden="true" className="xm-hat__or">
						or
					</li>
					<li>
						<small>Smissmas contract</small>
						<b>{CONTRACT?.title ?? "Stocking stuffers"}</b>
						<span>Destroy {goal} giant robots</span>
						{progress !== undefined && !has ? (
							<span className="xm-hat__meter">
								<i
									style={{
										width: `${goal > 0 ? (count / goal) * 100 : 0}%`,
									}}
								/>
								<em>
									{count} of {goal}
								</em>
							</span>
						) : null}
					</li>
				</ul>

				<p className="xm-hat__actions">
					<a
						className={`rn-btn rn-btn--sm ${has ? "rn-btn--go" : ""}`}
						href={SANTA_HAT_LOADOUT_URL}
					>
						{state === "worn"
							? "See it in your Loadout"
							: has
								? "Put it on"
								: "See it in your Loadout"}
					</a>
				</p>
			</div>
		</section>
	);
}
