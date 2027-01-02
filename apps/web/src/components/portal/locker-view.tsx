"use client";

// The cosmetics board of one shelf, after TF2's own character loadout and
// backpack. The live profile card stands on the left and changes as you
// hover or pick an item; the backpack grid and the item's detail sit on the
// right. Australium bars only, earned in play; nothing here changes combat
// (docs: cosmetics.mdx).
//
// Two screens use it, each with its own shelf row above it (shelves.ts):
// the Loadout ("locker" mode), what you have and wear, and the Store
// ("shop" mode), what Mann Co. sells for bars.
//
// On a phone the detail card would sit under the whole board, out of
// sight, so a tap on an item opens it in the site's bottom drawer instead
// (the shared Credenza). A wide screen keeps it in place.

import { CUSTOM_TITLE_ID, type SeasonConfig } from "@renown/game-data";
import {
	Credenza,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import { useState } from "react";
import { meStateOf } from "../cosmetics/me-words";
import type { CosmeticItem, CosmeticKind } from "../cosmetics/types";
import { SteamGate } from "../link-steam-panel";
import SteamSignInButton from "../steam-sign-in-button";
import { Detail } from "./locker-view-detail";
import { LockerPack } from "./locker-view-pack";
import { LockerPreview } from "./locker-view-preview";
import {
	type LockerMode,
	type LockerYou,
	useLocker,
} from "./locker-view-state";
import { StepKeys, stepsOf } from "./step-keys";

export type { LockerYou } from "./locker-view-state";

export function LockerView({
	authenticated,
	kind: shelfKind,
	mode = "locker",
	season,
	you,
}: {
	authenticated: boolean;
	/** The shelf's kind. The parent keys the board on it. */
	kind: CosmeticKind;
	/** "shop" is the Store's board: what is for sale. */
	mode?: LockerMode;
	/** The running season (the snapshot's season config), to name its items. */
	season: Pick<SeasonConfig, "id" | "label">;
	you?: LockerYou;
}) {
	const locker = useLocker({
		authenticated,
		initialKind: shelfKind,
		mode,
		you,
	});
	const shop = mode === "shop";
	const phone = useCredenzaPhone();
	const [sheet, setSheet] = useState(false);
	// A tap picks the item and, on a phone, brings up its drawer.
	const board = phone
		? {
				...locker,
				select: (item: CosmeticItem) => {
					locker.select(item);
					setSheet(true);
				},
			}
		: locker;
	const {
		bars,
		busy,
		doBuy,
		doEquip,
		has,
		me,
		meAnswer,
		note,
		ownTitle,
		playNoise,
		selected,
		wears,
	} = locker;
	const steps = phone
		? stepsOf(locker.items, (item) => item.id === selected?.id, locker.select)
		: null;
	// The Locker lives on the Steam account: without it the panel stands in
	// place of the purse, the preview card and the backpack. The Store keeps
	// browsing; its purse line is its one ask.
	const steam = meAnswer.status === "steam" && !shop ? meAnswer.feature : null;

	return (
		<section
			aria-label={shop ? "For sale" : "Yours"}
			className="lk"
			data-mode={mode}
			data-testid={shop ? "store-cosmetics" : "locker"}
		>
			{authenticated || shop ? null : (
				<div className="lk-cta">
					<p>
						<strong>Browsing the catalog</strong>
						<span>
							Sign in with Steam to see your items and wear them on your own
							card.
						</span>
					</p>
					<SteamSignInButton label="Sign in with Steam" />
				</div>
			)}

			<SteamGate feature={steam}>
				<div className="lk-body">
					<LockerPreview authenticated={authenticated} locker={locker} />

					{/* ---------- Right: backpack, detail ---------- */}
					<div className="lk-main">
						<LockerPack authenticated={authenticated} locker={board} />

						{selected ? (
							<Credenza desktop="inline" onOpenChange={setSheet} open={sheet}>
								<CredenzaContent
									className="lk-sheet"
									footer={steps ? <StepKeys steps={steps} /> : undefined}
								>
									<CredenzaTitle className="sr-only">
										{selected.name}
									</CredenzaTitle>
									<Detail
										authenticated={authenticated}
										bars={bars}
										busy={busy}
										equipped={wears(selected)}
										item={selected}
										meReady={me === null ? meStateOf(meAnswer) : "ready"}
										mine={authenticated && has(selected)}
										mode={mode}
										note={note}
										onBuy={doBuy}
										onEquip={doEquip}
										onPlay={playNoise}
										ownTitle={
											selected.id === CUSTOM_TITLE_ID &&
											has(selected) &&
											authenticated &&
											!shop
												? ownTitle
												: undefined
										}
										season={season}
									/>
								</CredenzaContent>
							</Credenza>
						) : null}
					</div>
				</div>
			</SteamGate>
		</section>
	);
}
