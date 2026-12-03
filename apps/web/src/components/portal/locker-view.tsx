"use client";

// The Locker: the cosmetics page of the Loadout, after TF2's own character
// loadout and backpack. The live profile card stands on the left and changes
// as you hover or pick an item; the kind tabs, the backpack grid and the
// item's detail sit on the right. Metal only, earned in play; nothing here
// changes combat (docs: cosmetics.mdx).

import {
	COSMETIC_KINDS,
	type CosmeticKind,
	isWorn,
	KIND_LABELS,
	refValue,
} from "../cosmetics/types";
import SteamSignInButton from "../steam-sign-in-button";
import { Detail } from "./locker-view-detail";
import { MetalBars } from "./locker-view-metal";
import { LockerPack } from "./locker-view-pack";
import { LockerPreview } from "./locker-view-preview";
import { type LockerYou, useLocker } from "./locker-view-state";

export { MetalBars } from "./locker-view-metal";
export type { LockerYou } from "./locker-view-state";

export function LockerView({
	authenticated,
	initialKind = "paint",
	onBack,
	you,
}: {
	authenticated: boolean;
	initialKind?: CosmeticKind;
	/** Back to the class loadout. */
	onBack?: () => void;
	you?: LockerYou;
}) {
	const locker = useLocker({ authenticated, initialKind, you });
	const {
		busy,
		counts,
		doBuy,
		doEquip,
		equipped,
		has,
		kind,
		me,
		meAnswer,
		metal,
		note,
		pickKind,
		playNoise,
		selected,
	} = locker;

	return (
		<section aria-label="Locker" className="lk" data-testid="locker">
			<header className="lk-top">
				<div className="ld-title">
					<h2>Locker</h2>
				</div>
				<div className="lk-purse">
					<span className="lk-purse__label">Your metal</span>
					{me ? (
						<>
							<MetalBars all scrap={metal} size="lg" />
							<span className="lk-purse__ref">{refValue(metal)} ref</span>
						</>
					) : (
						<span className="lk-purse__none">
							{authenticated
								? meAnswer.status === "loading"
									? "Counting metal"
									: "Metal unavailable"
								: "Sign in to see it"}
						</span>
					)}
				</div>
			</header>

			{authenticated ? null : (
				<div className="lk-cta">
					<p>
						<strong>Browsing the catalog</strong>
						<span>
							Sign in with Steam to see your metal, your items and your own
							card.
						</span>
					</p>
					<SteamSignInButton label="Sign in with Steam" />
				</div>
			)}

			<div className="lk-body">
				<LockerPreview authenticated={authenticated} locker={locker} />

				{/* ---------- Right: kinds, backpack, detail ---------- */}
				<div className="lk-main">
					<div aria-label="Cosmetic kinds" className="lk-kinds" role="tablist">
						{COSMETIC_KINDS.map((entry) => {
							const count = counts.get(entry);
							return (
								<button
									aria-controls="lk-grid"
									aria-selected={entry === kind}
									className="lk-kind"
									key={entry}
									onClick={() => pickKind(entry)}
									role="tab"
									type="button"
								>
									{KIND_LABELS[entry]}
									{count && count.total > 0 && me ? (
										<small>
											{count.have}/{count.total}
										</small>
									) : null}
								</button>
							);
						})}
					</div>

					<LockerPack authenticated={authenticated} locker={locker} />

					{selected ? (
						<Detail
							authenticated={authenticated}
							busy={busy}
							equipped={isWorn(equipped, selected)}
							item={selected}
							meReady={
								me === null
									? meAnswer.status === "loading"
										? "loading"
										: "down"
									: "ready"
							}
							metal={metal}
							mine={authenticated && has(selected)}
							note={note}
							onBuy={doBuy}
							onEquip={doEquip}
							onPlay={playNoise}
						/>
					) : null}
				</div>
			</div>

			{onBack ? (
				<p className="lk-foot">
					<button className="rn-btn rn-btn--sm" onClick={onBack} type="button">
						Back to class loadout
					</button>
				</p>
			) : null}
		</section>
	);
}
