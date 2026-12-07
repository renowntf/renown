"use client";

// The Locker: the cosmetics page of the Loadout, after TF2's own character
// loadout and backpack. The live profile card stands on the left and changes
// as you hover or pick an item; the kind tabs, the backpack grid and the
// item's detail sit on the right. Metal only, earned in play; nothing here
// changes combat (docs: cosmetics.mdx).
//
// The Locker holds what you have. What Mann Co. sells is bought in the
// Store, whose cosmetics section is this same board in "shop" mode.

import { meStateOf, purseWords } from "../cosmetics/me-words";
import {
	COSMETIC_KINDS,
	type CosmeticKind,
	isWorn,
	KIND_LABELS,
	refValue,
} from "../cosmetics/types";
import { SteamGate } from "../link-steam-panel";
import SteamSignInButton from "../steam-sign-in-button";
import { Detail } from "./locker-view-detail";
import { MetalBars } from "./locker-view-metal";
import { LockerPack } from "./locker-view-pack";
import { LockerPreview } from "./locker-view-preview";
import {
	type LockerMode,
	type LockerYou,
	useLocker,
} from "./locker-view-state";
import { openStore } from "./store-nav";

export { MetalBars } from "./locker-view-metal";
export type { LockerYou } from "./locker-view-state";

export function LockerView({
	authenticated,
	initialKind = "paint",
	mode = "locker",
	onBack,
	you,
}: {
	authenticated: boolean;
	initialKind?: CosmeticKind;
	/** "shop" is the Store's cosmetics section: what is for sale. */
	mode?: LockerMode;
	/** Back to the class loadout. */
	onBack?: () => void;
	you?: LockerYou;
}) {
	const locker = useLocker({ authenticated, initialKind, mode, you });
	const shop = mode === "shop";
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
	// The Locker lives on the Steam account: without it the panel stands in
	// place of the purse, the preview card and the backpack. The Store keeps
	// browsing; its purse line is its one ask.
	const steam = meAnswer.status === "steam" && !shop ? meAnswer.feature : null;

	return (
		<section
			aria-label={shop ? "Cosmetics for sale" : "Locker"}
			className="lk"
			data-mode={mode}
			data-testid={shop ? "store-cosmetics" : "locker"}
		>
			{shop ? null : (
				<header className="lk-top">
					<div className="ld-title">
						<h2>Locker</h2>
					</div>
					{steam ? null : (
						<div className="lk-purse">
							<span className="lk-purse__label">Your metal</span>
							{me ? (
								<>
									<MetalBars all scrap={metal} size="lg" />
									<span className="lk-purse__ref">{refValue(metal)} ref</span>
								</>
							) : (
								<span className="lk-purse__none">
									{purseWords(authenticated, meStateOf(meAnswer))}
								</span>
							)}
						</div>
					)}
					<button
						className="rn-btn rn-btn--sm lk-top__shop"
						onClick={() => openStore("cosmetics", kind)}
						type="button"
					>
						Buy cosmetics in the Store
					</button>
				</header>
			)}

			{authenticated || shop ? null : (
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

			<SteamGate feature={steam}>
				<div className="lk-body">
					<LockerPreview authenticated={authenticated} locker={locker} />

					{/* ---------- Right: kinds, backpack, detail ---------- */}
					<div className="lk-main">
						<div
							aria-label="Cosmetic kinds"
							className="lk-kinds"
							role="tablist"
						>
							{COSMETIC_KINDS.map((entry) => {
								const count = counts.get(entry);
								// The Store shows only the kinds Mann Co. sells.
								if (shop && !count?.total) {
									return null;
								}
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
										{shop ? (
											count && count.total - (me ? count.have : 0) > 0 ? (
												<small>{count.total - (me ? count.have : 0)}</small>
											) : null
										) : count && count.total > 0 && me ? (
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
								meReady={me === null ? meStateOf(meAnswer) : "ready"}
								metal={metal}
								mine={authenticated && has(selected)}
								mode={mode}
								note={note}
								onBuy={doBuy}
								onEquip={doEquip}
								onPlay={playNoise}
							/>
						) : null}
					</div>
				</div>
			</SteamGate>

			{onBack && !shop ? (
				<p className="lk-foot">
					<button className="rn-btn rn-btn--sm" onClick={onBack} type="button">
						Back to class loadout
					</button>
				</p>
			) : null}
		</section>
	);
}
